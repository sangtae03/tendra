import { DemoSignal, mulberry32 } from '../scenario';
import {
  computeActivity,
  computeWave,
  EmgProcessor,
  LevelClassifier,
  SignalValidator,
} from '../signal';

/** +와 -가 번갈아 나오는 신호(포락선이 정확히 진폭과 같다) */
function feed(proc: EmgProcessor, amp: number, seconds: number, start = 0, center = 0.5, dt = 0.01) {
  let t = start;
  let env = 0;
  for (let k = 1; k <= Math.round(seconds / dt); k += 1) {
    t += dt;
    env = proc.update(center + amp * (k % 2 ? 1 : -1), t)[1];
  }
  return { env, t };
}

describe('EmgProcessor', () => {
  test('원신호의 포락선이 진폭을 따라간다', () => {
    const { env } = feed(new EmgProcessor('raw'), 0.1, 3);
    expect(env).toBeCloseTo(0.1, 2);
  });

  test('직류 성분이 달라도 같은 결과', () => {
    const a = feed(new EmgProcessor('raw'), 0.05, 3, 0, 0.3).env;
    const b = feed(new EmgProcessor('raw'), 0.05, 3, 0, 0.7).env;
    expect(Math.abs(a - b) / a).toBeLessThan(0.05);
  });

  test('시간 상수 하나 뒤에는 약 63%까지 따라온다', () => {
    const proc = new EmgProcessor('raw', 1, 0.12);
    const { t } = feed(proc, 0.03, 2);
    const { env } = feed(proc, 0.28, 0.12, t);
    expect(env).toBeGreaterThan(0.03 + 0.25 * 0.5);
    expect(env).toBeLessThan(0.03 + 0.25 * 0.75);
  });

  test('envelope 형식은 값을 그대로 평활한다', () => {
    const { env } = feed(new EmgProcessor('envelope', 1, 0.05), 0, 1, 0, 0.2);
    expect(env).toBeCloseTo(0.2, 2);
  });
});

describe('활성도 계산', () => {
  test('0~100%로 맞추고 범위를 벗어나면 자른다', () => {
    expect(computeActivity(0.03, 0.03, 0.3)).toBe(0);
    expect(computeActivity(0.165, 0.03, 0.3)).toBeCloseTo(50, 5);
    expect(computeActivity(0.9, 0.03, 0.3)).toBe(100);
    expect(computeActivity(0, 0.03, 0.3)).toBe(0);
  });
  test('보정값이 말이 안 되면 0', () => {
    expect(computeActivity(0.5, 0.3, 0.3)).toBe(0);
    expect(computeWave(0.5, 0.3, 0.3)).toBe(0);
  });
  test('그래프용 순간값은 150%까지만', () => {
    expect(computeWave(10, 0.03, 0.3)).toBe(150);
    expect(computeWave(0, 0.03, 0.3)).toBe(0);
  });
});

describe('LevelClassifier (서버와 같은 히스테리시스)', () => {
  const make = () => new LevelClassifier({ weakOn: 25, weakOff: 15, strongOn: 60, strongOff: 50 });

  test('경계 근처에서 떨리지 않는다', () => {
    const c = make();
    expect([10, 24, 26, 20, 14].map((a) => c.update(a))).toEqual(['rest', 'rest', 'weak', 'weak', 'rest']);
  });
  test('강한 수축에서 내려올 때', () => {
    const c = make();
    expect([70, 55, 49, 5].map((a) => c.update(a))).toEqual(['strong', 'strong', 'weak', 'rest']);
  });
  test('강한 수축에서 바로 휴식으로', () => {
    const c = make();
    c.update(80);
    expect(c.update(0)).toBe('rest');
  });
});

describe('SignalValidator', () => {
  const make = () => new SignalValidator(0.005, 0.995, 0.5, 1.0);

  test('바닥에 붙은 값은 유예 시간 뒤에 무효', () => {
    const v = make();
    expect(v.update(0, 0)).toBe(true);
    expect(v.update(0, 0.4)).toBe(true);
    expect(v.update(0, 0.6)).toBe(false);
  });
  test('포화와 읽기 실패도 무효', () => {
    const a = make();
    a.update(1, 0);
    expect(a.update(1, 0.6)).toBe(false);
    const b = make();
    b.update(null, 0);
    expect(b.update(null, 0.7)).toBe(false);
    const c = make();
    c.update(NaN, 0);
    expect(c.update(NaN, 0.7)).toBe(false);
  });
  test('짧은 튐은 무시', () => {
    const v = make();
    v.update(0, 0);
    expect(v.update(0.5, 0.2)).toBe(true);
  });
  test('돌아올 때는 1초 이상 정상이어야 유효', () => {
    const v = make();
    v.update(0, 0);
    v.update(0, 0.6);
    expect(v.valid).toBe(false);
    expect(v.update(0.5, 1.0)).toBe(false);
    expect(v.update(0.5, 1.9)).toBe(false);
    expect(v.update(0.5, 2.1)).toBe(true);
  });
});

describe('DemoSignal (가상 센서)', () => {
  test('같은 시드는 같은 신호', () => {
    const a = new DemoSignal(0, 3);
    const b = new DemoSignal(0, 3);
    const xs = [0.1, 0.2, 0.3].map((t) => [a.read(t), b.read(t)]);
    xs.forEach(([x, y]) => expect(x).toBe(y));
  });

  test('시나리오 단계가 시간에 맞게 바뀐다', () => {
    const s = new DemoSignal(100);
    expect(s.stage(100.5)).toBe('rest');
    expect(s.stage(103)).toBe('weak');
    expect(s.stage(107)).toBe('strong');
    expect(s.stage(100.5 + 19)).toBe('rest'); // 한 바퀴 뒤 처음으로
  });

  test('보정 중 힌트는 시나리오를 덮어쓴다', () => {
    const s = new DemoSignal(0);
    s.hint = 'contract';
    expect(s.stage(0.5)).toBe('strong');
    s.hint = 'rest';
    expect(s.stage(7)).toBe('rest');
  });

  test('센서 분리 시험은 값이 바닥에 붙는다', () => {
    const s = new DemoSignal(0);
    s.fault = true;
    expect(s.read(1)).toBe(0);
  });

  test('난수는 0~1 범위', () => {
    const r = mulberry32(1);
    for (let i = 0; i < 1000; i += 1) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  test('기본 보정에서 휴식은 약 0%, 약한 수축은 약 40%, 강한 수축은 약 90%', () => {
    const signal = new DemoSignal(0, 11);
    const proc = new EmgProcessor('raw');
    const at = (t0: number, t1: number) => {
      let last = 0;
      for (let t = t0; t < t1; t += 0.0125) {
        const [, env] = proc.update(signal.read(t), t);
        last = computeActivity(env, 0.03, 0.3);
      }
      return last;
    };
    const rest = at(0, 1.9);
    const weak = at(1.9, 4.4);
    const strong = at(4.4, 8.4); // 휴식 구간을 지나 강한 수축(6~8.5초)
    expect(rest).toBeLessThan(15);
    expect(weak).toBeGreaterThan(25);
    expect(weak).toBeLessThan(60);
    expect(strong).toBeGreaterThan(60);
  });
});
