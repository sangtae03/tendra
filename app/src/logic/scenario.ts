/** 데모 모드의 가상 EMG 신호. 서버의 SimulatedAdc(hardware/simulated.py)와 같은 시나리오다. */
import type { Level } from './types';

/** [지속 시간(초), 단계] 한 바퀴 약 19초 */
export const DEFAULT_SCENARIO: Array<[number, Level]> = [
  [2.0, 'rest'],
  [2.5, 'weak'],
  [1.5, 'rest'],
  [2.5, 'strong'],
  [2.0, 'rest'],
  [2.0, 'weak'],
  [1.0, 'rest'],
  [2.5, 'strong'],
  [3.0, 'rest'],
];

/** 기본 보정값(휴식 0.03 ~ 수축 0.30)에서 휴식 ≈ 0%, 약한 ≈ 40%, 강한 ≈ 93%가 되는 포락선 수준 */
export const LEVEL_ENVELOPE: Record<Level, number> = { rest: 0.03, weak: 0.14, strong: 0.28 };
const MEAN_ABS_OF_UNIT_GAUSS = 0.7979;

/** 같은 시드면 같은 수열을 내는 작은 난수 발생기 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(rng: () => number): number {
  const u = Math.max(rng(), 1e-12);
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export class DemoSignal {
  /** 보정 중에는 시나리오를 잠시 고정한다. */
  hint: 'rest' | 'contract' | null = null;
  /** true면 센서가 분리된 것처럼 값이 바닥에 붙는다. (안전 정지 시험용) */
  fault = false;
  private level = LEVEL_ENVELOPE.rest;
  private lastT: number | null = null;
  private readonly rng: () => number;
  private readonly cycle: number;

  constructor(
    private readonly t0: number,
    seed = 1,
    private readonly scenario: Array<[number, Level]> = DEFAULT_SCENARIO,
  ) {
    this.rng = mulberry32(seed);
    this.cycle = scenario.reduce((sum, [d]) => sum + d, 0);
  }

  stage(t: number): Level {
    if (this.hint === 'rest') return 'rest';
    if (this.hint === 'contract') return 'strong';
    let pos = (((t - this.t0) % this.cycle) + this.cycle) % this.cycle;
    for (const [dur, stage] of this.scenario) {
      if (pos < dur) return stage;
      pos -= dur;
    }
    return 'rest';
  }

  /** 시각 t의 ADC 값(0~1, 0.5 주위)을 만든다. */
  read(t: number): number {
    if (this.fault) return 0;
    const dt = this.lastT === null ? 0 : Math.max(0, t - this.lastT);
    this.lastT = t;
    const target = LEVEL_ENVELOPE[this.stage(t)];
    if (dt > 0) this.level += (1 - Math.exp(-dt / 0.15)) * (target - this.level);
    const sigma = this.level / MEAN_ABS_OF_UNIT_GAUSS;
    return Math.min(0.99, Math.max(0.01, 0.5 + sigma * gauss(this.rng)));
  }
}
