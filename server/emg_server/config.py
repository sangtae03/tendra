"""서버 설정.

모든 값은 환경 변수 ``EMG_<이름 대문자>`` 로 바꿀 수 있다. (예: ``EMG_PORT=9000``)
명령줄 옵션이 있으면 환경 변수보다 우선한다.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, fields
from pathlib import Path
from typing import Any, Optional


@dataclass
class Settings:
    # --- 실행 방식 -------------------------------------------------------
    # real: 실제 센서·서보 사용 / simulate: 하드웨어 없이 가상 신호 사용
    mode: str = "simulate"
    host: str = "0.0.0.0"
    port: int = 8000
    data_dir: str = "data"

    # --- 신호 읽기·전송 --------------------------------------------------
    sample_rate_hz: float = 200.0  # ADC 읽기 횟수/초
    stream_rate_hz: float = 20.0  # 앱으로 보내는 횟수/초
    record_interval_s: float = 0.2  # DB에 EMG 샘플을 저장하는 간격
    # raw: 근전도 원신호(0V 근처를 중심으로 흔들림) / envelope: 센서가 이미 포락선을 출력
    signal_type: str = "raw"
    adc_channel: int = 0  # MCP3008 채널

    # --- 신호 처리 -------------------------------------------------------
    dc_tau_s: float = 1.0  # 직류 성분 제거 시간 상수
    env_tau_s: float = 0.12  # 포락선(활성도) 평활 시간 상수

    # --- 보정 ------------------------------------------------------------
    default_rest: float = 0.03  # 보정 전 기본 휴식 수준(0~1)
    default_contract: float = 0.30  # 보정 전 기본 수축 수준(0~1)
    calibration_seconds: float = 3.0
    min_calibration_span: float = 0.03  # 수축-휴식 차이가 이보다 작으면 보정 실패

    # --- 3단계 판정(활성도 %, 히스테리시스) ------------------------------
    weak_on: float = 25.0
    weak_off: float = 15.0
    strong_on: float = 60.0
    strong_off: float = 50.0

    # --- 모터 ------------------------------------------------------------
    servo_pin: int = 18  # BCM 번호
    max_assist_angle_deg: float = 30.0  # 보조 동작의 최대 각도(소프트웨어 제한)
    servo_hard_limit_deg: float = 45.0  # 드라이버가 절대 넘지 않는 각도
    servo_home_deg: float = 0.0  # 서보의 휴식 위치(서보 기준 각도)
    servo_direction: int = 1  # 1 또는 -1: 회전 방향 뒤집기
    # 서보 모델에 따라 다르다. 흔한 소형 서보(SG90 등)는 0.5~2.4ms 안팎. 반드시 모형에서 각도를 확인할 것
    servo_min_pulse_ms: float = 0.5
    servo_max_pulse_ms: float = 2.4
    max_slew_deg_per_s: float = 90.0  # 초당 최대 각도 변화
    weak_fraction: float = 0.5  # 약한 수축일 때 최대 각도 대비 비율
    max_assist_level: int = 100  # 앱에서 설정할 수 있는 보조 강도 상한(%)
    default_assist_level: int = 50
    min_movement_gap_s: float = 0.8  # 동작 횟수를 연속으로 세지 않는 최소 간격

    # --- 안전 ------------------------------------------------------------
    rail_low: float = 0.005  # 이 값 이하가 계속되면 센서 분리로 판단
    rail_high: float = 0.995  # 이 값 이상이 계속되면 센서 포화로 판단
    signal_invalid_after_s: float = 0.5
    signal_recover_after_s: float = 1.0
    heartbeat_timeout_s: float = 5.0  # 훈련 중 앱 신호가 이 시간 없으면 정지
    min_session_s: int = 2  # 이보다 짧은 훈련은 저장하지 않음

    @property
    def db_filename(self) -> str:
        """실측과 데모 기록은 DB 파일을 분리한다."""
        return "emg_real.db" if self.mode == "real" else "emg_demo.db"

    @property
    def db_path(self) -> Path:
        return Path(self.data_dir) / self.db_filename

    @property
    def calibration_path(self) -> Path:
        name = "calibration_real.json" if self.mode == "real" else "calibration_demo.json"
        return Path(self.data_dir) / name

    def validate(self) -> "Settings":
        if self.mode not in ("real", "simulate"):
            raise ValueError("mode는 'real' 또는 'simulate'여야 합니다.")
        if self.signal_type not in ("raw", "envelope"):
            raise ValueError("signal_type은 'raw' 또는 'envelope'여야 합니다.")
        if not (0 <= self.weak_off < self.weak_on < self.strong_off < self.strong_on <= 100):
            raise ValueError(
                "임계값은 weak_off < weak_on < strong_off < strong_on 순서여야 합니다."
            )
        if self.max_assist_angle_deg <= 0 or self.max_assist_angle_deg > self.servo_hard_limit_deg:
            raise ValueError("max_assist_angle_deg는 0보다 크고 servo_hard_limit_deg 이하여야 합니다.")
        if self.servo_direction not in (1, -1):
            raise ValueError("servo_direction은 1 또는 -1이어야 합니다.")
        if not (0 < self.max_assist_level <= 100):
            raise ValueError("max_assist_level은 1~100 사이여야 합니다.")
        if self.sample_rate_hz <= 0 or self.stream_rate_hz <= 0:
            raise ValueError("sample_rate_hz와 stream_rate_hz는 0보다 커야 합니다.")
        return self

    @classmethod
    def from_env(cls, overrides: Optional[dict] = None) -> "Settings":
        values: dict = {}
        for f in fields(cls):
            raw = os.environ.get("EMG_" + f.name.upper())
            if raw is None:
                continue
            default = getattr(cls, f.name)
            values[f.name] = _cast(raw, type(default), f.name)
        for key, val in (overrides or {}).items():
            if val is not None:
                values[key] = val
        return cls(**values).validate()


def _cast(raw: str, kind: type, name: str) -> Any:
    try:
        if kind is int:
            return int(raw)
        if kind is float:
            return float(raw)
        return raw
    except ValueError as exc:
        raise ValueError(f"환경 변수 EMG_{name.upper()} 값이 올바르지 않습니다: {raw!r}") from exc
