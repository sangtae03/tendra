/**
 * 앱 전체 상태 저장소.
 * - 설정(데모/장치, IP, 포트)에 맞는 DeviceClient를 만들어 연결한다.
 * - 장치 상태를 받아 그래프 기록, 알림(토스트), 기록 새로고침 신호를 만든다.
 * - 화면은 selector로 필요한 부분만 구독한다. (store/hooks.ts)
 */
import { errorText } from '../logic/messages';
import type {
  CalibrationPhase,
  CommandResult,
  ConnectionInfo,
  DeviceEvent,
  DeviceState,
  Level,
} from '../logic/types';
import type { Repository } from '../services/db/Repository';
import { DemoDevice } from '../services/device/DemoDevice';
import type { DeviceClient, Unsubscribe } from '../services/device/DeviceClient';
import { RemoteDevice } from '../services/device/RemoteDevice';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  validateHost,
  validatePort,
  type AppSettings,
} from '../services/settings';
import type { KeyValueStore } from '../services/storage';

export const GRAPH_WINDOW_S = 8;
const MAX_GRAPH_POINTS = 900;
const MAX_TOASTS = 3;

export interface GraphPoint {
  t: number; // 초(Date.now()/1000)
  v: number; // 0~150 (%)
  level: Level;
}

export interface Toast {
  id: number;
  level: DeviceEvent['level'];
  message: string;
}

export interface StoreState {
  ready: boolean;
  settings: AppSettings;
  kind: 'demo' | 'remote' | null;
  connection: ConnectionInfo;
  device: DeviceState | null;
  graph: GraphPoint[];
  toasts: Toast[];
  /** 훈련이 저장되거나 기록이 바뀔 때마다 1씩 늘어난다. 기록 화면이 다시 불러오는 신호 */
  historyVersion: number;
  busy: Record<string, boolean>;
  sensorFault: boolean;
}

export interface StoreDeps {
  kv: KeyValueStore;
  /** 데모 기록용 저장소를 만든다 */
  createRepo: () => Repository;
  now?: () => number; // 초
}

const INITIAL_CONNECTION: ConnectionInfo = { status: 'disconnected', latencyMs: null, error: null };

export class DeviceStore {
  private state: StoreState = {
    ready: false,
    settings: { ...DEFAULT_SETTINGS },
    kind: null,
    connection: INITIAL_CONNECTION,
    device: null,
    graph: [],
    toasts: [],
    historyVersion: 0,
    busy: {},
    sensorFault: false,
  };
  private listeners = new Set<() => void>();
  private client: DeviceClient | null = null;
  private unsubs: Unsubscribe[] = [];
  private lastWaveT: number | null = null;
  private toastId = 0;
  private generation = 0; // 연결을 바꿀 때마다 올려서 늦게 도착한 옛 연결의 결과를 버린다
  private readonly now: () => number;

  constructor(private readonly deps: StoreDeps) {
    this.now = deps.now ?? (() => Date.now() / 1000);
  }

  // ----------------------------------------------------------- 구독
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = (): StoreState => this.state;

  private set(patch: Partial<StoreState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  // ----------------------------------------------------------- 시작·설정
  async init(): Promise<void> {
    const settings = await loadSettings(this.deps.kv);
    this.set({ settings, ready: true });
    await this.activate();
  }

  /** 설정을 검사하고 저장한 뒤, 바뀐 설정으로 다시 연결한다. 잘못된 값이면 이유를 돌려준다. */
  async applySettings(patch: Partial<AppSettings>): Promise<{ ok: boolean; message?: string }> {
    const next: AppSettings = { ...this.state.settings, ...patch };
    if (next.mode === 'device') {
      if (!validateHost(next.host)) return { ok: false, message: errorText.badHost };
      if (validatePort(next.port) === null) return { ok: false, message: '포트는 1~65535 사이 숫자여야 합니다.' };
    }
    next.host = next.host.trim();
    await saveSettings(this.deps.kv, next);
    this.set({ settings: next });
    await this.activate();
    return { ok: true };
  }

  /** 같은 설정으로 연결을 처음부터 다시 한다. (재연결 버튼) */
  async reconnect(): Promise<void> {
    await this.activate();
  }

  async disconnect(): Promise<void> {
    await this.teardown();
    this.set({ connection: { status: 'disconnected', latencyMs: null, error: null }, device: null, kind: null });
  }

  private async teardown(): Promise<void> {
    this.generation += 1;
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    const old = this.client;
    this.client = null;
    this.lastWaveT = null;
    if (old) await old.stop().catch(() => undefined);
  }

  private async activate(): Promise<void> {
    await this.teardown();
    const gen = this.generation;
    const { mode, host, port } = this.state.settings;
    this.set({ device: null, graph: [], connection: INITIAL_CONNECTION, sensorFault: false, busy: {} });

    let client: DeviceClient | null = null;
    if (mode === 'demo') {
      client = new DemoDevice({ repo: this.deps.createRepo(), kv: this.deps.kv });
    } else if (validateHost(host) && validatePort(port) !== null) {
      client = new RemoteDevice({ host: host.trim(), port });
    } else {
      this.set({
        kind: 'remote',
        connection: { status: 'disconnected', latencyMs: null, error: '설정에서 장치 IP 주소를 입력하세요.' },
      });
      return;
    }

    this.client = client;
    this.set({ kind: client.kind, connection: client.getConnection() });
    this.unsubs.push(
      client.onState((s) => {
        if (gen === this.generation) this.handleState(s);
      }),
      client.onConnection((c) => {
        if (gen === this.generation) this.set({ connection: c });
      }),
    );
    try {
      await client.start();
    } catch (e) {
      if (gen === this.generation) {
        this.set({
          connection: {
            status: 'disconnected',
            latencyMs: null,
            error: e instanceof Error ? e.message : '장치를 시작하지 못했습니다.',
          },
        });
      }
    }
  }

  async shutdown(): Promise<void> {
    await this.teardown();
  }

  // ----------------------------------------------------------- 상태 처리
  private handleState(s: DeviceState): void {
    const graph = this.appendWave(s);
    let historyVersion = this.state.historyVersion;
    for (const ev of s.events) {
      this.pushToast(ev.level, ev.message);
      if (ev.code === 'session_saved' || ev.code === 'session_discarded') historyVersion += 1;
    }
    this.set({ device: s, graph, historyVersion });
  }

  private appendWave(s: DeviceState): GraphPoint[] {
    const now = this.now();
    const k = s.wave.length;
    let graph = this.state.graph;
    if (k > 0) {
      const prev = this.lastWaveT ?? now - 0.05;
      const span = Math.max(0.005, now - prev);
      const added: GraphPoint[] = s.wave.map((v, i) => ({
        t: prev + ((i + 1) * span) / k,
        v,
        level: s.level,
      }));
      graph = graph.concat(added);
      this.lastWaveT = now;
    }
    const cutoff = now - GRAPH_WINDOW_S - 1;
    let start = 0;
    while (start < graph.length && graph[start].t < cutoff) start += 1;
    if (start > 0) graph = graph.slice(start);
    if (graph.length > MAX_GRAPH_POINTS) graph = graph.slice(graph.length - MAX_GRAPH_POINTS);
    return graph;
  }

  // ----------------------------------------------------------- 알림
  pushToast(level: DeviceEvent['level'], message: string): void {
    const id = ++this.toastId;
    const toasts = [...this.state.toasts, { id, level, message }].slice(-MAX_TOASTS);
    this.set({ toasts });
    setTimeout(() => this.dismissToast(id), level === 'error' ? 6000 : 4000);
  }

  dismissToast(id: number): void {
    if (this.state.toasts.some((t) => t.id === id)) {
      this.set({ toasts: this.state.toasts.filter((t) => t.id !== id) });
    }
  }

  // ----------------------------------------------------------- 명령
  private async withBusy<T>(key: string, fn: () => Promise<T>): Promise<T> {
    this.set({ busy: { ...this.state.busy, [key]: true } });
    try {
      return await fn();
    } finally {
      const busy = { ...this.state.busy };
      delete busy[key];
      this.set({ busy });
    }
  }

  private async command(key: string, run: (c: DeviceClient) => Promise<CommandResult>): Promise<CommandResult> {
    const client = this.client;
    if (!client) {
      const res: CommandResult = { ok: false, error: 'not_connected', message: errorText.notConnected };
      this.pushToast('error', errorText.notConnected);
      return res;
    }
    const result = await this.withBusy(key, () => run(client));
    if (!result.ok && result.message) this.pushToast('error', result.message);
    return result;
  }

  setAssistLevel(value: number): Promise<CommandResult> {
    return this.command('assist', (c) => c.setAssistLevel(value));
  }
  startTraining(): Promise<CommandResult> {
    return this.command('training', (c) => c.startTraining());
  }
  stopTraining(): Promise<CommandResult> {
    return this.command('training', (c) => c.stopTraining());
  }
  emergencyStop(): Promise<CommandResult> {
    return this.command('stop', (c) => c.emergencyStop());
  }
  calibrate(phase: CalibrationPhase | 'cancel'): Promise<CommandResult> {
    return this.command('calibrate', (c) => c.calibrate(phase));
  }

  // ----------------------------------------------------------- 기록
  get history(): Pick<DeviceClient, 'listSessions' | 'getSessionDetail' | 'weekSummary'> | null {
    return this.client;
  }

  async clearData(): Promise<{ ok: boolean; deleted?: number; message?: string }> {
    if (!this.client) return { ok: false, message: errorText.notConnected };
    try {
      const deleted = await this.client.clearData();
      this.set({ historyVersion: this.state.historyVersion + 1 });
      return { ok: true, deleted };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : '기록을 지우지 못했습니다.' };
    }
  }

  // ----------------------------------------------------------- 데모 전용
  get canSeed(): boolean {
    return typeof this.client?.seedSampleData === 'function';
  }

  async seedSampleData(): Promise<number> {
    const n = (await this.client?.seedSampleData?.()) ?? 0;
    this.set({ historyVersion: this.state.historyVersion + 1 });
    return n;
  }

  setSensorFault(on: boolean): void {
    this.client?.setSensorFault?.(on);
    this.set({ sensorFault: on });
  }
}
