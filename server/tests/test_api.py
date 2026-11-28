"""REST와 WebSocket 시험. 실제 서버 루프(가상 센서, 실제 시간)로 돈다."""

import time
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from emg_server.api import create_app
from emg_server.config import Settings
from emg_server.db import Database
from emg_server.hardware.simulated import SimulatedAdc, SimulatedServo
from emg_server.service import EmgService


@pytest.fixture
def app(tmp_path):
    settings = Settings(mode="simulate", data_dir=str(tmp_path), sample_rate_hz=100, stream_rate_hz=25).validate()
    svc = EmgService(settings, SimulatedAdc("raw", seed=1), SimulatedServo(), Database(":memory:"))
    return create_app(service=svc, run_loop=True)


@pytest.fixture
def client(app):
    with TestClient(app) as c:
        yield c


def seed(client):
    db = client.app.state.service.db
    sid = db.create_session(datetime(2026, 11, 20, 9, 0, 0), 60)
    db.add_samples(sid, [(float(i), 100.0, 40.0, "assisting") for i in range(10)])
    db.finish_session(sid, 120, 9, 42.0, 80.0, 60)
    return sid


def receive_until(ws, predicate, timeout=5.0):
    end = time.time() + timeout
    while time.time() < end:
        msg = ws.receive_json()
        if predicate(msg):
            return msg
    raise AssertionError("기다리던 메시지가 오지 않았습니다.")


def test_root_and_status(client):
    assert client.get("/").json()["name"] == "Tendra"
    st = client.get("/api/status").json()
    assert st["mode"] == "simulate" and st["db_file"] == "emg_demo.db"
    assert st["training_active"] is False and st["calibrated"] is False


def test_sessions_list_detail_and_404(client):
    sid = seed(client)
    listed = client.get("/api/sessions", params={"from": "2026-11-19", "to": "2026-11-21"}).json()["sessions"]
    assert [s["id"] for s in listed] == [sid] and listed[0]["movement_count"] == 9
    assert client.get("/api/sessions", params={"from": "2026-11-22"}).json()["sessions"] == []
    detail = client.get(f"/api/sessions/{sid}").json()
    assert detail["session"]["duration"] == 120 and len(detail["samples"]) == 10
    assert client.get("/api/sessions/999").status_code == 404


def test_bad_date_is_rejected(client):
    assert client.get("/api/sessions", params={"from": "어제"}).status_code == 422


def test_weekly_summary(client):
    seed(client)
    week = client.get("/api/summary/week", params={"start": "2026-11-18"}).json()
    assert len(week["days"]) == 7 and week["totals"]["movement_count"] == 9
    assert week["days"][2]["date"] == "2026-11-20" and week["days"][2]["movement_count"] == 9
    default = client.get("/api/summary/week").json()  # 시작일 생략: 오늘 기준 최근 7일
    assert len(default["days"]) == 7


def test_delete_requires_confirm_and_clears(client):
    seed(client)
    assert client.delete("/api/data").status_code == 400
    ok = client.delete("/api/data", params={"confirm": "true"}).json()
    assert ok == {"deleted_sessions": 1, "db_file": "emg_demo.db"}
    assert client.get("/api/sessions").json()["sessions"] == []


def test_websocket_hello_ping_and_state_stream(client):
    with client.websocket_connect("/ws") as ws:
        hello = ws.receive_json()
        assert hello["type"] == "hello" and hello["mode"] == "simulate"
        ws.send_json({"type": "ping", "t": 123})
        assert receive_until(ws, lambda m: m["type"] == "pong")["t"] == 123
        state = receive_until(ws, lambda m: m["type"] == "state")
        assert state["motorState"] == "standby" and "wave" in state and "calibration" in state


def test_websocket_command_ack_carries_applied_value(client):
    with client.websocket_connect("/ws") as ws:
        ws.receive_json()
        ws.send_json({"type": "command", "id": "a1", "cmd": "set_assist", "value": 140})
        ack = receive_until(ws, lambda m: m["type"] == "ack")
        assert ack["id"] == "a1" and ack["ok"] is True and ack["applied"] == 100
        assert ack["state"]["assistLevel"] == 100


def test_websocket_bad_messages_are_answered_not_fatal(client):
    with client.websocket_connect("/ws") as ws:
        ws.receive_json()
        ws.send_text("이건 JSON이 아님")
        assert receive_until(ws, lambda m: m["type"] == "ack")["error"] == "bad_json"
        ws.send_json({"type": "???"})
        assert receive_until(ws, lambda m: m["type"] == "ack")["error"] == "unknown_type"
        ws.send_json({"type": "command", "id": "x", "cmd": "nope"})
        assert receive_until(ws, lambda m: m["type"] == "ack" and m.get("id") == "x")["error"] == "unknown_command"


def test_closing_the_socket_during_training_stops_the_motor(app):
    svc = app.state.service
    with TestClient(app) as client:
        with client.websocket_connect("/ws") as ws:
            ws.receive_json()
            ws.send_json({"type": "command", "id": "s", "cmd": "start_training"})
            ack = receive_until(ws, lambda m: m["type"] == "ack" and m.get("id") == "s")
            assert ack["ok"] and svc.controller.training_active
        deadline = time.time() + 3
        while svc.controller.training_active and time.time() < deadline:
            time.sleep(0.05)
        assert not svc.controller.training_active
        assert svc.controller.latched_reason == "comm_lost"
        assert svc.servo.angle == 0.0
