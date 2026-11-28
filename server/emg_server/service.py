"""EMG 서비스: ADC 읽기 → 신호 처리 → 모터 제어 → 기록 → 앱으로 상태 전송.

``tick(now)`` 한 번이 한 주기의 전체 처리이며, 시각을 인자로 받아서 시험하기 쉽다.
실제 실행에서는 ``run()`` 이 일정한 간격으로 tick을 부르고, 일정 간격마다 상태를 구독자에게 보낸다.
"""

from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Callable, Dict, List, Optional, Tuple

from . import __version__
from .calibration import PHASES, CalibrationSession, CalibrationStore, apply_phase_result
from .config import Settings
from .controller import AssistController, MotorState, StopReason
from .db import Database
from .hardware.base import AdcReader, Servo
from .processing import (
    EmgProcessor,
    LevelClassifier,
    SignalValidator,
    compute_activity,
    compute_wave,
)

log = logging.getLogger("emg.service")

ADC_FULL_SCALE = 1023.0
MAX_WAVE_POINTS = 40


@dataclass
class _Session:
    id: int
    start_t: float
    next_record_t: float
    last_flush_t: float
    sum_activity: float = 0.0
    n: int = 0
    max_activity: float = 0.0
    buffer: List[Tuple[float, float, float, str]] = field(default_factory=list)


def _downsample(values: List[float], n: int) -> List[float]:
    """값이 n개보다 많으면 구간 평균으로 n개로 줄인다."""
    if len(values) <= n:
        return list(values)
    step = len(values) / n
    out: List[float] = []
    for i in range(n):
        a = int(i * step)
        chunk = values[a: max(a + 1, int((i + 1) * step))]
        out.append(sum(chunk) / len(chunk))
    return out


def _ok(**extra: Any) -> Dict[str, Any]:
    return {"ok": True, **extra}


def _err(code: str, message: str) -> Dict[str, Any]:
    return {"ok": False, "error": code, "message": message}


class EmgService:
    def __init__(
        self,
        settings: Settings,
        adc: AdcReader,
        servo: Servo,
        db: Database,
        calibration_store: Optional[CalibrationStore] = None,
        clock: Callable[[], float] = time.monotonic,
        wall: Callable[[], float] = time.time,
        now_dt: Callable[[], datetime] = datetime.now,
    ):
        self.s = settings
        self.adc, self.servo, self.db = adc, servo, db
        self.clock, self.wall, self.now_dt = clock, wall, now_dt
        self.store = calibration_store or CalibrationStore(
            settings.calibration_path, settings.default_rest, settings.default_contract
        )
        self.calibration = self.store.load()
        self.processor = EmgProcessor(settings.signal_type, settings.dc_tau_s, settings.env_tau_s)
        self.classifier = LevelClassifier(
            settings.weak_on, settings.weak_off, settings.strong_on, settings.strong_off
        )
        self.validator = SignalValidator(
            settings.rail_low,
            settings.rail_high,
            settings.signal_invalid_after_s,
            settings.signal_recover_after_s,
        )
        self.controller = AssistController(settings)

        self._calib: Optional[CalibrationSession] = None
        self._session: Optional[_Session] = None
        self._events: List[Dict[str, str]] = []
        self._wave: List[float] = []
        self._subscribers: List[asyncio.Queue] = []
        self._clients = 0
        self._last_seen = clock()
        self._last_angle_sent: Optional[float] = None
        self._today_cache: Tuple[float, int] = (float("-inf"), 0)
        self._warned: Dict[str, float] = {}
        self._was_valid = True
        self._task: Optional[asyncio.Task] = None
        self._running = False

        # 가장 최근 계산값
        self._env = 0.0
        self._activity = 0.0
        self._level = "rest"
        self._stop_reason: Optional[str] = None

        fixed = db.recover_unfinished()
        if fixed:
            log.warning("unfinished_sessions_recovered count=%d", fixed)

    # ====================================================================
    # 한 주기 처리
    # ====================================================================
    def tick(self, now: float) -> None:
        try:
            self._tick(now)
        except Exception:  # 어떤 오류든 모터는 안전하게 멈춘다
            if self._should_log("tick_failed", now):
                log.exception("tick_failed")
            if self.controller.latched_reason != StopReason.INTERNAL.value:
                self._safe_stop(now, StopReason.INTERNAL.value)  # 이미 멈췄으면 반복하지 않는다

    def _tick(self, now: float) -> None:
        s = self.s
        x: Optional[float] = None
        try:
            x = self.adc.read()
        except Exception as exc:  # 읽기 실패 = 센서 문제로 취급
            self._warn_once("adc_error", "adc_read_failed error=%r" % (exc,), now)

        valid = self.validator.update(x, now)
        if valid and not self._was_valid:
            self.processor.reset()  # 오래된 값이 남아 있지 않게
        if not valid and self._was_valid:
            self.classifier.reset()
            self._emit("signal_invalid", "warn", "센서 신호가 없습니다. 센서 연결을 확인하세요.")
        if valid and not self._was_valid:
            self._emit("signal_ok", "info", "센서 신호가 돌아왔습니다.")
        self._was_valid = valid

        inst = 0.0
        if x is not None:
            inst, self._env = self.processor.update(x, now)
        cal = self.calibration
        if valid:
            self._activity = compute_activity(self._env, cal.rest, cal.contract)
            self._level = self.classifier.update(self._activity)
            self._wave.append(compute_wave(inst, cal.rest, cal.contract))
            if len(self._wave) > 4 * MAX_WAVE_POINTS:
                del self._wave[: len(self._wave) - 4 * MAX_WAVE_POINTS]
        else:
            self._activity, self._level = 0.0, "rest"

        # 보정 진행
        if self._calib is not None:
            if not valid:
                self._cancel_calibration("센서 신호가 불안정해 보정을 멈췄습니다.", "error")
            else:
                self._calib.add(now, self._env)
                if self._calib.done(now):
                    self._finish_calibration(now)

        # 앱과의 연결 감시 (훈련 중에만 의미가 있다)
        if self.controller.training_active:
            silent = now - self._last_seen
            if self._clients == 0 or silent > s.heartbeat_timeout_s:
                self._comm_lost(now)

        out = self.controller.step(now, self._level, valid, calibrating=self._calib is not None)
        self._stop_reason = out.stop_reason
        self._drive_servo(out.angle, now)

        # 기록
        sess = self._session
        if sess is not None:
            sess.max_activity = max(sess.max_activity, self._activity)
            if now >= sess.next_record_t:
                sess.next_record_t = now + s.record_interval_s
                sess.sum_activity += self._activity
                sess.n += 1
                sess.buffer.append(
                    (
                        round(self.wall(), 3),
                        round(self._env * ADC_FULL_SCALE, 2),
                        round(self._activity, 1),
                        out.motor_state.value,
                    )
                )
            if len(sess.buffer) >= 25 or now - sess.last_flush_t >= 2.0:
                self._flush(sess, now)

    # ====================================================================
    # 모터
    # ====================================================================
    def _drive_servo(self, angle: float, now: float) -> None:
        last = self._last_angle_sent
        if last is not None and abs(angle - last) < 0.05 and not (angle == 0.0 and last != 0.0):
            return
        try:
            self.servo.set_angle(angle)
            self._last_angle_sent = angle
        except Exception as exc:
            self._warn_once("servo_error", "servo_failed error=%r" % (exc,), now)
            self._safe_stop(now, StopReason.MOTOR_FAULT.value)

    def _safe_stop(self, now: float, reason: str) -> None:
        """무슨 일이 있어도 모터를 멈추고 훈련을 저장한다."""
        self.controller.emergency_stop(reason)
        self._stop_reason = reason
        try:
            self._end_session(now)
        except Exception:
            log.exception("end_session_failed")
        try:
            self.servo.set_angle(0.0)
            self._last_angle_sent = 0.0
            self.controller.angle = 0.0  # 휴식 위치로 보냈으므로 상태도 맞춘다
        except Exception:
            pass
        self._emit("motor_fault" if reason != StopReason.INTERNAL.value else "internal_error", "error",
                   "장치에 문제가 생겨 모터를 정지했습니다.")

    def _comm_lost(self, now: float) -> None:
        log.warning("comm_lost clients=%d silent=%.1fs", self._clients, now - self._last_seen)
        self.controller.emergency_stop(StopReason.COMM_LOST.value)
        self._end_session(now)
        self._emit("comm_lost", "error", "앱과의 연결이 끊겨 모터를 정지했습니다.")

    # ====================================================================
    # 훈련 기록
    # ====================================================================
    def _flush(self, sess: _Session, now: float) -> None:
        rows, sess.buffer = sess.buffer, []
        sess.last_flush_t = now
        self.db.add_samples(sess.id, rows)

    def _end_session(self, now: float) -> Optional[Dict[str, Any]]:
        sess = self._session
        if sess is None:
            return None
        self._flush(sess, now)
        self._session = None
        self._today_cache = (float("-inf"), 0)
        duration = int(round(now - sess.start_t))
        count = self.controller.movement_count
        if duration < self.s.min_session_s:
            self.db.discard_session(sess.id)
            self._emit("session_discarded", "info", "훈련 시간이 너무 짧아 저장하지 않았습니다.")
            log.info("training_discarded session=%d duration=%ds", sess.id, duration)
            return {"saved": False, "sessionId": sess.id}
        avg = sess.sum_activity / sess.n if sess.n else 0.0
        self.db.finish_session(
            sess.id, duration, count, avg, sess.max_activity, self.controller.assist_level
        )
        self._emit("session_saved", "info", f"훈련 기록을 저장했습니다. (동작 {count}회)")
        log.info(
            "training_saved session=%d duration=%ds movements=%d avg=%.1f max=%.1f assist=%d",
            sess.id, duration, count, avg, sess.max_activity, self.controller.assist_level,
        )
        return {"saved": True, "sessionId": sess.id, "duration": duration, "movementCount": count}

    def _today_count(self, now: float) -> int:
        t, value = self._today_cache
        if now - t >= 1.0:
            value = self.db.today_movement_count(self.now_dt().date())
            self._today_cache = (now, value)
        return value

    # ====================================================================
    # 보정
    # ====================================================================
    def _cancel_calibration(self, message: str, level: str = "info") -> None:
        self._calib = None
        self._set_phase_hint(None)
        self._emit("calibration_cancelled", level, message)

    def _finish_calibration(self, now: float) -> None:
        calib = self._calib
        assert calib is not None
        self._calib = None
        self._set_phase_hint(None)
        value = calib.result()
        if value is None:
            self._emit("calibration_failed", "error", "측정값이 부족합니다. 다시 시도하세요.")
            return
        before = self.calibration.calibrated
        new, error = apply_phase_result(self.calibration, calib.phase, value, self.s.min_calibration_span)
        if error:
            self._emit("calibration_failed", "error", error)
            return
        self.calibration = new
        self.store.save(new)
        label = "휴식" if calib.phase == "rest" else "수축"
        if new.calibrated and not before:
            self._emit("calibration_done", "info", f"{label} 기준을 저장했습니다. 보정이 완료되었습니다.")
        else:
            self._emit("calibration_saved", "info", f"{label} 기준을 저장했습니다.")
        log.info("calibration phase=%s value=%.4f calibrated=%s", calib.phase, value, new.calibrated)

    def _set_phase_hint(self, phase: Optional[str]) -> None:
        hook = getattr(self.adc, "set_phase_hint", None)
        if callable(hook):
            hook(phase)

    # ====================================================================
    # 앱에서 온 명령
    # ====================================================================
    def handle_command(self, msg: Dict[str, Any]) -> Dict[str, Any]:
        cmd = msg.get("cmd")
        now = self.clock()
        try:
            if cmd == "set_assist":
                value = msg.get("value")
                if isinstance(value, bool) or not isinstance(value, (int, float)):
                    return _err("bad_value", "보조 강도는 숫자여야 합니다.")
                applied = self.controller.set_assist_level(value)
                log.info("assist_level_set requested=%s applied=%d", value, applied)
                return _ok(applied=applied)
            if cmd == "start_training":
                return self._cmd_start(now)
            if cmd == "stop_training":
                result = self._end_session(now)
                self.controller.end_training()
                return _ok(**(result or {"saved": False}))
            if cmd == "emergency_stop":
                self.controller.emergency_stop(StopReason.USER.value)
                result = self._end_session(now)
                self._emit("motor_stopped", "warn", "모터를 정지했습니다. 다시 시작하려면 훈련 시작을 누르세요.")
                log.warning("emergency_stop by=user")
                return _ok(**(result or {"saved": False}))
            if cmd == "calibrate":
                return self._cmd_calibrate(msg.get("phase"), now)
            return _err("unknown_command", f"알 수 없는 명령입니다: {cmd}")
        except Exception:
            log.exception("command_failed cmd=%s", cmd)
            return _err("internal", "장치에서 명령을 처리하지 못했습니다.")

    def _cmd_start(self, now: float) -> Dict[str, Any]:
        if self.controller.training_active:
            return _ok(already=True, sessionId=self._session.id if self._session else None)
        if self._calib is not None:
            return _err("calibrating", "보정 중에는 훈련을 시작할 수 없습니다.")
        if not self.validator.valid:
            return _err("signal_invalid", "센서 신호를 확인한 뒤 다시 시도하세요.")
        self.controller.start_training()
        sid = self.db.create_session(self.now_dt(), self.controller.assist_level)
        self._session = _Session(id=sid, start_t=now, next_record_t=now, last_flush_t=now)
        log.info("training_started session=%d assist=%d", sid, self.controller.assist_level)
        return _ok(sessionId=sid)

    def _cmd_calibrate(self, phase: Any, now: float) -> Dict[str, Any]:
        if phase == "cancel":
            if self._calib is not None:
                self._cancel_calibration("보정을 취소했습니다.")
            return _ok()
        if phase not in PHASES:
            return _err("bad_phase", "보정 단계는 rest 또는 contract여야 합니다.")
        if self.controller.training_active:
            return _err("busy_training", "훈련 중에는 보정할 수 없습니다. 먼저 훈련을 끝내세요.")
        if not self.validator.valid:
            return _err("signal_invalid", "센서 신호를 확인한 뒤 다시 시도하세요.")
        self._calib = CalibrationSession(phase, now, self.s.calibration_seconds)
        self._set_phase_hint(phase)
        log.info("calibration_started phase=%s", phase)
        return _ok(phase=phase, seconds=self.s.calibration_seconds)

    # ====================================================================
    # 앱 연결 관리
    # ====================================================================
    def client_connected(self) -> None:
        self._clients += 1
        self._last_seen = self.clock()

    def touch_client(self) -> None:
        self._last_seen = self.clock()

    def client_disconnected(self) -> None:
        self._clients = max(0, self._clients - 1)
        if self._clients == 0 and self.controller.training_active:
            self._comm_lost(self.clock())

    @property
    def client_count(self) -> int:
        return self._clients

    # ====================================================================
    # 상태 / 구독
    # ====================================================================
    def _emit(self, code: str, level: str, message: str) -> None:
        self._events.append({"code": code, "level": level, "message": message})
        if len(self._events) > 20:
            del self._events[:-20]

    def _should_log(self, key: str, now: float, every_s: float = 5.0) -> bool:
        """같은 종류의 로그가 every_s초에 한 번만 나오게 한다."""
        if now - self._warned.get(key, float("-inf")) >= every_s:
            self._warned[key] = now
            return True
        return False

    def _warn_once(self, key: str, text: str, now: float) -> None:
        if self._should_log(key, now):
            log.warning(text)

    def build_state(self, with_wave: bool = False, pop_events: bool = False) -> Dict[str, Any]:
        now = self.clock()
        c, cal, sess = self.controller, self.calibration, self._session
        wave: List[float] = []
        if with_wave and self._wave:
            wave = [round(v, 1) for v in _downsample(self._wave, MAX_WAVE_POINTS)]
            self._wave = []
        events: List[Dict[str, str]] = []
        if pop_events:
            events, self._events = self._events, []
        calib = self._calib
        return {
            "type": "state",
            "v": 1,
            "t": round(self.wall(), 3),
            "mode": self.s.mode,
            "emgValue": round(self._env * ADC_FULL_SCALE, 1),
            "activity": round(self._activity, 1),
            "level": self._level,
            "wave": wave,
            "motorState": c.motor_state.value,
            "stopReason": self._stop_reason,
            "motorAngle": round(c.angle, 1),
            "assistLevel": c.assist_level,
            "signal": "ok" if self.validator.valid else "invalid",
            "training": {
                "active": c.training_active,
                "sessionId": sess.id if sess else None,
                "elapsedS": int(now - sess.start_t) if sess else 0,
                "movementCount": c.movement_count if c.training_active else 0,
            },
            "today": {
                "movementCount": self._today_count(now) + (c.movement_count if c.training_active else 0)
            },
            "calibration": {
                "calibrated": cal.calibrated,
                "restMeasured": cal.rest_measured,
                "contractMeasured": cal.contract_measured,
                "phase": calib.phase if calib else None,
                "progress": round(calib.progress(now), 2) if calib else 0.0,
                "restLevel": round(cal.rest * ADC_FULL_SCALE, 1),
                "contractLevel": round(cal.contract * ADC_FULL_SCALE, 1),
            },
            "events": events,
        }

    def status(self) -> Dict[str, Any]:
        return {
            "name": "Tendra",
            "version": __version__,
            "mode": self.s.mode,
            "db_file": self.s.db_filename,
            "server_time": self.now_dt().isoformat(timespec="seconds"),
            "training_active": self.controller.training_active,
            "calibrated": self.calibration.calibrated,
            "signal": "ok" if self.validator.valid else "invalid",
            "clients": self._clients,
        }

    def subscribe(self) -> "asyncio.Queue[Dict[str, Any]]":
        q: "asyncio.Queue[Dict[str, Any]]" = asyncio.Queue(maxsize=100)
        self._subscribers.append(q)
        return q

    def unsubscribe(self, q: "asyncio.Queue[Dict[str, Any]]") -> None:
        if q in self._subscribers:
            self._subscribers.remove(q)

    @staticmethod
    def offer(q: "asyncio.Queue[Dict[str, Any]]", msg: Dict[str, Any]) -> None:
        """큐가 가득 차면 가장 오래된 메시지를 버리고 새 것을 넣는다."""
        if q.full():
            try:
                q.get_nowait()
            except asyncio.QueueEmpty:
                pass
        q.put_nowait(msg)

    def broadcast(self) -> None:
        msg = self.build_state(with_wave=True, pop_events=True)
        for q in list(self._subscribers):
            self.offer(q, msg)

    # ====================================================================
    # 실행 / 종료
    # ====================================================================
    async def run(self) -> None:
        self._running = True
        period = 1.0 / self.s.sample_rate_hz
        stream_period = 1.0 / self.s.stream_rate_hz
        next_tick = self.clock()
        next_stream = next_tick
        while self._running:
            now = self.clock()
            self.tick(now)
            if now >= next_stream:
                self.broadcast()
                next_stream = now + stream_period
            next_tick += period
            delay = next_tick - self.clock()
            if delay < -0.5:  # 너무 밀렸으면 따라잡지 않고 다시 맞춘다
                next_tick = self.clock()
                delay = 0.0
            await asyncio.sleep(max(0.0, delay))

    async def start(self) -> None:
        if self._task is None:
            self._task = asyncio.create_task(self.run())

    async def stop(self) -> None:
        self._running = False
        if self._task is not None:
            await self._task
            self._task = None
        self.shutdown()

    def shutdown(self) -> None:
        """종료 시: 훈련을 저장하고 모터를 휴식 위치로 보낸 뒤 힘을 푼다."""
        try:
            self._end_session(self.clock())
        except Exception:
            log.exception("end_session_failed")
        try:
            self.servo.set_angle(0.0)
            self.servo.release()
        except Exception:
            log.exception("servo_release_failed")
        try:
            self.adc.close()
        except Exception:
            pass
