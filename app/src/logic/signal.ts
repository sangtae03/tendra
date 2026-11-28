/**
 * EMG 신호 처리. 서버(server/emg_server/processing.py)와 같은 규칙이다.
 * 직류 제거 → 정류 → 포락선 → 활성도(%) → 3단계 판정, 센서 유효성 검사.
 */
import type { Level } from './types';

export class EmgProcessor {
  private mean: number | null = null;
  private env = 0;
  private lastT: number | null = null;

  constructor(
    private readonly signalType: 'raw' | 'envelope' = 'raw',
    private readonly dcTauS = 1.0,
    private readonly envTauS = 0.12,
  ) {}

  reset(): void {
    this.mean = null;
    this.env = 0;
    this.lastT = null;
  }

  get envelope(): number {
    return this.env;
  }

  /** ADC 값(0~1)을 넣으면 [순간 정류값, 포락선]을 돌려준다. */
  update(x: number, t: number): [number, number] {
    if (this.lastT === null || this.mean === null) {
      this.lastT = t;
      this.mean = x;
      this.env = this.signalType === 'raw' ? 0 : x;
      return [this.signalType === 'raw' ? 0 : x, this.env];
    }
    const dt = Math.max(t - this.lastT, 1e-6);
    this.lastT = t;
    let inst: number;
    if (this.signalType === 'raw') {
      this.mean += (1 - Math.exp(-dt / this.dcTauS)) * (x - this.mean);
      inst = Math.abs(x - this.mean);
    } else {
      inst = x;
    }
    this.env += (1 - Math.exp(-dt / this.envTauS)) * (inst - this.env);
    return [inst, this.env];
  }
}

export function computeActivity(envelope: number, rest: number, contract: number): number {
  const span = contract - rest;
  if (span <= 1e-9) return 0;
  return Math.max(0, Math.min(100, ((envelope - rest) / span) * 100));
}

export function computeWave(instant: number, rest: number, contract: number): number {
  const span = contract - rest;
  if (span <= 1e-9) return 0;
  return Math.max(0, Math.min(150, ((instant - rest) / span) * 100));
}

export interface Thresholds {
  weakOn: number;
  weakOff: number;
  strongOn: number;
  strongOff: number;
}

/** 경계 근처에서 떨리지 않게 히스테리시스를 둔 3단계 판정. */
export class LevelClassifier {
  level: Level = 'rest';

  constructor(private readonly th: Thresholds) {}

  reset(): void {
    this.level = 'rest';
  }

  update(activity: number): Level {
    const { weakOn, weakOff, strongOn, strongOff } = this.th;
    if (this.level === 'rest') {
      if (activity >= strongOn) this.level = 'strong';
      else if (activity >= weakOn) this.level = 'weak';
    } else if (this.level === 'weak') {
      if (activity >= strongOn) this.level = 'strong';
      else if (activity < weakOff) this.level = 'rest';
    } else if (activity < weakOff) {
      this.level = 'rest';
    } else if (activity < strongOff) {
      this.level = 'weak';
    }
    return this.level;
  }
}

/** 센서 분리·포화·읽기 실패를 찾는다. 나쁜 상태가 오래 가야 무효, 좋은 상태가 오래 가야 유효로 돌아온다. */
export class SignalValidator {
  valid = true;
  private badSince: number | null = null;
  private goodSince: number | null = null;

  constructor(
    private readonly low: number,
    private readonly high: number,
    private readonly invalidAfterS: number,
    private readonly recoverAfterS: number,
  ) {}

  reset(): void {
    this.valid = true;
    this.badSince = null;
    this.goodSince = null;
  }

  update(x: number | null, t: number): boolean {
    const bad = x === null || Number.isNaN(x) || x <= this.low || x >= this.high;
    if (bad) {
      this.goodSince = null;
      if (this.badSince === null) this.badSince = t;
      if (this.valid && t - this.badSince >= this.invalidAfterS) this.valid = false;
    } else {
      this.badSince = null;
      if (this.goodSince === null) this.goodSince = t;
      if (!this.valid && t - this.goodSince >= this.recoverAfterS) this.valid = true;
    }
    return this.valid;
  }
}
