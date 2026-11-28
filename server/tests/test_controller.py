import math

import pytest

from emg_server.config import Settings
from emg_server.controller import AssistController, MotorState


@pytest.fixture
def ctl():
    return AssistController(Settings(default_assist_level=50))


def run(ctl, level, seconds, t0, valid=True, dt=0.01, calibrating=False):
    t, out = t0, None
    for _ in range(int(round(seconds / dt))):
        t += dt
        out = ctl.step(t, level, valid, calibrating)
    return out, t


def test_idle_when_not_training(ctl):
    out, _ = run(ctl, "strong", 1.0, 0.0)
    assert out.motor_state == MotorState.STANDBY
    assert out.angle == 0.0


def test_strong_moves_to_scaled_angle(ctl):
    ctl.start_training()
    out, _ = run(ctl, "strong", 2.0, 0.0)
    assert out.motor_state == MotorState.ASSISTING
    assert math.isclose(out.angle, 30.0 * 0.5)  # 최대 30° × 보조 강도 50%


def test_weak_moves_half_as_far(ctl):
    ctl.start_training()
    out, _ = run(ctl, "weak", 2.0, 0.0)
    assert math.isclose(out.angle, 30.0 * 0.5 * 0.5)


def test_angle_change_is_rate_limited(ctl):
    ctl.set_assist_level(100)
    ctl.start_training()
    out, _ = run(ctl, "strong", 0.1, 0.0)  # 0.1초 → 최대 9°
    assert out.angle <= 9.0 + 1e-6
    assert out.angle < out.target_angle


def test_returns_to_zero_at_rest(ctl):
    ctl.start_training()
    _, t = run(ctl, "strong", 1.0, 0.0)
    out, _ = run(ctl, "rest", 1.0, t)
    assert out.angle == 0.0
    assert out.motor_state == MotorState.STANDBY


def test_zero_assist_level_never_moves(ctl):
    ctl.set_assist_level(0)
    ctl.start_training()
    out, _ = run(ctl, "strong", 1.0, 0.0)
    assert out.angle == 0.0
    assert out.motor_state == MotorState.STANDBY
    assert ctl.movement_count == 0


def test_assist_level_is_clamped():
    c = AssistController(Settings(max_assist_level=80))
    assert c.set_assist_level(150) == 80
    assert c.set_assist_level(-5) == 0
    assert c.set_assist_level(33.6) == 34


def test_movement_counted_on_rest_to_contraction(ctl):
    ctl.start_training()
    t = 0.0
    for _ in range(3):
        _, t = run(ctl, "rest", 1.0, t)
        _, t = run(ctl, "weak", 1.0, t)
    assert ctl.movement_count == 3


def test_weak_to_strong_is_not_a_new_movement(ctl):
    ctl.start_training()
    _, t = run(ctl, "rest", 1.0, 0.0)
    _, t = run(ctl, "weak", 1.0, t)
    _, t = run(ctl, "strong", 1.0, t)
    assert ctl.movement_count == 1


def test_movement_gap_debounces_flicker(ctl):
    ctl.start_training()
    t = 0.0
    _, t = run(ctl, "rest", 0.5, t)
    for _ in range(4):  # 0.1초 간격으로 쥐었다 폈다
        _, t = run(ctl, "weak", 0.1, t)
        _, t = run(ctl, "rest", 0.1, t)
    assert ctl.movement_count == 1


def test_already_contracting_at_start_is_not_counted(ctl):
    t = 0.0
    ctl.start_training()
    _, t = run(ctl, "strong", 1.0, t)  # 시작할 때 이미 힘을 주고 있음
    assert ctl.movement_count == 0


def test_emergency_stop_latches_until_new_start(ctl):
    ctl.start_training()
    _, t = run(ctl, "strong", 1.0, 0.0)
    ctl.emergency_stop("user")
    out, t = run(ctl, "strong", 1.0, t)
    assert out.motor_state == MotorState.STOPPED
    assert out.stop_reason == "user"
    assert out.angle == 0.0
    assert not ctl.training_active
    ctl.start_training()
    out, _ = run(ctl, "strong", 1.0, t)
    assert out.motor_state == MotorState.ASSISTING


def test_invalid_signal_returns_motor_home_and_reports_error(ctl):
    ctl.start_training()
    _, t = run(ctl, "strong", 1.0, 0.0)
    assert ctl.angle > 0
    out, t = run(ctl, "strong", 1.0, t, valid=False)
    assert out.motor_state == MotorState.ERROR
    assert out.stop_reason == "signal_invalid"
    assert out.angle == 0.0


def test_recovers_after_signal_returns_without_latch(ctl):
    ctl.start_training()
    _, t = run(ctl, "strong", 1.0, 0.0)
    _, t = run(ctl, "strong", 0.5, t, valid=False)
    out, _ = run(ctl, "strong", 1.0, t)
    assert out.motor_state == MotorState.ASSISTING


def test_signal_loss_does_not_count_as_new_movement(ctl):
    ctl.start_training()
    _, t = run(ctl, "rest", 1.0, 0.0)
    _, t = run(ctl, "weak", 1.0, t)
    assert ctl.movement_count == 1
    _, t = run(ctl, "weak", 0.5, t, valid=False)
    _, t = run(ctl, "weak", 1.0, t)
    assert ctl.movement_count == 1


def test_calibrating_keeps_motor_still(ctl):
    ctl.start_training()
    out, _ = run(ctl, "strong", 1.0, 0.0, calibrating=True)
    assert out.angle == 0.0
    assert out.motor_state == MotorState.STANDBY


def test_angle_never_exceeds_software_limit():
    c = AssistController(Settings(max_assist_angle_deg=20.0, max_assist_level=100))
    c.set_assist_level(100)
    c.start_training()
    out, _ = run(c, "strong", 3.0, 0.0)
    assert out.angle <= 20.0 + 1e-9
