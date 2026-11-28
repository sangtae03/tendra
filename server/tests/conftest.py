"""시험용 도구: 가짜 시계, 값을 마음대로 정하는 가짜 ADC, 서비스 만들기."""

from __future__ import annotations

from datetime import datetime, timedelta

import pytest

from emg_server.config import Settings
from emg_server.db import Database
from emg_server.hardware.simulated import SimulatedServo
from emg_server.service import EmgService


class FakeClock:
    def __init__(self) -> None:
        self.t = 1000.0

    def __call__(self) -> float:
        return self.t

    def wall(self) -> float:
        return 1_700_000_000.0 + (self.t - 1000.0)

    def dt(self) -> datetime:
        return datetime(2026, 11, 24, 10, 0, 0) + timedelta(seconds=self.t - 1000.0)


class ScriptedAdc:
    """level(rest/weak/strong)에 맞는 진폭으로 0.5 주위를 오가는 신호를 만든다.

    + 와 - 가 번갈아 나오므로 포락선(평균 절댓값)이 정확히 진폭과 같다.
    raw에 값을 넣으면 그 값만 계속 돌려준다. (센서 분리 흉내: 0.0)
    """

    AMP = {"rest": 0.03, "weak": 0.14, "strong": 0.28}

    def __init__(self) -> None:
        self.level = "rest"
        self.raw = None
        self.hint = None
        self.fail = False
        self.closed = False
        self._k = 0

    def set_phase_hint(self, phase):
        self.hint = phase

    def read(self) -> float:
        if self.fail:
            raise OSError("센서 읽기 실패")
        if self.raw is not None:
            return self.raw
        level = {"rest": "rest", "contract": "strong"}.get(self.hint, self.level)
        self._k += 1
        return 0.5 + self.AMP[level] * (1 if self._k % 2 else -1)

    def close(self) -> None:
        self.closed = True


class FailingServo(SimulatedServo):
    def __init__(self) -> None:
        super().__init__()
        self.fail = False

    def set_angle(self, assist_angle_deg: float) -> None:
        if self.fail and assist_angle_deg > 0:
            raise OSError("서보 오류")
        super().set_angle(assist_angle_deg)


class Rig:
    """서비스와 가짜 부품을 묶어 둔 시험용 장치."""

    def __init__(self, svc: EmgService, adc: ScriptedAdc, servo, clock: FakeClock):
        self.svc, self.adc, self.servo, self.clock = svc, adc, servo, clock

    def run(self, seconds: float, step: float = 0.01, keepalive: bool = True) -> None:
        for _ in range(int(round(seconds / step))):
            self.clock.t += step
            if keepalive:
                self.svc.touch_client()
            self.svc.tick(self.clock.t)

    def cmd(self, cmd: str, **kw):
        return self.svc.handle_command({"cmd": cmd, **kw})

    @property
    def state(self):
        return self.svc.build_state()


@pytest.fixture
def make_rig(tmp_path):
    def _make(servo=None, db=None, connect=True, **overrides) -> Rig:
        settings = Settings(mode="simulate", data_dir=str(tmp_path), **overrides).validate()
        clock = FakeClock()
        adc = ScriptedAdc()
        servo = servo or SimulatedServo()
        svc = EmgService(
            settings, adc, servo, db or Database(":memory:"),
            clock=clock, wall=clock.wall, now_dt=clock.dt,
        )
        if connect:
            svc.client_connected()
        return Rig(svc, adc, servo, clock)

    return _make
