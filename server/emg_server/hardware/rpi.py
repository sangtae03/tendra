"""Raspberry Pi 실제 하드웨어: MCP3008(ADC) + 서보모터. gpiozero를 쓴다.

gpiozero는 Raspberry Pi에서만 설치하면 되므로 이 파일은 필요할 때만 불러온다.
배선은 docs/실행_및_하드웨어_연결_안내서.md 를 보세요.
"""

from __future__ import annotations

from ..config import Settings


class GpiozeroAdc:
    def __init__(self, channel: int = 0):
        from gpiozero import MCP3008  # type: ignore[import-not-found]

        self._adc = MCP3008(channel=channel)

    def read(self) -> float:
        """0.0~1.0. 기준 전압(Vref)에 대한 비율이다."""
        return float(self._adc.value)

    def close(self) -> None:
        self._adc.close()


class GpiozeroServo:
    """휴식 위치(home)를 기준으로 assist_angle_deg 만큼 움직인다.

    소프트웨어 제한(max_assist_angle_deg)과 드라이버 제한(servo_hard_limit_deg)을 모두 적용한다.
    """

    def __init__(self, settings: Settings):
        from gpiozero import AngularServo  # type: ignore[import-not-found]

        self._s = settings
        self._servo = AngularServo(
            settings.servo_pin,
            min_angle=-90,
            max_angle=90,
            initial_angle=self.to_servo_angle(0.0),
            min_pulse_width=settings.servo_min_pulse_ms / 1000.0,
            max_pulse_width=settings.servo_max_pulse_ms / 1000.0,
        )

    def to_servo_angle(self, assist_angle: float) -> float:
        """보조 각도(0 이상)를 서보 각도(-90~90)로 바꾼다. 어떤 값이 들어와도 제한 안에 있다."""
        s = self._s
        assist = max(0.0, min(s.max_assist_angle_deg, assist_angle))
        angle = s.servo_home_deg + s.servo_direction * assist
        low = s.servo_home_deg - s.servo_hard_limit_deg
        high = s.servo_home_deg + s.servo_hard_limit_deg
        return max(-90.0, min(90.0, max(low, min(high, angle))))

    def set_angle(self, assist_angle_deg: float) -> None:
        self._servo.angle = self.to_servo_angle(assist_angle_deg)

    def release(self) -> None:
        self._servo.detach()
