from __future__ import annotations

from typing import Tuple

from ..config import Settings
from .base import AdcReader, Servo
from .simulated import SimulatedAdc, SimulatedServo


def create_hardware(settings: Settings) -> Tuple[AdcReader, Servo]:
    """설정의 mode에 맞는 ADC와 서보를 만든다."""
    if settings.mode == "real":
        from .rpi import GpiozeroAdc, GpiozeroServo

        return GpiozeroAdc(settings.adc_channel), GpiozeroServo(settings)
    return SimulatedAdc(settings.signal_type), SimulatedServo()


__all__ = ["AdcReader", "Servo", "SimulatedAdc", "SimulatedServo", "create_hardware"]
