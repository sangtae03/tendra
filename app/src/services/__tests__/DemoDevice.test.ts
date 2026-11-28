import { addDays } from '../../logic/stats';
import type { ConnectionInfo, DeviceEvent, DeviceState } from '../../logic/types';
import { MemoryRepository } from '../db/MemoryRepository';
import { DemoDevice } from '../device/DemoDevice';
import { MemoryKv } from '../storage';

const TODAY = '2026-11-24';

function setup(repo = new MemoryRepository(), kv = new MemoryKv()) {
  let t = 1000;
  const clock = () => t;
  const now = () => new Date(new Date(2026, 10, 24, 10, 0, 0).getTime() + (t - 1000) * 1000);
  const dev = new DemoDevice({ repo, kv, clock, now, autoTick: false, seed: 11 });
  const holder: { state: DeviceState | null; conn: ConnectionInfo | null; events: DeviceEvent[] } = {
    state: null,
    conn: null,
    events: [],
  };
  dev.onState((s) => {
    holder.state = s;
    holder.events.push(...s.events);
  });
  dev.onConnection((c) => {
    holder.conn = c;
  });
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / 0.05); i += 1) {
      t += 0.05;
      dev.tick(t);
    }
  };
  return { dev, repo, kv, run, holder, get t() { return t; } };
}

describe('DemoDevice 시작', () => {
  test('시작하면 연결됨 상태이고 데모 상태를 내보낸다', async () => {
    const h = setup();
    await h.dev.start();
    expect(h.holder.conn?.status).toBe('connected');
    h.run(0.5);
    const s = h.holder.state!;
    expect(s.mode).toBe('demo');
    expect(s.training.active).toBe(false);
    expect(s.motorState).toBe('standby');
    expect(s.calibration.calibrated).toBe(false);
    expect(Array.isArray(s.wave)).toBe(true);
    await h.dev.stop();
  });

  test('시나리오에 따라 휴식, 약한 수축, 강한 수축이 나온다', async () => {
    const h = setup();
    await h.dev.start();
    h.run(1.9);
    expect(h.holder.state!.level).toBe('rest');
    h.run(2.1); // 4.0초
    expect(h.holder.state!.level).toBe('weak');
    expect(h.holder.state!.activity).toBeGreaterThan(25);
    expect(h.holder.state!.activity).toBeLessThan(60);
    h.run(4.0); // 8.0초
    expect(h.holder.state!.level).toBe('strong');
    expect(h.holder.state!.activity).toBeGreaterThan(60);
    await h.dev.stop();
  });

  test('그래프용 순간값이 매번 담겨 온다', async () => {
    const h = setup();
    await h.dev.start();
    h.run(1);
    expect(h.holder.state!.wave.length).toBeGreaterThan(0);
    expect(h.holder.state!.wave.length).toBeLessThanOrEqual(40);
    await h.dev.stop();
  });
});

describe('훈련', () => {
  test('시작하고 끝내면 기록이 저장된다', async () => {
    const h = setup();
    await h.dev.start();
    h.run(0.5);
    expect(await h.dev.setAssistLevel(60)).toEqual({ ok: true, applied: 60 });
    const started = await h.dev.startTraining();
    expect(started.ok).toBe(true);
    h.run(8.5);
    expect(h.holder.state!.training.movementCount).toBe(2); // 약한 수축 1번, 강한 수축 1번
    expect(h.holder.state!.motorAngle).toBeGreaterThan(0);
    const stopped = await h.dev.stopTraining();
    expect(stopped.ok && stopped.saved).toBe(true);
    const rows = await h.repo.listSessions();
    expect(rows).toHaveLength(1);
    expect(rows[0].date).toBe(TODAY);
    expect(rows[0].movement_count).toBe(2);
    expect(rows[0].assist_level).toBe(60);
    expect(rows[0].duration).toBeGreaterThanOrEqual(8); // 8.5초(시계 오차로 8~9)
    expect(rows[0].duration).toBeLessThanOrEqual(9);
    expect(rows[0].max_emg).toBeGreaterThan(60);
    expect((await h.repo.getSamples(rows[0].id, 0)).length).toBeGreaterThan(20);
    h.run(0.1);
    expect(h.holder.state!.training.active).toBe(false);
    expect(h.holder.state!.today.movementCount).toBe(2);
    expect(h.holder.events.some((e) => e.code === 'session_saved')).toBe(true);
    await h.dev.stop();
  });

  test('훈련 중이 아니면 모터는 움직이지 않는다', async () => {
    const h = setup();
    await h.dev.start();
    h.run(8);
    expect(h.holder.state!.motorAngle).toBe(0);
    await h.dev.stop();
  });

  test('너무 짧은 훈련은 저장하지 않는다', async () => {
    const h = setup();
    await h.dev.start();
    await h.dev.startTraining();
    h.run(0.5);
    const res = await h.dev.stopTraining();
    expect(res.saved).toBe(false);
    expect(await h.repo.listSessions()).toEqual([]);
    expect(h.holder.events.some((e) => e.code === 'session_discarded')).toBe(true);
    await h.dev.stop();
  });

  test('이미 훈련 중이면 다시 시작해도 같은 훈련', async () => {
    const h = setup();
    await h.dev.start();
    const a = await h.dev.startTraining();
    const b = await h.dev.startTraining();
    expect(b.already).toBe(true);
    expect(b.sessionId).toBe(a.sessionId);
    await h.dev.stop();
  });

  test('모터 정지는 래치되고 훈련을 저장한다', async () => {
    const h = setup();
    await h.dev.start();
    h.run(0.5);
    await h.dev.startTraining();
    h.run(7.5);
    expect(h.holder.state!.motorState).toBe('assisting');
    const res = await h.dev.emergencyStop();
    expect(res.ok && res.saved).toBe(true);
    h.run(1);
    const s = h.holder.state!;
    expect(s.motorState).toBe('stopped');
    expect(s.stopReason).toBe('user');
    expect(s.motorAngle).toBe(0);
    expect(s.training.active).toBe(false);
    h.run(3);
    expect(h.holder.state!.motorAngle).toBe(0);
    await h.dev.startTraining(); // 다시 시작해야 풀린다
    h.run(0.2);
    expect(h.holder.state!.stopReason).toBeNull();
    await h.dev.stop();
  });

  test('앱을 닫을 때 진행 중인 훈련도 저장한다', async () => {
    const h = setup();
    await h.dev.start();
    await h.dev.startTraining();
    h.run(5);
    await h.dev.stop();
    expect((await h.repo.listSessions())[0].duration).toBe(5);
  });

  test('보조 강도 값이 숫자가 아니면 거부', async () => {
    const h = setup();
    await h.dev.start();
    expect((await h.dev.setAssistLevel(NaN)).ok).toBe(false);
    expect((await h.dev.setAssistLevel(250)).applied).toBe(100);
    expect((await h.dev.setAssistLevel(-4)).applied).toBe(0);
    await h.dev.stop();
  });
});

describe('센서 분리 시험(안전 정지)', () => {
  test('센서가 분리되면 모터가 멈추고 훈련 시작을 막는다', async () => {
    const h = setup();
    await h.dev.start();
    h.run(0.5);
    await h.dev.startTraining();
    h.run(7.5);
    expect(h.holder.state!.motorAngle).toBeGreaterThan(5);
    h.dev.setSensorFault(true);
    h.run(1.5);
    const s = h.holder.state!;
    expect(s.signal).toBe('invalid');
    expect(s.motorState).toBe('error');
    expect(s.stopReason).toBe('signal_invalid');
    expect(s.motorAngle).toBe(0);
    await h.dev.stopTraining();
    const res = await h.dev.startTraining();
    expect(res.ok).toBe(false);
    expect(res.error).toBe('signal_invalid');
    await h.dev.stop();
  });

  test('센서가 돌아오면 자동으로 정상', async () => {
    const h = setup();
    await h.dev.start();
    h.dev.setSensorFault(true);
    h.run(1);
    expect(h.holder.state!.signal).toBe('invalid');
    h.dev.setSensorFault(false);
    h.run(2);
    expect(h.holder.state!.signal).toBe('ok');
    expect(h.holder.events.map((e) => e.code)).toEqual(expect.arrayContaining(['signal_invalid', 'signal_ok']));
    await h.dev.stop();
  });
});

describe('보정', () => {
  test('휴식과 수축을 재면 보정됨이 되고 다음 실행에도 남는다', async () => {
    const kv = new MemoryKv();
    const h = setup(new MemoryRepository(), kv);
    await h.dev.start();
    expect((await h.dev.calibrate('rest')).ok).toBe(true);
    h.run(1.5);
    expect(h.holder.state!.calibration.phase).toBe('rest');
    expect(h.holder.state!.calibration.progress).toBeGreaterThan(0.3);
    h.run(2);
    expect(h.holder.state!.calibration.phase).toBeNull();
    expect(h.holder.state!.calibration.restMeasured).toBe(true);
    expect(h.holder.state!.calibration.calibrated).toBe(false);
    await h.dev.calibrate('contract');
    h.run(3.6);
    const cal = h.holder.state!.calibration;
    expect(cal.calibrated).toBe(true);
    expect(cal.restLevel).toBeGreaterThan(20);
    expect(cal.restLevel).toBeLessThan(45);
    expect(cal.contractLevel).toBeGreaterThan(250);
    expect(cal.contractLevel).toBeLessThan(340);
    expect(h.holder.events.map((e) => e.code)).toEqual(expect.arrayContaining(['calibration_saved', 'calibration_done']));
    await h.dev.stop();
    // 같은 저장소로 새로 시작
    const again = setup(new MemoryRepository(), kv);
    await again.dev.start();
    again.run(0.2);
    expect(again.holder.state!.calibration.calibrated).toBe(true);
    await again.dev.stop();
  });

  test('보정 중에는 훈련을 시작할 수 없고 훈련 중에는 보정할 수 없다', async () => {
    const h = setup();
    await h.dev.start();
    await h.dev.calibrate('rest');
    expect((await h.dev.startTraining()).error).toBe('calibrating');
    await h.dev.calibrate('cancel');
    h.run(0.1);
    expect(h.holder.state!.calibration.phase).toBeNull();
    await h.dev.startTraining();
    expect((await h.dev.calibrate('contract')).error).toBe('busy_training');
    await h.dev.stop();
  });

  test('보정 중 모터는 그대로', async () => {
    const h = setup();
    await h.dev.start();
    await h.dev.calibrate('contract');
    h.run(2);
    expect(h.holder.state!.motorAngle).toBe(0);
    await h.dev.stop();
  });

  test('알 수 없는 단계는 거부', async () => {
    const h = setup();
    await h.dev.start();
    expect((await h.dev.calibrate('옆으로' as never)).error).toBe('bad_phase');
    await h.dev.stop();
  });
});

describe('기록 조회와 초기화', () => {
  test('예시 기록을 채우면 주간 요약에 나타난다', async () => {
    const h = setup();
    await h.dev.start();
    const n = await h.dev.seedSampleData!();
    expect(n).toBeGreaterThan(3);
    const week = await h.dev.weekSummary(addDays(TODAY, -6));
    expect(week.days).toHaveLength(7);
    expect(week.totals.sessions).toBe(n);
    expect(week.totals.movement_count).toBeGreaterThan(20);
    expect(week.days.some((d) => d.sessions === 0)).toBe(true); // 하루쯤은 쉬는 날
    const detail = await h.dev.getSessionDetail((await h.dev.listSessions())[0].id);
    expect(detail.samples.length).toBeGreaterThan(10);
    await h.dev.stop();
  });

  test('초기화하면 모두 지워진다', async () => {
    const h = setup();
    await h.dev.start();
    const n = await h.dev.seedSampleData!();
    expect(await h.dev.clearData()).toBe(n);
    expect(await h.dev.listSessions()).toEqual([]);
    expect((await h.dev.weekSummary(addDays(TODAY, -6))).totals.movement_count).toBe(0);
    await h.dev.stop();
  });

  test('훈련 중에는 초기화할 수 없다', async () => {
    const h = setup();
    await h.dev.start();
    await h.dev.startTraining();
    await expect(h.dev.clearData()).rejects.toThrow('훈련 중');
    await h.dev.stop();
  });

  test('없는 훈련 상세는 오류', async () => {
    const h = setup();
    await h.dev.start();
    await expect(h.dev.getSessionDetail(999)).rejects.toThrow();
    await h.dev.stop();
  });

  test('예시 기록은 같은 날짜에 항상 같은 값', async () => {
    const a = setup();
    const b = setup();
    await a.dev.start();
    await b.dev.start();
    await a.dev.seedSampleData!();
    await b.dev.seedSampleData!();
    const pick = async (d: typeof a.dev) => (await d.listSessions()).map((s) => [s.date, s.duration, s.movement_count]);
    expect(await pick(a.dev)).toEqual(await pick(b.dev));
    await a.dev.stop();
    await b.dev.stop();
  });
});

describe('MemoryRepository 복구', () => {
  test('비정상 종료로 남은 훈련을 정리한다', async () => {
    const repo = new MemoryRepository();
    const keep = await repo.createSession(`${TODAY}T09:00:00`, 50);
    await repo.addSamples(
      keep,
      Array.from({ length: 20 }, (_, i) => ({ timestamp: 100 + i, emg_value: 5, activity: 40, motor_state: 'assisting' })),
    );
    const drop = await repo.createSession(`${TODAY}T11:00:00`, 50);
    expect(await repo.recoverUnfinished()).toBe(2);
    expect((await repo.getSession(keep))?.duration).toBe(19);
    expect(await repo.getSession(drop)).toBeNull();
  });
});
