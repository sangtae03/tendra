import type { ConnectionInfo, DeviceState } from '../../logic/types';
import { DeviceError } from '../device/DeviceClient';
import { RemoteDevice } from '../device/RemoteDevice';

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  readyState = 0;
  sent: Array<Record<string, any>> = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.closed = true;
    this.readyState = 3;
  }
  // 시험용 조작
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  receive(obj: object) {
    this.onmessage?.({ data: JSON.stringify(obj) });
  }
  drop() {
    this.readyState = 3;
    this.onclose?.();
  }
}

const baseState = (over: Partial<DeviceState> = {}): DeviceState => ({
  t: 1,
  mode: 'simulate',
  emgValue: 10,
  activity: 20,
  level: 'rest',
  wave: [1, 2],
  motorState: 'standby',
  stopReason: null,
  motorAngle: 0,
  assistLevel: 50,
  signal: 'ok',
  training: { active: false, sessionId: null, elapsedS: 0, movementCount: 0 },
  today: { movementCount: 0 },
  calibration: { calibrated: false, restMeasured: false, contractMeasured: false, phase: null, progress: 0, restLevel: 30, contractLevel: 300 },
  events: [],
  ...over,
});

const realWs = (globalThis as any).WebSocket;
const realFetch = (globalThis as any).fetch;

beforeEach(() => {
  jest.useFakeTimers();
  FakeWebSocket.instances = [];
  (globalThis as any).WebSocket = FakeWebSocket;
});

afterEach(() => {
  jest.useRealTimers();
  (globalThis as any).WebSocket = realWs;
  (globalThis as any).fetch = realFetch;
});

async function connected() {
  const dev = new RemoteDevice({ host: '192.168.0.10', port: 8000 });
  const conns: ConnectionInfo[] = [];
  const states: DeviceState[] = [];
  dev.onConnection((c) => conns.push(c));
  dev.onState((s) => states.push(s));
  await dev.start();
  const ws = FakeWebSocket.instances[0];
  ws.open();
  return { dev, ws, conns, states };
}

describe('연결', () => {
  test('주소를 만들고 연결 중 → 연결됨', async () => {
    const { dev, ws, conns } = await connected();
    expect(ws.url).toBe('ws://192.168.0.10:8000/ws');
    expect(conns.map((c) => c.status)).toEqual(['connecting', 'connected']);
    expect(dev.getConnection().status).toBe('connected');
    await dev.stop();
  });

  test('hello와 state 메시지를 상태로 전달한다', async () => {
    const { dev, ws, states } = await connected();
    ws.receive({ type: 'hello', version: '0.1.0', mode: 'simulate', state: baseState({ activity: 11 }) });
    ws.receive({ type: 'state', ...baseState({ activity: 22 }) });
    expect(states.map((s) => s.activity)).toEqual([11, 22]);
    await dev.stop();
  });

  test('1초마다 ping을 보내고 pong으로 지연 시간을 잰다', async () => {
    const { dev, ws } = await connected();
    jest.advanceTimersByTime(1000);
    expect(ws.sent[0].type).toBe('ping');
    jest.advanceTimersByTime(40);
    ws.receive({ type: 'pong', t: ws.sent[0].t });
    expect(dev.getConnection().latencyMs).toBe(40);
    await dev.stop();
  });

  test('3.5초 넘게 응답이 없으면 끊김으로 보고 다시 연결한다', async () => {
    const { dev, conns } = await connected();
    jest.advanceTimersByTime(4600);
    expect(conns[conns.length - 1].status).toBe('lost');
    expect(conns[conns.length - 1].error).toContain('응답');
    jest.advanceTimersByTime(1100); // 첫 재시도는 1초 뒤
    expect(FakeWebSocket.instances).toHaveLength(2);
    FakeWebSocket.instances[1].open();
    expect(dev.getConnection().status).toBe('connected');
    await dev.stop();
  });

  test('소켓이 닫히면 점점 길게 기다리며 재시도', async () => {
    const { dev, ws } = await connected();
    ws.drop();
    expect(dev.getConnection().status).toBe('lost');
    jest.advanceTimersByTime(1000);
    expect(FakeWebSocket.instances).toHaveLength(2);
    FakeWebSocket.instances[1].drop(); // 연결도 못 하고 닫힘
    jest.advanceTimersByTime(1900);
    expect(FakeWebSocket.instances).toHaveLength(2);
    jest.advanceTimersByTime(200); // 두 번째 대기는 2초
    expect(FakeWebSocket.instances).toHaveLength(3);
    await dev.stop();
  });

  test('한 번 연결됐다 끊기면 재시도 도중에도 계속 "연결 끊김"', async () => {
    const { dev, ws, conns } = await connected();
    ws.drop();
    jest.advanceTimersByTime(1000); // 재시도 시작
    FakeWebSocket.instances[1].drop(); // 또 실패
    jest.advanceTimersByTime(2000);
    FakeWebSocket.instances[2].drop();
    const statuses = conns.map((c) => c.status);
    expect(statuses.slice(2)).toEqual(['lost', 'lost', 'lost', 'lost', 'lost']);
    expect(statuses).not.toContain('disconnected');
    await dev.stop();
  });

  test('처음부터 연결이 안 되면 "연결 안 됨"', async () => {
    const dev = new RemoteDevice({ host: '192.168.0.99', port: 8000 });
    await dev.start();
    FakeWebSocket.instances[0].drop();
    expect(dev.getConnection().status).toBe('disconnected');
    await dev.stop();
  });

  test('연결이 5초 안에 안 열리면 포기하고 재시도', async () => {
    const dev = new RemoteDevice({ host: '192.168.0.99', port: 8000 });
    await dev.start();
    jest.advanceTimersByTime(5100);
    expect(dev.getConnection().error).toContain('같은 Wi-Fi');
    jest.advanceTimersByTime(1100);
    expect(FakeWebSocket.instances).toHaveLength(2);
    await dev.stop();
  });

  test('stop 하면 닫고 다시 연결하지 않는다', async () => {
    const { dev, ws } = await connected();
    await dev.stop();
    expect(ws.closed).toBe(true);
    expect(dev.getConnection().status).toBe('disconnected');
    jest.advanceTimersByTime(20000);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });
});

describe('명령', () => {
  test('보내고 ack를 받으면 결과를 돌려주고 상태도 갱신한다', async () => {
    const { dev, ws, states } = await connected();
    const promise = dev.setAssistLevel(70);
    const sent = ws.sent[0];
    expect(sent).toMatchObject({ type: 'command', cmd: 'set_assist', value: 70 });
    ws.receive({ type: 'ack', id: sent.id, cmd: 'set_assist', ok: true, applied: 70, state: baseState({ assistLevel: 70, wave: [9] }) });
    expect(await promise).toEqual({ ok: true, applied: 70 });
    expect(states[states.length - 1].assistLevel).toBe(70);
    expect(states[states.length - 1].wave).toEqual([]); // 그래프에 겹쳐 그려지지 않도록 비움
    await dev.stop();
  });

  test('오류 ack는 그대로 전달', async () => {
    const { dev, ws } = await connected();
    const p = dev.startTraining();
    ws.receive({ type: 'ack', id: ws.sent[0].id, ok: false, error: 'signal_invalid', message: '센서 신호를 확인한 뒤 다시 시도하세요.' });
    expect(await p).toEqual({ ok: false, error: 'signal_invalid', message: '센서 신호를 확인한 뒤 다시 시도하세요.' });
    await dev.stop();
  });

  test('4초 안에 ack가 없으면 시간 초과', async () => {
    const { dev } = await connected();
    const p = dev.emergencyStop();
    jest.advanceTimersByTime(3900);
    // 같은 시간 동안 서버 신호(pong)는 계속 오는 상황
    await Promise.resolve();
    jest.advanceTimersByTime(200);
    const res = await p;
    expect(res.ok).toBe(false);
    expect(['timeout', 'not_connected']).toContain(res.error);
    await dev.stop();
  });

  test('연결 전에는 바로 거절', async () => {
    const dev = new RemoteDevice({ host: '192.168.0.10', port: 8000 });
    expect(await dev.startTraining()).toEqual({ ok: false, error: 'not_connected', message: '장치에 연결되어 있지 않습니다.' });
  });

  test('연결이 끊기면 기다리던 명령도 바로 실패로 끝난다', async () => {
    const { dev, ws } = await connected();
    const p = dev.stopTraining();
    ws.drop();
    expect((await p).error).toBe('not_connected');
    await dev.stop();
  });

  test('보정과 정지 명령의 모양', async () => {
    const { dev, ws } = await connected();
    void dev.calibrate('rest');
    void dev.calibrate('cancel');
    void dev.emergencyStop();
    expect(ws.sent.map((m) => [m.cmd, m.phase])).toEqual([
      ['calibrate', 'rest'],
      ['calibrate', 'cancel'],
      ['emergency_stop', undefined],
    ]);
    await dev.stop();
  });
});

describe('기록 조회(REST)', () => {
  const okJson = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });

  test('주소와 쿼리를 만든다', async () => {
    const calls: string[] = [];
    (globalThis as any).fetch = jest.fn((url: string) => {
      calls.push(url);
      return okJson({ sessions: [], days: [], deleted_sessions: 3 });
    });
    const dev = new RemoteDevice({ host: '192.168.0.10', port: 8000 });
    await dev.listSessions('2026-11-18', '2026-11-24');
    await dev.weekSummary('2026-11-18');
    await dev.getSessionDetail(5);
    expect(await dev.clearData()).toBe(3);
    expect(calls).toEqual([
      'http://192.168.0.10:8000/api/sessions?limit=300&from=2026-11-18&to=2026-11-24',
      'http://192.168.0.10:8000/api/summary/week?start=2026-11-18',
      'http://192.168.0.10:8000/api/sessions/5?max_points=300',
      'http://192.168.0.10:8000/api/data?confirm=true',
    ]);
    expect((globalThis as any).fetch.mock.calls[3][1].method).toBe('DELETE');
  });

  test('서버가 알려 준 오류 문구를 그대로 쓴다', async () => {
    (globalThis as any).fetch = jest.fn(() =>
      Promise.resolve({ ok: false, status: 409, json: () => Promise.resolve({ detail: '훈련 중에는 기록을 지울 수 없습니다.' }) }),
    );
    const dev = new RemoteDevice({ host: '192.168.0.10', port: 8000 });
    await expect(dev.clearData()).rejects.toMatchObject({ message: '훈련 중에는 기록을 지울 수 없습니다.', code: 'http_409' });
  });

  test('연결 자체가 안 되면 안내 문구', async () => {
    (globalThis as any).fetch = jest.fn(() => Promise.reject(new TypeError('Network request failed')));
    const dev = new RemoteDevice({ host: '192.168.0.10', port: 8000 });
    const err = await dev.weekSummary('2026-11-18').catch((e) => e);
    expect(err).toBeInstanceOf(DeviceError);
    expect(err.message).toContain('같은 Wi-Fi');
    expect(err.code).toBe('network');
  });
});
