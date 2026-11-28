"""보조 모터 제어 상태 기계.

규칙
- 모터는 **훈련 중**이고 **정지 래치가 없고** **신호가 유효할 때만** 움직인다.
- 휴식: 각도 0. 약한 수축: 최대 각도 × 보조 강도 × weak_fraction. 강한 수축: 최대 각도 × 보조 강도.
- 각도 변화는 초당 max_slew_deg_per_s 이하로 제한한다. (급격한 움직임 방지)
- 정지(사용자 정지, 앱 연결 끊김)는 래치된다. 새로 "훈련 시작"을 해야 풀린다.
- 센서 신호가 무효면 즉시 목표를 0으로 하고 '오류' 상태가 된다. 신호가 돌아오면 자동으로 풀린다.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import Optional

from .config import Settings


class MotorState(str, Enum):
    STANDBY = "standby"  # 대기
    ASSISTING = "assisting"  # 보조 동작 중
    STOPPED = "stopped"  # 정지
    ERROR = "error"  # 오류(센서 신호 무효)


class StopReason(str, Enum):
    USER = "user"
    SIGNAL_INVALID = "signal_invalid"
    COMM_LOST = "comm_lost"
    MOTOR_FAULT = "motor_fault"
    INTERNAL = "internal_error"


@dataclass
class ControllerOutput:
    motor_state: MotorState
    stop_reason: Optional[str]
    angle: float
    target_angle: float
    counted_movement: bool


class AssistController:
    def __init__(self, settings: Settings):
        self.s = settings
        self.assist_level: int = self._clamp_level(settings.default_assist_level)
        self.training_active = False
        self.latched_stop = False
        self.latched_reason: Optional[str] = None
        self.movement_count = 0
        self.angle = 0.0
        self.motor_state = MotorState.STANDBY
        self._prev_level: Optional[str] = None
        self._last_count_t = float("-inf")
        self._last_t: Optional[float] = None

    # --- 명령 ------------------------------------------------------------
    def _clamp_level(self, value: float) -> int:
        return int(max(0, min(self.s.max_assist_level, round(value))))

    def set_assist_level(self, value: float) -> int:
        self.assist_level = self._clamp_level(value)
        return self.assist_level

    def start_training(self) -> None:
        self.training_active = True
        self.latched_stop = False
        self.latched_reason = None
        self.movement_count = 0
        self._prev_level = None  # 시작 순간에 이미 힘을 주고 있어도 횟수로 세지 않는다
        self._last_count_t = float("-inf")

    def end_training(self) -> None:
        self.training_active = False
        self._prev_level = None

    def emergency_stop(self, reason: str = StopReason.USER.value) -> None:
        """모터를 멈추고 래치한다. 훈련도 끝난다. 다시 '훈련 시작'을 눌러야 풀린다."""
        self.latched_stop = True
        self.latched_reason = reason
        self.training_active = False
        self.motor_state = MotorState.STOPPED  # step()이 못 도는 상황에서도 상태가 맞게 보이도록
        self._prev_level = None

    # --- 주기 처리 -------------------------------------------------------
    def step(
        self, now: float, level: str, signal_valid: bool, calibrating: bool = False
    ) -> ControllerOutput:
        dt = 0.0 if self._last_t is None else max(0.0, now - self._last_t)
        self._last_t = now
        counted = False
        reason: Optional[str] = None
        target = 0.0

        if not signal_valid:
            self.motor_state = MotorState.ERROR
            reason = StopReason.SIGNAL_INVALID.value
            self._prev_level = None
        elif self.latched_stop:
            self.motor_state = MotorState.STOPPED
            reason = self.latched_reason
        elif calibrating or not self.training_active:
            self.motor_state = MotorState.STANDBY
        else:
            assist = self.assist_level
            if level == "rest" or assist <= 0:
                self.motor_state = MotorState.STANDBY
            else:
                fraction = self.s.weak_fraction if level == "weak" else 1.0
                target = self.s.max_assist_angle_deg * (assist / 100.0) * fraction
                self.motor_state = MotorState.ASSISTING
                if (
                    self._prev_level == "rest"
                    and now - self._last_count_t >= self.s.min_movement_gap_s
                ):
                    self.movement_count += 1
                    self._last_count_t = now
                    counted = True
            self._prev_level = level

        # 각도 변화율 제한
        max_step = self.s.max_slew_deg_per_s * dt
        delta = target - self.angle
        if abs(delta) <= max_step:
            self.angle = target
        else:
            self.angle += max_step if delta > 0 else -max_step
        self.angle = max(0.0, min(self.s.max_assist_angle_deg, self.angle))

        return ControllerOutput(self.motor_state, reason, self.angle, target, counted)
