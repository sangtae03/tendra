import { AssistController, DEFAULT_ASSIST_CONFIG } from '../assist';
import { applyPhaseResult, CalibrationSession, DEFAULT_CALIBRATION, isCalibrated } from '../calibration';
import type { Level } from '../types';

function run(c: AssistController, level: Level, seconds: number, t0: number, valid = true, calibrating = false) {
  let t = t0;
  let out = c.step(t0, level, valid, calibrating);
  for (let i = 0; i < Math.round(seconds / 0.01); i += 1) {
    t += 0.01;
    out = c.step(t, level, valid, calibrating);
  }
  return { out, t };
}

const make = () => new AssistController({ ...DEFAULT_ASSIST_CONFIG, defaultAssistLevel: 50 });

describe('AssistController (서버 test_controller.py와 같은 기준)', () => {
  test('훈련 중이 아니면 움직이지 않는다', () => {
    const { out } = run(make(), 'strong', 1, 0);
    expect(out.motorState).toBe('standby');
    expect(out.angle).toBe(0);
  });

  test('강한 수축: 최대 각도 × 보조 강도', () => {
    const c = make();
    c.startTraining();
    const { out } = run(c, 'strong', 2, 0);
    expect(out.motorState).toBe('assisting');
    expect(out.angle).toBeCloseTo(15, 5);
  });

  test('약한 수축은 절반만', () => {
    const c = make();
    c.startTraining();
    expect(run(c, 'weak', 2, 0).out.angle).toBeCloseTo(7.5, 5);
  });

  test('각도 변화는 초당 90도 이하', () => {
    const c = make();
    c.setAssistLevel(100);
    c.startTraining();
    const { out } = run(c, 'strong', 0.1, 0);
    expect(out.angle).toBeLessThanOrEqual(9 + 1e-6);
    expect(out.angle).toBeLessThan(out.targetAngle);
  });

  test('휴식이 되면 0으로 돌아온다', () => {
    const c = make();
    c.startTraining();
    const { t } = run(c, 'strong', 1, 0);
    const { out } = run(c, 'rest', 1, t);
    expect(out.angle).toBe(0);
    expect(out.motorState).toBe('standby');
  });

  test('보조 강도 0이면 움직이지 않고 횟수도 안 센다', () => {
    const c = make();
    c.setAssistLevel(0);
    c.startTraining();
    const { out } = run(c, 'strong', 1, 0);
    expect(out.angle).toBe(0);
    expect(c.movementCount).toBe(0);
  });

  test('보조 강도는 0~상한 사이로 자른다', () => {
    const c = new AssistController({ ...DEFAULT_ASSIST_CONFIG, maxAssistLevel: 80 });
    expect(c.setAssistLevel(150)).toBe(80);
    expect(c.setAssistLevel(-5)).toBe(0);
    expect(c.setAssistLevel(33.6)).toBe(34);
  });

  test('휴식에서 수축으로 바뀔 때만 동작 횟수를 센다', () => {
    const c = make();
    c.startTraining();
    let t = 0;
    for (let i = 0; i < 3; i += 1) {
      t = run(c, 'rest', 1, t).t;
      t = run(c, 'weak', 1, t).t;
    }
    expect(c.movementCount).toBe(3);
  });

  test('약한 → 강한 수축은 새 동작이 아니다', () => {
    const c = make();
    c.startTraining();
    let t = run(c, 'rest', 1, 0).t;
    t = run(c, 'weak', 1, t).t;
    run(c, 'strong', 1, t);
    expect(c.movementCount).toBe(1);
  });

  test('0.1초 간격의 떨림은 한 번으로 센다', () => {
    const c = make();
    c.startTraining();
    let t = run(c, 'rest', 0.5, 0).t;
    for (let i = 0; i < 4; i += 1) {
      t = run(c, 'weak', 0.1, t).t;
      t = run(c, 'rest', 0.1, t).t;
    }
    expect(c.movementCount).toBe(1);
  });

  test('시작할 때 이미 힘을 주고 있어도 세지 않는다', () => {
    const c = make();
    c.startTraining();
    run(c, 'strong', 1, 0);
    expect(c.movementCount).toBe(0);
  });

  test('정지는 새로 훈련을 시작해야 풀린다', () => {
    const c = make();
    c.startTraining();
    let t = run(c, 'strong', 1, 0).t;
    c.emergencyStop('user');
    const stopped = run(c, 'strong', 1, t);
    t = stopped.t;
    expect(stopped.out.motorState).toBe('stopped');
    expect(stopped.out.stopReason).toBe('user');
    expect(stopped.out.angle).toBe(0);
    expect(c.trainingActive).toBe(false);
    c.startTraining();
    expect(run(c, 'strong', 1, t).out.motorState).toBe('assisting');
  });

  test('센서 신호가 없으면 오류이고 모터는 휴식 위치로', () => {
    const c = make();
    c.startTraining();
    let t = run(c, 'strong', 1, 0).t;
    expect(c.angle).toBeGreaterThan(0);
    const bad = run(c, 'strong', 1, t, false);
    t = bad.t;
    expect(bad.out.motorState).toBe('error');
    expect(bad.out.stopReason).toBe('signal_invalid');
    expect(bad.out.angle).toBe(0);
    expect(run(c, 'strong', 1, t).out.motorState).toBe('assisting'); // 래치 없이 자동 복귀
  });

  test('신호가 끊겼다 돌아와도 새 동작으로 세지 않는다', () => {
    const c = make();
    c.startTraining();
    let t = run(c, 'rest', 1, 0).t;
    t = run(c, 'weak', 1, t).t;
    t = run(c, 'weak', 0.5, t, false).t;
    run(c, 'weak', 1, t);
    expect(c.movementCount).toBe(1);
  });

  test('보정 중에는 모터가 움직이지 않는다', () => {
    const c = make();
    c.startTraining();
    const { out } = run(c, 'strong', 1, 0, true, true);
    expect(out.angle).toBe(0);
    expect(out.motorState).toBe('standby');
  });

  test('소프트웨어 각도 제한을 넘지 않는다', () => {
    const c = new AssistController({ ...DEFAULT_ASSIST_CONFIG, maxAssistAngleDeg: 20 });
    c.setAssistLevel(100);
    c.startTraining();
    expect(run(c, 'strong', 3, 0).out.angle).toBeLessThanOrEqual(20 + 1e-9);
  });
});

describe('보정', () => {
  const session = (phase: 'rest' | 'contract', values: number[]) => {
    const s = new CalibrationSession(phase, 0, 3);
    values.forEach((v, i) => s.add(0.6 + i * 0.1, v));
    return s;
  };

  test('휴식은 중앙값, 수축은 상위 90% 값', () => {
    expect(session('rest', [0.02, 0.03, 0.03, 0.04, 0.9, 0.03, 0.03]).result()).toBeCloseTo(0.03, 5);
    const contract = session('contract', Array.from({ length: 20 }, (_, i) => 0.2 + i * 0.01)).result();
    expect(contract).toBeGreaterThan(0.36);
  });

  test('측정 시작 직후 0.5초는 버리고, 표본이 적으면 null', () => {
    const s = new CalibrationSession('rest', 0, 3);
    for (let i = 0; i < 20; i += 1) s.add(i * 0.02, 0.9); // 모두 0.4초 안
    expect(s.result()).toBeNull();
  });

  test('휴식과 수축을 둘 다 재야 보정됨', () => {
    const a = applyPhaseResult(DEFAULT_CALIBRATION, 'rest', 0.04, 'now');
    expect(a.error).toBeNull();
    expect(isCalibrated(a.calibration)).toBe(false);
    const b = applyPhaseResult(a.calibration, 'contract', 0.28, 'now');
    expect(isCalibrated(b.calibration)).toBe(true);
    expect(b.calibration.rest).toBe(0.04);
  });

  test('수축이 휴식과 거의 같으면 실패하고 이전 값을 유지', () => {
    const a = applyPhaseResult(DEFAULT_CALIBRATION, 'rest', 0.04, 'now').calibration;
    const b = applyPhaseResult(a, 'contract', 0.05, 'now');
    expect(b.error).toContain('다시 측정');
    expect(b.calibration).toBe(a);
  });

  test('휴식이 수축 기준보다 높으면 실패', () => {
    const r = applyPhaseResult(DEFAULT_CALIBRATION, 'rest', 0.4, 'now');
    expect(r.error).not.toBeNull();
    expect(r.calibration.restMeasured).toBe(false);
  });

  test('진행률', () => {
    const s = new CalibrationSession('rest', 10, 3);
    expect(s.progress(11.5)).toBeCloseTo(0.5, 5);
    expect(s.done(12.9)).toBe(false);
    expect(s.done(13)).toBe(true);
  });
});
