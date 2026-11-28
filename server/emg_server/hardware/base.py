"""하드웨어 추상화. 다른 ADC나 모터를 쓰려면 이 두 규칙만 맞춰 새로 만들면 된다."""

from __future__ import annotations

from typing import Protocol


class AdcReader(Protocol):
    def read(self) -> float:
        """ADC 값을 0.0~1.0으로 정규화해서 돌려준다. 읽기에 실패하면 예외를 던진다."""
        ...

    def close(self) -> None:
        ...


class Servo(Protocol):
    def set_angle(self, assist_angle_deg: float) -> None:
        """휴식 위치에서 얼마나 움직일지(0 이상)를 도 단위로 지정한다."""
        ...

    def release(self) -> None:
        """PWM 신호를 끊는다. 서보가 힘을 풀고 떨림이 멈춘다."""
        ...
