"""EMG 신호 처리: 직류 제거 → 정류 → 포락선 → 활성도(%) → 3단계 판정, 신호 유효성 검사.

시간 상수 기반(지수 평활)이라 샘플링 주기가 흔들려도 결과가 거의 달라지지 않는다.
"""

from __future__ import annotations

import math
from typing import Optional, Tuple


class EmgProcessor:
    """ADC 값(0~1)을 받아 (순간 정류값, 포락선)을 돌려준다."""

    def __init__(self, signal_type: str = "raw", dc_tau_s: float = 1.0, env_tau_s: float = 0.12):
        self.signal_type = signal_type
        self.dc_tau_s = dc_tau_s
        self.env_tau_s = env_tau_s
        self.reset()

    def reset(self) -> None:
        self._mean: Optional[float] = None
        self._env = 0.0
        self._last_t: Optional[float] = None

    @property
    def envelope(self) -> float:
        return self._env

    def update(self, x: float, t: float) -> Tuple[float, float]:
        if self._last_t is None:
            self._last_t = t
            self._mean = x
            self._env = 0.0 if self.signal_type == "raw" else x
            return (0.0 if self.signal_type == "raw" else x), self._env
        dt = max(t - self._last_t, 1e-6)
        self._last_t = t

        if self.signal_type == "raw":
            a_dc = 1.0 - math.exp(-dt / self.dc_tau_s)
            self._mean += a_dc * (x - self._mean)  # type: ignore[operator]
            inst = abs(x - self._mean)  # type: ignore[operator]
        else:  # envelope: 센서가 이미 포락선을 줌. 그대로 평활만 한다.
            inst = x
        a_env = 1.0 - math.exp(-dt / self.env_tau_s)
        self._env += a_env * (inst - self._env)
        return inst, self._env


def compute_activity(envelope: float, rest: float, contract: float) -> float:
    """포락선을 0~100% 활성도로 바꾼다. (휴식 수준=0%, 수축 수준=100%)"""
    span = contract - rest
    if span <= 1e-9:
        return 0.0
    return max(0.0, min(100.0, (envelope - rest) / span * 100.0))


def compute_wave(instant: float, rest: float, contract: float) -> float:
    """그래프용 순간값. 활성도와 같은 눈금(%)이며 100%를 조금 넘을 수 있다."""
    span = contract - rest
    if span <= 1e-9:
        return 0.0
    return max(0.0, min(150.0, (instant - rest) / span * 100.0))


class LevelClassifier:
    """활성도(%)를 휴식/약한 수축/강한 수축으로 나눈다. 경계 근처에서 떨리지 않게 히스테리시스를 둔다."""

    def __init__(self, weak_on: float, weak_off: float, strong_on: float, strong_off: float):
        self.weak_on, self.weak_off = weak_on, weak_off
        self.strong_on, self.strong_off = strong_on, strong_off
        self.level = "rest"

    def reset(self) -> None:
        self.level = "rest"

    def update(self, activity: float) -> str:
        if self.level == "rest":
            if activity >= self.strong_on:
                self.level = "strong"
            elif activity >= self.weak_on:
                self.level = "weak"
        elif self.level == "weak":
            if activity >= self.strong_on:
                self.level = "strong"
            elif activity < self.weak_off:
                self.level = "rest"
        else:  # strong
            if activity < self.weak_off:
                self.level = "rest"
            elif activity < self.strong_off:
                self.level = "weak"
        return self.level


class SignalValidator:
    """센서가 분리됐거나 포화된 상태(값이 양 끝에 붙어 있음, 읽기 실패)를 찾아낸다.

    나쁜 상태가 ``invalid_after_s`` 이상 이어지면 무효, 다시 좋아져서
    ``recover_after_s`` 이상 이어지면 유효로 돌아온다.
    """

    def __init__(self, low: float, high: float, invalid_after_s: float, recover_after_s: float):
        self.low, self.high = low, high
        self.invalid_after_s = invalid_after_s
        self.recover_after_s = recover_after_s
        self.valid = True
        self._bad_since: Optional[float] = None
        self._good_since: Optional[float] = None

    def reset(self) -> None:
        self.valid = True
        self._bad_since = None
        self._good_since = None

    def update(self, x: Optional[float], t: float) -> bool:
        bad = x is None or (isinstance(x, float) and math.isnan(x)) or x <= self.low or x >= self.high
        if bad:
            self._good_since = None
            if self._bad_since is None:
                self._bad_since = t
            if self.valid and t - self._bad_since >= self.invalid_after_s:
                self.valid = False
        else:
            self._bad_since = None
            if self._good_since is None:
                self._good_since = t
            if not self.valid and t - self._good_since >= self.recover_after_s:
                self.valid = True
        return self.valid
