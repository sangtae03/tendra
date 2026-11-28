import math

from emg_server.processing import (
    EmgProcessor,
    LevelClassifier,
    SignalValidator,
    compute_activity,
    compute_wave,
)


def feed(proc, amp, seconds, dt=0.01, start=0.0, center=0.5):
    t, k, env = start, 0, 0.0
    for _ in range(int(seconds / dt)):
        t += dt
        k += 1
        _, env = proc.update(center + amp * (1 if k % 2 else -1), t)
    return env, t


def test_raw_envelope_tracks_amplitude():
    proc = EmgProcessor("raw", dc_tau_s=1.0, env_tau_s=0.12)
    env, _ = feed(proc, 0.10, 3.0)
    assert math.isclose(env, 0.10, rel_tol=0.05)


def test_raw_ignores_dc_offset():
    a, b = EmgProcessor("raw"), EmgProcessor("raw")
    env_a, _ = feed(a, 0.05, 3.0, center=0.3)
    env_b, _ = feed(b, 0.05, 3.0, center=0.7)
    assert math.isclose(env_a, env_b, rel_tol=0.05)


def test_envelope_follows_change_with_time_constant():
    proc = EmgProcessor("raw", env_tau_s=0.12)
    _, t = feed(proc, 0.03, 2.0)
    env, _ = feed(proc, 0.28, 0.12, start=t)  # 시간 상수 1개 → 약 63%까지
    assert 0.03 + 0.25 * 0.5 < env < 0.03 + 0.25 * 0.75


def test_envelope_signal_type_passes_value_through():
    proc = EmgProcessor("envelope", env_tau_s=0.05)
    env, _ = feed(proc, 0.0, 1.0, center=0.2)
    assert math.isclose(env, 0.2, rel_tol=0.02)


def test_activity_is_clamped_and_scaled():
    assert compute_activity(0.03, 0.03, 0.30) == 0.0
    assert math.isclose(compute_activity(0.165, 0.03, 0.30), 50.0)
    assert compute_activity(0.9, 0.03, 0.30) == 100.0
    assert compute_activity(0.0, 0.03, 0.30) == 0.0


def test_activity_with_degenerate_calibration_is_zero():
    assert compute_activity(0.5, 0.3, 0.3) == 0.0
    assert compute_wave(0.5, 0.3, 0.3) == 0.0


def test_wave_is_clamped():
    assert compute_wave(10.0, 0.03, 0.30) == 150.0
    assert compute_wave(0.0, 0.03, 0.30) == 0.0


def make_classifier():
    return LevelClassifier(weak_on=25, weak_off=15, strong_on=60, strong_off=50)


def test_classifier_hysteresis_prevents_flicker():
    c = make_classifier()
    assert c.update(10) == "rest"
    assert c.update(24) == "rest"  # 켜는 기준(25) 아래
    assert c.update(26) == "weak"
    assert c.update(20) == "weak"  # 끄는 기준(15)까지는 유지
    assert c.update(14) == "rest"


def test_classifier_strong_and_back():
    c = make_classifier()
    assert c.update(70) == "strong"
    assert c.update(55) == "strong"  # 강→약 기준(50) 위
    assert c.update(49) == "weak"
    assert c.update(5) == "rest"


def test_classifier_strong_drops_straight_to_rest():
    c = make_classifier()
    c.update(80)
    assert c.update(0) == "rest"


def make_validator():
    return SignalValidator(0.005, 0.995, invalid_after_s=0.5, recover_after_s=1.0)


def test_validator_flags_stuck_low_after_delay():
    v = make_validator()
    assert v.update(0.0, 0.0)  # 아직 유예 시간 안
    assert v.update(0.0, 0.4)
    assert not v.update(0.0, 0.6)


def test_validator_flags_saturation_and_missing_reading():
    v = make_validator()
    v.update(1.0, 0.0)
    assert not v.update(1.0, 0.6)
    w = make_validator()
    w.update(None, 0.0)
    assert not w.update(None, 0.7)
    n = make_validator()
    n.update(float("nan"), 0.0)
    assert not n.update(float("nan"), 0.7)


def test_validator_short_glitch_is_ignored():
    v = make_validator()
    v.update(0.0, 0.0)
    assert v.update(0.5, 0.2)  # 0.2초 만에 회복 → 계속 유효


def test_validator_recovers_only_after_delay():
    v = make_validator()
    v.update(0.0, 0.0)
    v.update(0.0, 0.6)
    assert not v.valid
    assert not v.update(0.5, 1.0)
    assert not v.update(0.5, 1.9)  # 좋은 상태가 0.9초 이어짐
    assert v.update(0.5, 2.1)
