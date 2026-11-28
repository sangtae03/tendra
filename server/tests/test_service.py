"""서비스 전체 흐름 시험: 가짜 시계와 가짜 센서로 훈련·보정·안전 정지를 확인한다."""

import json
import math

from emg_server.db import Database
from emg_server.service import EmgService
from conftest import FailingServo


def test_idle_state_shape(make_rig):
    rig = make_rig()
    rig.run(1.0)
    s = rig.state
    assert s["type"] == "state" and s["v"] == 1
    assert s["motorState"] == "standby" and s["level"] == "rest"
    assert s["signal"] == "ok"
    assert s["training"] == {"active": False, "sessionId": None, "elapsedS": 0, "movementCount": 0}
    assert s["calibration"]["calibrated"] is False
    json.dumps(s)  # JSON으로 바꿀 수 있어야 한다


def test_levels_follow_signal_with_default_calibration(make_rig):
    rig = make_rig()
    rig.run(1.0)
    assert rig.state["level"] == "rest" and rig.state["activity"] < 5
    rig.adc.level = "weak"
    rig.run(1.0)
    assert rig.state["level"] == "weak" and 30 < rig.state["activity"] < 55
    rig.adc.level = "strong"
    rig.run(1.0)
    assert rig.state["level"] == "strong" and rig.state["activity"] > 85


def test_training_session_end_to_end(make_rig):
    rig = make_rig()
    rig.run(1.0)
    assert rig.cmd("set_assist", value=60) == {"ok": True, "applied": 60}
    res = rig.cmd("start_training")
    assert res["ok"] and res["sessionId"] == 1
    rig.run(1.0)
    rig.adc.level = "strong"
    rig.run(2.0)
    s = rig.state
    assert s["motorState"] == "assisting" and s["training"]["movementCount"] == 1
    assert math.isclose(s["motorAngle"], 30 * 0.6, abs_tol=0.2)
    assert math.isclose(rig.servo.angle, 30 * 0.6, abs_tol=0.2)
    rig.adc.level = "rest"
    rig.run(1.5)
    assert rig.state["motorAngle"] == 0.0
    stop = rig.cmd("stop_training")
    assert stop["ok"] and stop["saved"] is True and stop["movementCount"] == 1
    row = rig.svc.db.get_session(1)
    assert row["duration"] == 4 and row["movement_count"] == 1 and row["assist_level"] == 60  # 4.5초 → 4
    assert row["max_emg"] > 85 and 0 < row["avg_emg"] < row["max_emg"]
    assert len(rig.svc.db.get_samples(1, 0)) > 10
    assert rig.state["training"]["active"] is False


def test_events_report_saved_session(make_rig):
    rig = make_rig()
    rig.cmd("start_training")
    rig.run(3.0)
    rig.cmd("stop_training")
    msg = rig.svc.build_state(pop_events=True)
    assert any(e["code"] == "session_saved" for e in msg["events"])
    assert rig.svc.build_state(pop_events=True)["events"] == []  # 한 번 보낸 알림은 다시 안 나옴


def test_too_short_training_is_not_saved(make_rig):
    rig = make_rig()
    rig.cmd("start_training")
    rig.run(0.5)
    res = rig.cmd("stop_training")
    assert res["saved"] is False
    assert rig.svc.db.list_sessions() == []
    assert rig.svc.db.get_session(1) is None


def test_start_twice_is_harmless(make_rig):
    rig = make_rig()
    first = rig.cmd("start_training")
    again = rig.cmd("start_training")
    assert again["ok"] and again["already"] and again["sessionId"] == first["sessionId"]


def test_motor_does_not_move_without_training(make_rig):
    rig = make_rig()
    rig.adc.level = "strong"
    rig.run(2.0)
    assert rig.state["motorAngle"] == 0.0 and rig.state["motorState"] == "standby"


def test_emergency_stop_latches_and_saves_session(make_rig):
    rig = make_rig()
    rig.cmd("start_training")
    rig.adc.level = "strong"
    rig.run(3.0)
    assert rig.state["motorState"] == "assisting"
    res = rig.cmd("emergency_stop")
    assert res["ok"] and res["saved"]
    rig.run(1.0)
    s = rig.state
    assert s["motorState"] == "stopped" and s["stopReason"] == "user" and s["motorAngle"] == 0.0
    assert s["training"]["active"] is False
    rig.run(2.0)  # 계속 힘을 줘도 다시 움직이지 않는다
    assert rig.state["motorAngle"] == 0.0
    rig.cmd("start_training")  # 새로 시작해야 풀린다
    rig.adc.level = "rest"
    rig.run(1.0)
    rig.adc.level = "strong"
    rig.run(1.5)
    assert rig.state["motorState"] == "assisting"


def test_emergency_stop_without_training_also_latches(make_rig):
    rig = make_rig()
    rig.cmd("emergency_stop")
    rig.run(0.5)
    assert rig.state["motorState"] == "stopped"


def test_sensor_unplugged_stops_motor_and_blocks_start(make_rig):
    rig = make_rig()
    rig.cmd("start_training")
    rig.adc.level = "strong"
    rig.run(3.0)
    assert rig.state["motorAngle"] > 10
    rig.adc.raw = 0.0  # 센서 분리: 값이 바닥에 붙음
    rig.run(1.5)
    s = rig.state
    assert s["signal"] == "invalid" and s["motorState"] == "error"
    assert s["stopReason"] == "signal_invalid" and s["motorAngle"] == 0.0
    assert rig.servo.angle == 0.0
    rig.cmd("stop_training")
    res = rig.cmd("start_training")
    assert res == {"ok": False, "error": "signal_invalid", "message": "센서 신호를 확인한 뒤 다시 시도하세요."}


def test_sensor_recovers_automatically(make_rig):
    rig = make_rig()
    rig.adc.raw = 1.0  # 포화
    rig.run(1.0)
    assert rig.state["signal"] == "invalid"
    rig.adc.raw = None
    rig.run(2.0)
    s = rig.state
    assert s["signal"] == "ok" and s["motorState"] == "standby"
    assert any(e["code"] == "signal_ok" for e in rig.svc.build_state(pop_events=True)["events"])


def test_read_failure_counts_as_invalid_signal(make_rig):
    rig = make_rig()
    rig.adc.fail = True
    rig.run(1.0)
    assert rig.state["signal"] == "invalid" and rig.state["motorState"] == "error"


def test_app_disconnect_stops_motor_immediately_and_saves(make_rig):
    rig = make_rig()
    rig.cmd("start_training")
    rig.adc.level = "strong"
    rig.run(3.0)
    rig.svc.client_disconnected()  # 마지막 앱이 끊김
    rig.run(1.0, keepalive=False)
    s = rig.state
    assert s["motorState"] == "stopped" and s["stopReason"] == "comm_lost" and s["motorAngle"] == 0.0
    assert rig.svc.db.get_session(1)["duration"] >= 3


def test_heartbeat_timeout_stops_motor(make_rig):
    rig = make_rig()
    rig.cmd("start_training")
    rig.adc.level = "strong"
    rig.run(2.0)  # 앱 신호 있음
    assert rig.state["motorState"] == "assisting"
    rig.run(6.0, keepalive=False)  # 5초 넘게 앱 신호 없음(소켓은 열린 채)
    assert rig.state["motorState"] == "stopped" and rig.state["stopReason"] == "comm_lost"


def test_one_of_two_apps_leaving_does_not_stop(make_rig):
    rig = make_rig()
    rig.svc.client_connected()  # 두 번째 앱
    rig.cmd("start_training")
    rig.adc.level = "strong"
    rig.run(2.0)
    rig.svc.client_disconnected()
    rig.run(1.0)
    assert rig.state["motorState"] == "assisting"


def test_servo_failure_triggers_safe_stop(make_rig):
    servo = FailingServo()
    rig = make_rig(servo=servo)
    rig.cmd("start_training")
    rig.run(1.0)
    servo.fail = True
    rig.adc.level = "strong"
    rig.run(1.0)
    s = rig.state
    assert s["motorState"] == "stopped" and s["stopReason"] == "motor_fault"
    assert s["training"]["active"] is False


def test_unexpected_exception_in_tick_stops_motor(make_rig):
    rig = make_rig()
    rig.cmd("start_training")
    rig.adc.level = "strong"
    rig.run(2.0)
    rig.svc.processor = None  # 일부러 망가뜨림
    rig.run(0.1)
    assert rig.state["motorState"] == "stopped" and rig.state["stopReason"] == "internal_error"


def test_assist_value_validation(make_rig):
    rig = make_rig()
    assert rig.cmd("set_assist", value="높게")["error"] == "bad_value"
    assert rig.cmd("set_assist", value=True)["error"] == "bad_value"
    assert rig.cmd("set_assist")["error"] == "bad_value"
    assert rig.cmd("set_assist", value=250)["applied"] == 100
    assert rig.cmd("set_assist", value=-3)["applied"] == 0
    assert rig.state["assistLevel"] == 0


def test_assist_upper_limit_setting(make_rig):
    rig = make_rig(max_assist_level=70)
    assert rig.cmd("set_assist", value=100)["applied"] == 70


def test_unknown_command(make_rig):
    assert make_rig().cmd("self_destruct")["error"] == "unknown_command"


# ---------------------------------------------------------------- 보정
def calibrate(rig, phase, seconds=3.3):
    res = rig.cmd("calibrate", phase=phase)
    assert res["ok"], res
    rig.run(seconds)


def test_full_calibration_flow_and_persistence(make_rig, tmp_path):
    rig = make_rig()
    calibrate(rig, "rest")
    s = rig.state
    assert s["calibration"]["phase"] is None
    assert s["calibration"]["restMeasured"] is True and s["calibration"]["calibrated"] is False
    calibrate(rig, "contract")
    cal = rig.svc.calibration
    assert cal.calibrated
    assert math.isclose(cal.rest, 0.03, abs_tol=0.005)
    assert math.isclose(cal.contract, 0.28, abs_tol=0.02)
    msgs = [e["code"] for e in rig.svc.build_state(pop_events=True)["events"]]
    assert "calibration_saved" in msgs and "calibration_done" in msgs
    # 새로 시작한 서비스가 같은 파일에서 보정값을 읽는다
    again = make_rig()
    assert again.svc.calibration.calibrated
    assert math.isclose(again.svc.calibration.contract, cal.contract)


def test_calibration_progress_and_motor_stays_still(make_rig):
    rig = make_rig()
    rig.cmd("calibrate", phase="rest")
    rig.run(1.5)
    s = rig.state
    assert s["calibration"]["phase"] == "rest" and 0.4 < s["calibration"]["progress"] < 0.6
    assert s["motorAngle"] == 0.0


def test_calibration_refused_during_training(make_rig):
    rig = make_rig()
    rig.cmd("start_training")
    assert rig.cmd("calibrate", phase="rest")["error"] == "busy_training"


def test_training_refused_during_calibration(make_rig):
    rig = make_rig()
    rig.cmd("calibrate", phase="rest")
    assert rig.cmd("start_training")["error"] == "calibrating"


def test_calibration_cancel(make_rig):
    rig = make_rig()
    rig.cmd("calibrate", phase="contract")
    rig.run(1.0)
    assert rig.cmd("calibrate", phase="cancel")["ok"]
    rig.run(0.1)
    assert rig.state["calibration"]["phase"] is None
    assert rig.svc.calibration.contract_measured is False


def test_bad_phase(make_rig):
    assert make_rig().cmd("calibrate", phase="sideways")["error"] == "bad_phase"


def test_calibration_fails_when_contraction_is_too_weak(make_rig):
    rig = make_rig()
    calibrate(rig, "rest")
    rig.adc.hint = None
    # '수축' 측정 중에도 힘을 안 주는 경우를 흉내: 수축 단계에서 휴식 진폭을 그대로 내보낸다
    rig.adc.AMP = dict(rig.adc.AMP, strong=0.03)
    calibrate(rig, "contract")
    assert rig.svc.calibration.calibrated is False
    codes = [e for e in rig.svc.build_state(pop_events=True)["events"] if e["code"] == "calibration_failed"]
    assert codes and "다시 측정" in codes[0]["message"]


def test_calibration_changes_activity_scale(make_rig):
    rig = make_rig()
    rig.adc.level = "weak"
    rig.run(1.0)
    before = rig.state["activity"]
    rig.svc.calibration = type(rig.svc.calibration)(0.03, 0.15, True, True, None)  # 수축 기준을 낮춤
    rig.run(1.0)
    assert rig.state["activity"] > before


def test_calibration_aborts_if_signal_lost(make_rig):
    rig = make_rig()
    rig.cmd("calibrate", phase="rest")
    rig.run(0.5)
    rig.adc.raw = 0.0
    rig.run(1.5)
    assert rig.state["calibration"]["phase"] is None
    codes = [e["code"] for e in rig.svc.build_state(pop_events=True)["events"]]
    assert "calibration_cancelled" in codes


# ---------------------------------------------------------------- 기타
def test_today_count_includes_live_session(make_rig):
    rig = make_rig()
    rig.cmd("start_training")
    rig.run(1.0)
    rig.adc.level = "strong"
    rig.run(2.0)
    assert rig.state["today"]["movementCount"] == 1
    rig.cmd("stop_training")
    rig.clock.t += 2.0
    assert rig.state["today"]["movementCount"] == 1


def test_wave_points_are_sent_once_and_bounded(make_rig):
    rig = make_rig()
    rig.run(1.0)  # 100회 읽음
    first = rig.svc.build_state(with_wave=True)
    assert 0 < len(first["wave"]) <= 40
    assert rig.svc.build_state(with_wave=True)["wave"] == []
    assert all(0 <= v <= 150 for v in first["wave"])


def test_recovers_unfinished_session_on_start(make_rig, tmp_path):
    from datetime import datetime

    db = Database(":memory:")
    sid = db.create_session(datetime(2026, 11, 24, 9, 0, 0), 50)
    db.add_samples(sid, [(10.0 + i, 5.0, 30.0, "assisting") for i in range(30)])
    rig = make_rig(db=db)
    assert db.get_session(sid)["duration"] == 29


def test_shutdown_saves_session_and_releases_motor(make_rig):
    rig = make_rig()
    rig.cmd("start_training")
    rig.run(4.0)
    rig.svc.shutdown()
    assert rig.svc.db.get_session(1)["duration"] >= 3
    assert rig.servo.released and rig.adc.closed
