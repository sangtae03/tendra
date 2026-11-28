/**
 * 실제 장치(Raspberry Pi 서버)와 통신한다.
 * - 실시간 상태·명령: WebSocket  ws://<IP>:<포트>/ws
 * - 기록 조회·삭제: REST        http://<IP>:<포트>/api/...
 * 앱은 1초마다 ping을 보낸다. 서버는 훈련 중 5초 넘게 앱 신호가 없으면 모터를 정지하고,
 * 앱은 3.5초 넘게 서버 응답이 없으면 '연결 끊김'으로 보고 다시 연결을 시도한다.
 */
import { errorText } from '../../logic/messages';
import type {
  CalibrationPhase,
  CommandResult,
  ConnectionInfo,
  DeviceState,
  SessionDetail,
  SessionRow,
  WeekSummary,
} from '../../logic/types';
import { DeviceError, type DeviceClient, type Unsubscribe } from './DeviceClient';

const PING_MS = 1000;
const LIVENESS_MS = 3500;
const CONNECT_TIMEOUT_MS = 5000;
const COMMAND_TIMEOUT_MS = 4000;
const REST_TIMEOUT_MS = 6000;
const MAX_BACKOFF_MS = 8000;

export interface RemoteConfig {
  host: string;
  port: number;
}

interface Pending {
  resolve: (r: CommandResult) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class RemoteDevice implements DeviceClient {
  readonly kind = 'remote' as const;

  private ws: WebSocket | null = null;
  private shouldRun = false;
  /** 이번 실행에서 한 번이라도 연결된 적이 있으면, 재시도 중에도 '연결 안 됨'이 아니라 '연결 끊김'으로 보여 준다 */
  private hadConnection = false;
  private attempt = 0;
  private seq = 0;
  private lastMessageAt = 0;
  private pending = new Map<string, Pending>();
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;

  private stateListeners = new Set<(s: DeviceState) => void>();
  private connListeners = new Set<(c: ConnectionInfo) => void>();
  private connection: ConnectionInfo = { status: 'disconnected', latencyMs: null, error: null };

  constructor(private readonly cfg: RemoteConfig) {}

  private get wsUrl(): string {
    return `ws://${this.cfg.host}:${this.cfg.port}/ws`;
  }
  private get httpBase(): string {
    return `http://${this.cfg.host}:${this.cfg.port}`;
  }

  // ---------------------------------------------------------------- 연결
  async start(): Promise<void> {
    this.shouldRun = true;
    this.hadConnection = false;
    this.attempt = 0;
    this.open();
  }

  async stop(): Promise<void> {
    this.shouldRun = false;
    this.clearTimers();
    this.rejectAllPending(errorText.notConnected);
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
      try {
        ws.close();
      } catch {
        /* 이미 닫힘 */
      }
    }
    this.setConnection({ status: 'disconnected', latencyMs: null, error: null });
  }

  private open(): void {
    if (!this.shouldRun) return;
    this.setConnection({
      status: this.hadConnection ? 'lost' : 'connecting',
      latencyMs: null,
      error: this.hadConnection ? '다시 연결하는 중입니다…' : this.connection.error,
    });
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.wsUrl);
    } catch {
      this.fail(errorText.network);
      return;
    }
    this.ws = ws;
    this.connectTimer = setTimeout(() => {
      if (this.ws === ws && this.connection.status === 'connecting') this.dropSocket(errorText.network);
    }, CONNECT_TIMEOUT_MS);

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.clearConnectTimer();
      this.attempt = 0;
      this.hadConnection = true;
      this.lastMessageAt = Date.now();
      this.setConnection({ status: 'connected', latencyMs: null, error: null });
      this.startPing();
    };
    ws.onmessage = (ev: WebSocketMessageEvent) => {
      if (this.ws !== ws) return;
      this.lastMessageAt = Date.now();
      this.handleMessage(ev.data);
    };
    ws.onerror = () => {
      /* 자세한 이유는 onclose에서 처리 */
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.dropSocket(this.connection.status === 'connected' ? '연결이 끊어졌습니다.' : errorText.network);
    };
  }

  /** 소켓을 닫고 '끊김' 상태로 바꾼 뒤 다시 연결을 예약한다. */
  private dropSocket(reason: string): void {
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
      try {
        ws.close();
      } catch {
        /* 이미 닫힘 */
      }
    }
    this.clearTimers();
    this.rejectAllPending(errorText.notConnected);
    this.fail(reason);
  }

  private fail(reason: string): void {
    this.setConnection({
      status: this.hadConnection ? 'lost' : 'disconnected',
      latencyMs: null,
      error: reason,
    });
    if (!this.shouldRun) return;
    const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** Math.min(this.attempt, 4));
    this.attempt += 1;
    this.retryTimer = setTimeout(() => this.open(), delay);
  }

  private startPing(): void {
    this.pingTimer = setInterval(() => {
      if (Date.now() - this.lastMessageAt > LIVENESS_MS) {
        this.dropSocket('장치가 응답하지 않습니다.');
        return;
      }
      this.rawSend({ type: 'ping', t: Date.now() });
    }, PING_MS);
  }

  private clearConnectTimer(): void {
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.connectTimer = null;
  }

  private clearTimers(): void {
    this.clearConnectTimer();
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.pingTimer = null;
    this.retryTimer = null;
  }

  private setConnection(c: ConnectionInfo): void {
    this.connection = c;
    this.connListeners.forEach((l) => l(c));
  }

  getConnection(): ConnectionInfo {
    return this.connection;
  }

  onState(listener: (s: DeviceState) => void): Unsubscribe {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  onConnection(listener: (c: ConnectionInfo) => void): Unsubscribe {
    this.connListeners.add(listener);
    return () => this.connListeners.delete(listener);
  }

  // ---------------------------------------------------------------- 메시지
  private rawSend(payload: object): boolean {
    if (!this.ws || this.ws.readyState !== 1) return false;
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  private handleMessage(data: unknown): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(String(data)) as Record<string, unknown>;
    } catch {
      return;
    }
    switch (msg.type) {
      case 'state':
        this.emitState(msg as unknown as DeviceState);
        break;
      case 'hello':
        if (msg.state) this.emitState(msg.state as DeviceState);
        break;
      case 'pong':
        if (typeof msg.t === 'number') {
          this.setConnection({ ...this.connection, latencyMs: Math.max(0, Date.now() - msg.t) });
        }
        break;
      case 'ack':
        this.handleAck(msg);
        break;
      default:
        break;
    }
  }

  private emitState(state: DeviceState): void {
    this.stateListeners.forEach((l) => l(state));
  }

  private handleAck(msg: Record<string, unknown>): void {
    const id = typeof msg.id === 'string' ? msg.id : null;
    const state = msg.state as DeviceState | undefined;
    if (state) this.emitState({ ...state, wave: [], events: [] }); // 명령 직후 화면을 바로 갱신
    if (!id) return;
    const pending = this.pending.get(id);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending.delete(id);
    const { type: _t, id: _i, cmd: _c, state: _s, ...result } = msg;
    pending.resolve(result as unknown as CommandResult);
  }

  private rejectAllPending(message: string): void {
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      p.resolve({ ok: false, error: 'not_connected', message });
      this.pending.delete(id);
    }
  }

  private command(cmd: string, extra: Record<string, unknown> = {}): Promise<CommandResult> {
    if (!this.ws || this.ws.readyState !== 1 || this.connection.status !== 'connected') {
      return Promise.resolve({ ok: false, error: 'not_connected', message: errorText.notConnected });
    }
    const id = `${cmd}-${++this.seq}`;
    return new Promise<CommandResult>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ ok: false, error: 'timeout', message: errorText.timeout });
      }, COMMAND_TIMEOUT_MS);
      this.pending.set(id, { resolve, timer });
      if (!this.rawSend({ type: 'command', id, cmd, ...extra })) {
        clearTimeout(timer);
        this.pending.delete(id);
        resolve({ ok: false, error: 'not_connected', message: errorText.notConnected });
      }
    });
  }

  setAssistLevel(value: number): Promise<CommandResult> {
    return this.command('set_assist', { value });
  }
  startTraining(): Promise<CommandResult> {
    return this.command('start_training');
  }
  stopTraining(): Promise<CommandResult> {
    return this.command('stop_training');
  }
  emergencyStop(): Promise<CommandResult> {
    return this.command('emergency_stop');
  }
  calibrate(phase: CalibrationPhase | 'cancel'): Promise<CommandResult> {
    return this.command('calibrate', { phase });
  }

  // ---------------------------------------------------------------- REST
  private async http<T>(path: string, init?: RequestInit): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REST_TIMEOUT_MS);
    try {
      const res = await fetch(`${this.httpBase}${path}`, { ...init, signal: controller.signal });
      if (!res.ok) {
        let detail = `장치가 오류를 돌려줬습니다. (${res.status})`;
        try {
          const body = (await res.json()) as { detail?: unknown };
          if (typeof body.detail === 'string') detail = body.detail;
        } catch {
          /* 본문이 JSON이 아님 */
        }
        throw new DeviceError(detail, `http_${res.status}`);
      }
      return (await res.json()) as T;
    } catch (e) {
      if (e instanceof DeviceError) throw e;
      const aborted = e instanceof Error && e.name === 'AbortError';
      throw new DeviceError(aborted ? errorText.timeout : errorText.network, aborted ? 'timeout' : 'network');
    } finally {
      clearTimeout(timer);
    }
  }

  async listSessions(from?: string, to?: string): Promise<SessionRow[]> {
    const q = new URLSearchParams({ limit: '300' });
    if (from) q.set('from', from);
    if (to) q.set('to', to);
    return (await this.http<{ sessions: SessionRow[] }>(`/api/sessions?${q}`)).sessions;
  }

  getSessionDetail(id: number): Promise<SessionDetail> {
    return this.http<SessionDetail>(`/api/sessions/${id}?max_points=300`);
  }

  weekSummary(startISO: string): Promise<WeekSummary> {
    return this.http<WeekSummary>(`/api/summary/week?start=${startISO}`);
  }

  async clearData(): Promise<number> {
    const res = await this.http<{ deleted_sessions: number }>('/api/data?confirm=true', { method: 'DELETE' });
    return res.deleted_sessions;
  }
}
