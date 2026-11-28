/** EMG 보정. 서버(server/emg_server/calibration.py)와 같은 규칙이다. */
import type { CalibrationPhase } from './types';

export interface Calibration {
  rest: number; // 0~1 눈금의 포락선
  contract: number;
  restMeasured: boolean;
  contractMeasured: boolean;
  updatedAt: string | null;
}

export const DEFAULT_CALIBRATION: Calibration = {
  rest: 0.03,
  contract: 0.3,
  restMeasured: false,
  contractMeasured: false,
  updatedAt: null,
};

export const isCalibrated = (c: Calibration): boolean =>
  c.restMeasured && c.contractMeasured && c.contract > c.rest;

export const CALIBRATION_SECONDS = 3;
export const MIN_CALIBRATION_SPAN = 0.03;
const SETTLE_S = 0.5; // 측정 시작 직후는 버린다(힘을 주거나 빼는 중)

export class CalibrationSession {
  private values: Array<[number, number]> = [];

  constructor(
    readonly phase: CalibrationPhase,
    private readonly started: number,
    private readonly durationS: number = CALIBRATION_SECONDS,
  ) {}

  add(t: number, envelope: number): void {
    this.values.push([t, envelope]);
  }

  progress(now: number): number {
    return Math.max(0, Math.min(1, (now - this.started) / this.durationS));
  }

  done(now: number): boolean {
    return now - this.started >= this.durationS;
  }

  /** rest: 중앙값 / contract: 상위 90% 값. 쓸 만한 샘플이 없으면 null. */
  result(): number | null {
    const usable = this.values.filter(([t]) => t - this.started >= SETTLE_S).map(([, v]) => v);
    if (usable.length < 5) return null;
    usable.sort((a, b) => a - b);
    if (this.phase === 'rest') {
      const mid = Math.floor(usable.length / 2);
      return usable.length % 2 ? usable[mid] : (usable[mid - 1] + usable[mid]) / 2;
    }
    return usable[Math.min(usable.length - 1, Math.floor(usable.length * 0.9))];
  }
}

/** 측정값을 반영한다. 수축-휴식 차이가 너무 작으면 실패하고 이전 값을 그대로 둔다. */
export function applyPhaseResult(
  current: Calibration,
  phase: CalibrationPhase,
  value: number,
  nowISO: string,
  minSpan: number = MIN_CALIBRATION_SPAN,
): { calibration: Calibration; error: string | null } {
  const rest = phase === 'rest' ? value : current.rest;
  const contract = phase === 'contract' ? value : current.contract;
  if (contract - rest < minSpan) {
    return {
      calibration: current,
      error:
        phase === 'contract'
          ? '수축 신호가 휴식 신호와 거의 같습니다. 힘을 더 주고 다시 측정하세요.'
          : '휴식 신호가 수축 기준보다 높습니다. 힘을 빼고 다시 측정하거나, 수축을 먼저 측정하세요.',
    };
  }
  return {
    calibration: {
      rest,
      contract,
      restMeasured: current.restMeasured || phase === 'rest',
      contractMeasured: current.contractMeasured || phase === 'contract',
      updatedAt: nowISO,
    },
    error: null,
  };
}
