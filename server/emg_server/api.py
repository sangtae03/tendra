"""FastAPI 앱: WebSocket(/ws)으로 실시간 상태·명령, REST(/api/...)로 기록 조회.

로그인은 없다. 같은 Wi-Fi 안에서만 쓰는 수업용 프로토타입이므로 인터넷에 노출하지 마세요.
"""

from __future__ import annotations

import asyncio
import json
import logging
from contextlib import asynccontextmanager
from datetime import date, timedelta
from typing import Any, Dict, Optional

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from . import __version__
from .config import Settings
from .db import Database
from .hardware import create_hardware
from .service import EmgService

log = logging.getLogger("emg.api")


def build_service(settings: Settings) -> EmgService:
    adc, servo = create_hardware(settings)
    db = Database(settings.db_path)
    return EmgService(settings, adc, servo, db)


def create_app(
    settings: Optional[Settings] = None,
    service: Optional[EmgService] = None,
    run_loop: bool = True,
) -> FastAPI:
    """service를 직접 넘기면(시험용) 그것을 쓰고, 아니면 설정으로 만든다."""
    if service is None:
        settings = settings or Settings.from_env()
        service = build_service(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if run_loop:
            await service.start()
        log.info("server_started mode=%s db=%s", service.s.mode, service.s.db_filename)
        try:
            yield
        finally:
            if run_loop:
                await service.stop()
            else:
                service.shutdown()
            service.db.close()

    app = FastAPI(title="Tendra 서버", version=__version__, lifespan=lifespan)
    app.state.service = service
    app.add_middleware(
        CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"]
    )

    # ------------------------------------------------------------ REST
    @app.get("/")
    def root() -> Dict[str, Any]:
        return {"name": "Tendra", "version": __version__, "docs": "/docs", "websocket": "/ws"}

    @app.get("/api/status")
    def status() -> Dict[str, Any]:
        return service.status()

    @app.get("/api/sessions")
    def sessions(
        date_from: Optional[date] = Query(None, alias="from"),
        date_to: Optional[date] = Query(None, alias="to"),
        limit: int = Query(100, ge=1, le=500),
    ) -> Dict[str, Any]:
        return {"sessions": service.db.list_sessions(date_from, date_to, limit)}

    @app.get("/api/sessions/{session_id}")
    def session_detail(session_id: int, max_points: int = Query(300, ge=0, le=2000)) -> Dict[str, Any]:
        found = service.db.get_session(session_id)
        if found is None:
            raise HTTPException(status_code=404, detail="해당 훈련 기록이 없습니다.")
        return {"session": found, "samples": service.db.get_samples(session_id, max_points)}

    @app.get("/api/summary/week")
    def weekly(start: Optional[date] = None) -> Dict[str, Any]:
        """start부터 7일. 생략하면 오늘을 마지막 날로 하는 최근 7일."""
        first = start or (service.now_dt().date() - timedelta(days=6))
        return service.db.weekly_summary(first)

    @app.delete("/api/data")
    def clear_data(confirm: bool = False) -> Dict[str, Any]:
        """현재 모드(DB 파일)의 기록만 지운다. confirm=true가 있어야 하고 훈련 중에는 거부한다."""
        if not confirm:
            raise HTTPException(status_code=400, detail="confirm=true가 필요합니다.")
        if service.controller.training_active:
            raise HTTPException(status_code=409, detail="훈련 중에는 기록을 지울 수 없습니다.")
        n = service.db.clear_all()
        log.warning("data_cleared sessions=%d db=%s", n, service.s.db_filename)
        return {"deleted_sessions": n, "db_file": service.s.db_filename}

    # ------------------------------------------------------- WebSocket
    @app.websocket("/ws")
    async def ws_endpoint(websocket: WebSocket) -> None:
        await websocket.accept()
        service.client_connected()
        queue = service.subscribe()

        async def sender() -> None:
            while True:
                msg = await queue.get()
                await websocket.send_json(msg)

        sender_task = asyncio.create_task(sender())
        service.offer(
            queue,
            {"type": "hello", "version": __version__, "mode": service.s.mode, "state": service.build_state()},
        )
        try:
            while True:
                raw = await websocket.receive_text()
                service.touch_client()
                try:
                    data = json.loads(raw)
                    if not isinstance(data, dict):
                        raise ValueError("객체가 아님")
                except ValueError:
                    service.offer(queue, {"type": "ack", "ok": False, "error": "bad_json",
                                          "message": "메시지 형식이 올바르지 않습니다."})
                    continue
                kind = data.get("type")
                if kind == "ping":
                    service.offer(queue, {"type": "pong", "t": data.get("t")})
                elif kind == "command":
                    result = service.handle_command(data)
                    service.offer(
                        queue,
                        {"type": "ack", "id": data.get("id"), "cmd": data.get("cmd"), **result,
                         "state": service.build_state()},
                    )
                else:
                    service.offer(queue, {"type": "ack", "ok": False, "error": "unknown_type",
                                          "message": "알 수 없는 메시지입니다."})
        except WebSocketDisconnect:
            pass
        finally:
            sender_task.cancel()
            service.unsubscribe(queue)
            service.client_disconnected()

    return app
