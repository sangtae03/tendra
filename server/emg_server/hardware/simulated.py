"""하드웨어 없이 쓰는 가상 ADC와 가상 서보."""

from __future__ import annotations

import math
import random
import time
from typing import Callable, List, Optional, Tuple

# (지속 시간 s, 단계)  한 바퀴 약 19초
DEFAULT_SCENARIO: List[Tuple[float, str]] = [
    (2.0, "rest"),
    (2.5, "weak"),
    (1.5, "rest"),
    (2.5, "strong"),
    (2.0, "rest"),
    (2.0, "weak"),
    (1.0, "rest"),
    (2.5, "strong"),
    (3.0, "rest"),
]

# 기본 보정값(rest 0.03 ~ contract 0.30)에서 휴식 ≈ 0%, 약한 ≈ 40%, 강한 ≈ 93%가 되도록 한 포락선 수준
LEVEL_ENVELOPE = {"rest": 0.03, "weak": 0.14, "strong": 0.28}
_MEAN_ABS_OF_UNIT_GAUSS = 0.7979  # E|N(0,1)|


class SimulatedAdc:
    """무작위 EMG 비슷한 신호를 만든다.

    - raw: 0.5 중심으로 흔들리는 신호(진폭이 수축 세기에 비례)
    - envelope: 0 이상인 포락선 신호
    ``set_phase_hint('rest'|'contract'|None)`` 로 보정 중에는 시나리오를 잠시 고정한다.
    """

    def __init__(
        self,
        signal_type: str = "raw",
        clock: Callable[[], float] = time.monotonic,
        seed: Optional[int] = None,
        scenario: Optional[List[Tuple[float, str]]] = None,
    ):
        self.signal_type = signal_type
        self._clock = clock
        self._rng = random.Random(seed)
        self._scenario = scenario or DEFAULT_SCENARIO
        self._cycle = sum(d for d, _ in self._scenario)
        self._t0 = clock()
        self._hint: Optional[str] = None
        self._level = LEVEL_ENVELOPE["rest"]
        self._last_t = self._t0
        self.fail = False  # 테스트에서 센서 분리를 흉내 낼 때 True

    def set_phase_hint(self, phase: Optional[str]) -> None:
        self._hint = phase

    def current_stage(self) -> str:
        if self._hint == "rest":
            return "rest"
        if self._hint == "contract":
            return "strong"
        pos = (self._clock() - self._t0) % self._cycle
        for dur, stage in self._scenario:
            if pos < dur:
                return stage
            pos -= dur
        return "rest"

    def read(self) -> float:
        if self.fail:
            raise OSError("가상 센서 분리")
        now = self._clock()
        dt = max(0.0, now - self._last_t)
        self._last_t = now
        target = LEVEL_ENVELOPE[self.current_stage()]
        alpha = 1.0 - math.exp(-dt / 0.15) if dt > 0 else 0.0
        self._level += alpha * (target - self._level)
        noise = self._rng.gauss(0.0, 1.0)
        if self.signal_type == "raw":
            sigma = self._level / _MEAN_ABS_OF_UNIT_GAUSS
            value = 0.5 + sigma * noise
        else:
            value = max(0.0, self._level * (1.0 + 0.10 * noise))
        return min(0.99, max(0.01, value))

    def close(self) -> None:
        pass


class SimulatedServo:
    def __init__(self) -> None:
        self.angle = 0.0
        self.released = False
        self.history: List[float] = []

    def set_angle(self, assist_angle_deg: float) -> None:
        self.angle = assist_angle_deg
        self.released = False
        self.history.append(assist_angle_deg)

    def release(self) -> None:
        self.released = True
