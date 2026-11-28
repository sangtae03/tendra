"""실제 하드웨어 드라이버 시험. Raspberry Pi가 없으므로 가짜 gpiozero를 끼워 넣는다."""

import sys
import types

import pytest

from emg_server.config import Settings


class FakeMCP3008:
    def __init__(self, channel):
        self.channel = channel
        self.value = 0.4
        self.closed = False

    def close(self):
        self.closed = True


class FakeAngularServo:
    instances = []

    def __init__(self, pin, **kw):
        self.pin = pin
        self.kw = kw
        self.angle = kw.get("initial_angle")
        self.detached = False
        FakeAngularServo.instances.append(self)

    def detach(self):
        self.detached = True


@pytest.fixture
def fake_gpiozero(monkeypatch):
    FakeAngularServo.instances = []
    mod = types.ModuleType("gpiozero")
    mod.MCP3008 = FakeMCP3008
    mod.AngularServo = FakeAngularServo
    monkeypatch.setitem(sys.modules, "gpiozero", mod)
    return mod


def test_adc_reads_normalized_value_and_closes(fake_gpiozero):
    from emg_server.hardware.rpi import GpiozeroAdc

    adc = GpiozeroAdc(channel=2)
    assert adc._adc.channel == 2
    assert adc.read() == 0.4
    adc.close()
    assert adc._adc.closed


def test_servo_uses_pin_and_pulse_widths_from_settings(fake_gpiozero):
    from emg_server.hardware.rpi import GpiozeroServo

    GpiozeroServo(Settings(servo_pin=12, servo_min_pulse_ms=0.6, servo_max_pulse_ms=2.3))
    s = FakeAngularServo.instances[0]
    assert s.pin == 12
    assert s.kw["min_pulse_width"] == pytest.approx(0.0006)
    assert s.kw["max_pulse_width"] == pytest.approx(0.0023)
    assert s.angle == 0.0  # 시작할 때 휴식 위치


def test_servo_angle_is_limited_by_software_and_hard_limits(fake_gpiozero):
    from emg_server.hardware.rpi import GpiozeroServo

    servo = GpiozeroServo(Settings(max_assist_angle_deg=30.0))
    servo.set_angle(20)
    assert servo._servo.angle == 20
    servo.set_angle(500)  # 소프트웨어 제한 30°
    assert servo._servo.angle == 30
    servo.set_angle(-40)  # 음수는 휴식 위치 아래로 가지 않는다
    assert servo._servo.angle == 0


def test_servo_direction_and_home_offset(fake_gpiozero):
    from emg_server.hardware.rpi import GpiozeroServo

    servo = GpiozeroServo(Settings(servo_home_deg=10.0, servo_direction=-1, max_assist_angle_deg=30.0))
    assert servo._servo.angle == 10.0
    servo.set_angle(15)
    assert servo._servo.angle == -5.0  # 10 - 15


def test_hard_limit_wins_near_the_servo_end(fake_gpiozero):
    from emg_server.hardware.rpi import GpiozeroServo

    servo = GpiozeroServo(Settings(servo_home_deg=80.0, servo_hard_limit_deg=45.0, max_assist_angle_deg=30.0))
    servo.set_angle(30)  # 80 + 30 = 110 → 서보가 낼 수 있는 90으로 제한
    assert servo._servo.angle == 90.0


def test_release_detaches_pwm(fake_gpiozero):
    from emg_server.hardware.rpi import GpiozeroServo

    servo = GpiozeroServo(Settings())
    servo.release()
    assert servo._servo.detached


def test_create_hardware_picks_real_parts_only_in_real_mode(fake_gpiozero):
    from emg_server.hardware import create_hardware
    from emg_server.hardware.rpi import GpiozeroAdc, GpiozeroServo
    from emg_server.hardware.simulated import SimulatedAdc

    adc, servo = create_hardware(Settings(mode="real"))
    assert isinstance(adc, GpiozeroAdc) and isinstance(servo, GpiozeroServo)
    adc, _ = create_hardware(Settings(mode="simulate"))
    assert isinstance(adc, SimulatedAdc)


def test_settings_validation():
    with pytest.raises(ValueError):
        Settings(mode="weird").validate()
    with pytest.raises(ValueError):
        Settings(weak_on=70).validate()  # strong_off(50)보다 커서 순서가 깨짐
    with pytest.raises(ValueError):
        Settings(max_assist_angle_deg=60.0, servo_hard_limit_deg=45.0).validate()
    with pytest.raises(ValueError):
        Settings(servo_direction=2).validate()


def test_settings_from_env_and_overrides(monkeypatch):
    monkeypatch.setenv("EMG_PORT", "9100")
    monkeypatch.setenv("EMG_MAX_ASSIST_LEVEL", "80")
    s = Settings.from_env({"mode": "real", "port": None})
    assert s.port == 9100 and s.max_assist_level == 80 and s.mode == "real"
    assert s.db_filename == "emg_real.db"
    monkeypatch.setenv("EMG_PORT", "abc")
    with pytest.raises(ValueError):
        Settings.from_env()
