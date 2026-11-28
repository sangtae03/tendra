"""EMG 보정: 휴식 수준과 수축 수준을 재서 활성도(%)의 기준으로 쓴다."""

from __future__ import annotations

import json
import statistics
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import List, Optional, Tuple

PHASES = ("rest", "contract")
_SETTLE_S = 0.5  # 시작 직후 이 시간은 버린다(힘을 주거나 빼는 중)


@dataclass
class Calibration:
    rest: float
    contract: float
    rest_measured: bool = False
    contract_measured: bool = False
    updated_at: Optional[str] = None

    @property
    def calibrated(self) -> bool:
        """휴식과 수축을 둘 다 직접 측정했을 때만 '보정됨'."""
        return self.rest_measured and self.contract_measured and self.contract > self.rest


class CalibrationStore:
    def __init__(self, path: Path, default_rest: float, default_contract: float):
        self.path = Path(path)
        self.default_rest = default_rest
        self.default_contract = default_contract

    def default(self) -> Calibration:
        return Calibration(self.default_rest, self.default_contract)

    def load(self) -> Calibration:
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
            return Calibration(
                rest=float(raw["rest"]),
                contract=float(raw["contract"]),
                rest_measured=bool(raw.get("rest_measured", False)),
                contract_measured=bool(raw.get("contract_measured", False)),
                updated_at=raw.get("updated_at"),
            )
        except (OSError, ValueError, KeyError, TypeError):
            return self.default()

    def save(self, cal: Calibration) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(
            json.dumps(
                {
                    "rest": cal.rest,
                    "contract": cal.contract,
                    "rest_measured": cal.rest_measured,
                    "contract_measured": cal.contract_measured,
                    "updated_at": cal.updated_at,
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )

    def clear(self) -> Calibration:
        try:
            self.path.unlink()
        except OSError:
            pass
        return self.default()


class CalibrationSession:
    """한 단계(rest 또는 contract)의 측정을 모은다."""

    def __init__(self, phase: str, started: float, duration_s: float):
        if phase not in PHASES:
            raise ValueError(f"알 수 없는 보정 단계: {phase}")
        self.phase = phase
        self.started = started
        self.duration_s = duration_s
        self.values: List[Tuple[float, float]] = []

    def add(self, t: float, envelope: float) -> None:
        self.values.append((t, envelope))

    def progress(self, now: float) -> float:
        return max(0.0, min(1.0, (now - self.started) / self.duration_s))

    def done(self, now: float) -> bool:
        return now - self.started >= self.duration_s

    def result(self) -> Optional[float]:
        """rest: 중앙값 / contract: 상위 90% 값. 쓸 만한 샘플이 없으면 None."""
        usable = [v for (t, v) in self.values if t - self.started >= _SETTLE_S]
        if len(usable) < 5:
            return None
        if self.phase == "rest":
            return float(statistics.median(usable))
        usable.sort()
        return float(usable[min(len(usable) - 1, int(len(usable) * 0.9))])


def apply_phase_result(
    current: Calibration, phase: str, value: float, min_span: float
) -> Tuple[Calibration, Optional[str]]:
    """측정값을 반영한다. (새 보정값, 실패 이유 또는 None)

    수축-휴식 차이가 min_span보다 작으면 실패이며, 이전 보정값을 그대로 둔다.
    """
    rest = value if phase == "rest" else current.rest
    contract = value if phase == "contract" else current.contract
    if contract - rest < min_span:
        if phase == "contract":
            return current, "수축 신호가 휴식 신호와 거의 같습니다. 힘을 더 주고 다시 측정하세요."
        return current, "휴식 신호가 수축 기준보다 높습니다. 힘을 빼고 다시 측정하거나, 수축을 먼저 측정하세요."
    updated = Calibration(
        rest=rest,
        contract=contract,
        rest_measured=current.rest_measured or phase == "rest",
        contract_measured=current.contract_measured or phase == "contract",
        updated_at=datetime.now().isoformat(timespec="seconds"),
    )
    return updated, None
