/**
 * 데모 장치: 하드웨어 없이 앱 안에서 가상 EMG를 만들어 같은 흐름(보정, 훈련, 모터 제어, 기록)을 시험한다.
 * 신호 처리와 모터 규칙은 서버와 같은 코드(logic/)를 쓴다. 기록은 emg_demo.db(휴대폰 SQLite)에 저장한다.
 */
import { AssistController, DEFAULT_ASSIST_CONFIG } from '../../logic/assist';
import {
  applyPhaseResult,
  CalibrationSession,
  DEFAULT_CALIBRATION,
  isCalibrated,
  type Calibration,
} from '../../logic/calibration';
import { DemoSignal } from '../../logic/scenario';
import {
  computeActivity,
  computeWave,
  EmgProcessor,
  LevelClassifier,
  SignalValidator,
} from '../../logic/signal';
import { addDays, summarizeWeek, todayISO, toLocalISODateTime } from '../../logic/stats';
import type {
  CalibrationPhase,
  CommandResult,
  ConnectionInfo,
  DeviceEvent,
  DeviceState,
  Level,
  SampleRow,
  SessionDetail,
  SessionRow,
  StopReason,
  WeekSummary,
} from '../../logic/types';
import type { Repository } from '../db/Repository';
import { seedSampleSessions } from '../db/seed';
import type { KeyValueStore } from '../storage';
import type { DeviceClient, Unsubscribe } from './DeviceClient';

const TICK_MS = 50; // 상태를 내보내는 간격(초당 20회)
const SAMPLE_DT = 0.0125; // 가상 센서의 읽기 간격(초당 80회)
const MAX_WAVE = 40;
const ADC_FULL_SCALE = 1023;
const RECORD_INTERVAL_S = 0.2;
const MIN_SESSION_S = 2;
const THRESHOLDS = { weakOn: 25, weakOff: 15, strongOn: 60, strongOff: 50 };
const CAL_KEY = 'emg-assist.demo-calibration.v1';

export interface DemoDeps {
  repo: Repository;
  kv: KeyValueStore;
  /** 단조 증가 시계(초) */
  clock?: () => number;
  /** 현지 시각 */
  now?: () => Date;
  /** false면 tick()을 직접 불러야 한다(시험용) */
  autoTick?: boolean;
  seed?: number;
}

interface LiveSession {
  id: number;
  startT: number;
  nextRecordT: number;
  sumActivity: number;
  n: number;
  maxActivity: number;
  buffer: SampleRow[];
}

const ok = (extra: Partial<CommandResult> = {}): CommandResult => ({ ok: true, ...extra });
const fail = (error: string, message: string): CommandResult => ({ ok: false, error, message });

export class DemoDevice implements DeviceClient {
  readonly kind = 'demo' as const;

  private readonly repo: Repository;
  private readonly kv: KeyValueStore;
  private readonly clock: () => number;
  private readonly nowDate: () => Date;
  private readonly autoTick: boolean;
  private readonly seed: number;

  private processor = new EmgProcessor('raw', 1.0, 0.12);
  private classifier = new LevelClassifier(THRESHOLDS);
  private validator = new SignalValidator(0.005, 0.995, 0.5, 1.0);
  private controller = new AssistController(DEFAULT_ASSIST_CONFIG);
  private signal: DemoSignal;

  private calibration: Calibration = { ...DEFAULT_CALIBRATION };
  private calib: CalibrationSession | null = null;
  private session: LiveSession | null = null;
  private writeChain: Promise<void> = Promise.resolve();

  private stateListeners = new Set<(s: DeviceState) => void>();
  private connListeners = new Set<(c: ConnectionInfo) => void>();
  private connection: ConnectionInfo = { status: 'disconnected', latencyMs: null, error: null };

  private timer: ReturnType<typeof setInterval> | null = null;
  private lastTick: number | null = null;
  private wasValid = true;
  private env = 0;
  private activity = 0;
  private level: Level = 'rest';
  private stopReason: StopReason = null;
  private wave: number[] = [];
  private events: DeviceEvent[] = [];
  private todayBase = 0;
  private started = false;

  constructor(deps: DemoDeps) {
    this.repo = deps.repo;
    this.kv = deps.kv;
    this.clock = deps.clock ?? (() => Date.now() / 1000);
    this.nowDate = deps.now ?? (() => new Date());
    this.autoTick = deps.autoTick ?? true;
    this.seed = deps.seed ?? 7;
    this.signal = new DemoSignal(this.clock(), this.seed);
  }

  // ---------------------------------------------------------------- 수명
  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    await this.repo.init();
    await this.repo.recoverUnfinished();
    await this.loadCalibration();
    await this.refreshToday();
    this.signal = new DemoSignal(this.clock(), this.seed);
    this.setConnection({ status: 'connected', latencyMs: null, error: null });
    if (this.autoTick) this.timer = setInterval(() => this.tick(), TICK_MS);
    this.emitState();
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.session) {
      this.controller.endTraining();
      await this.endSession(this.clock());
    }
    this.started = false;
    this.setConnection({ status: 'disconnected', latencyMs: null, error: null });
  }

  onState(listener: (s: DeviceState) => void): Unsubscribe {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  onConnection(listener: (c: ConnectionInfo) => void): Unsubscribe {
    this.connListeners.add(listener);
    return () => this.connListeners.delete(listener);
  }

  getConnection(): ConnectionInfo {
    return this.connection;
  }

  private setConnection(c: ConnectionInfo): void {
    this.connection = c;
    this.connListeners.forEach((l) => l(c));
  }

  // ---------------------------------------------------------------- 한 주기
  tick(now: number = this.clock()): void {
    const last = this.lastTick ?? now - TICK_MS / 1000;
    this.lastTick = now;
    const dt = Math.max(0.001, Math.min(0.5, now - last));
    const n = Math.max(1, Math.min(16, Math.round(dt / SAMPLE_DT)));
    const step = dt / n;
    const cal = this.calibration;

    for (let i = 1; i <= n; i += 1) {
      const t = now - (n - i) * step;
      const x = this.signal.read(t);
      const valid = this.validator.update(x, t);
      if (!valid && this.wasValid) {
        this.classifier.reset();
        this.emit('signal_invalid', 'warn', '센서 신호가 없습니다. 센서 연결을 확인하세요.');
      } else if (valid && !this.wasValid) {
        this.processor.reset();
        this.emit('signal_ok', 'info', '센서 신호가 돌아왔습니다.');
      }
      this.wasValid = valid;
      const [inst, env] = this.processor.update(x, t);
      this.env = env;
      if (valid) {
        this.activity = computeActivity(env, cal.rest, cal.contract);
        this.wave.push(computeWave(inst, cal.rest, cal.contract));
        if (this.calib) this.calib.add(t, env);
      } else {
        this.activity = 0;
      }
    }

    const valid = this.validator.valid;
    this.level = valid ? this.classifier.update(this.activity) : 'rest';

    if (this.calib) {
      if (!valid) this.cancelCalibration('센서 신호가 불안정해 보정을 멈췄습니다.', 'error');
      else if (this.calib.done(now)) this.finishCalibration();
    }

    const out = this.controller.step(now, this.level, valid, this.calib !== null);
    this.stopReason = out.stopReason;

    const s = this.session;
    if (s) {
      s.maxActivity = Math.max(s.maxActivity, this.activity);
      if (now >= s.nextRecordT) {
        s.nextRecordT = now + RECORD_INTERVAL_S;
        s.sumActivity += this.activity;
        s.n += 1;
        s.buffer.push({
          timestamp: this.nowDate().getTime() / 1000,
          emg_value: Math.round(this.env * ADC_FULL_SCALE * 100) / 100,
          activity: Math.round(this.activity * 10) / 10,
          motor_state: out.motorState,
        });
      }
      if (s.buffer.length >= 25) this.flush(s);
    }

    this.emitState();
  }

  private flush(s: LiveSession): void {
    const rows = s.buffer;
    s.buffer = [];
    if (rows.length === 0) return;
    this.writeChain = this.writeChain
      .then(() => this.repo.addSamples(s.id, rows))
      .catch(() => this.emit('storage_error', 'error', '기록을 저장하지 못했습니다.'));
  }

  // ---------------------------------------------------------------- 상태
  private emit(code: string, level: DeviceEvent['level'], message: string): void {
    this.events.push({ code, level, message });
    if (this.events.length > 20) this.events.splice(0, this.events.length - 20);
  }

  private buildState(): DeviceState {
    const c = this.controller;
    const cal = this.calibration;
    const now = this.clock();
    const wave = this.wave.length > MAX_WAVE ? this.wave.slice(-MAX_WAVE) : this.wave;
    const events = this.events;
    this.events = [];
    this.wave = [];
    return {
      t: this.nowDate().getTime() / 1000,
      mode: 'demo',
      emgValue: Math.round(this.env * ADC_FULL_SCALE * 10) / 10,
      activity: Math.round(this.activity * 10) / 10,
      level: this.level,
      wave: wave.map((v) => Math.round(v * 10) / 10),
      motorState: c.motorState,
      stopReason: this.stopReason,
      motorAngle: Math.round(c.angle * 10) / 10,
      assistLevel: c.assistLevel,
      signal: this.validator.valid ? 'ok' : 'invalid',
      training: {
        active: c.trainingActive,
        sessionId: this.session?.id ?? null,
        elapsedS: this.session ? Math.floor(now - this.session.startT) : 0,
        movementCount: c.trainingActive ? c.movementCount : 0,
      },
      today: { movementCount: this.todayBase + (c.trainingActive ? c.movementCount : 0) },
      calibration: {
        calibrated: isCalibrated(cal),
        restMeasured: cal.restMeasured,
        contractMeasured: cal.contractMeasured,
        phase: this.calib?.phase ?? null,
        progress: this.calib ? Math.round(this.calib.progress(now) * 100) / 100 : 0,
        restLevel: Math.round(cal.rest * ADC_FULL_SCALE * 10) / 10,
        contractLevel: Math.round(cal.contract * ADC_FULL_SCALE * 10) / 10,
      },
      events,
    };
  }

  private emitState(): void {
    if (this.stateListeners.size === 0) return;
    const state = this.buildState();
    this.stateListeners.forEach((l) => l(state));
  }

  /** 명령에 대한 응답 직후 화면을 바로 갱신한다(다음 tick을 기다리지 않음). */
  private pushNow(): void {
    this.emitState();
  }

  // ---------------------------------------------------------------- 명령
  async setAssistLevel(value: number): Promise<CommandResult> {
    if (typeof value !== 'number' || Number.isNaN(value)) {
      return fail('bad_value', '보조 강도는 숫자여야 합니다.');
    }
    const applied = this.controller.setAssistLevel(value);
    this.pushNow();
    return ok({ applied });
  }

  async startTraining(): Promise<CommandResult> {
    if (this.controller.trainingActive) return ok({ already: true, sessionId: this.session?.id ?? null });
    if (this.calib) return fail('calibrating', '보정 중에는 훈련을 시작할 수 없습니다.');
    if (!this.validator.valid) return fail('signal_invalid', '센서 신호를 확인한 뒤 다시 시도하세요.');
    const now = this.clock();
    const id = await this.repo.createSession(toLocalISODateTime(this.nowDate()), this.controller.assistLevel);
    this.controller.startTraining();
    this.session = { id, startT: now, nextRecordT: now, sumActivity: 0, n: 0, maxActivity: 0, buffer: [] };
    this.pushNow();
    return ok({ sessionId: id });
  }

  async stopTraining(): Promise<CommandResult> {
    this.controller.endTraining();
    const result = await this.endSession(this.clock());
    this.pushNow();
    return result ?? ok({ saved: false });
  }

  async emergencyStop(): Promise<CommandResult> {
    this.controller.emergencyStop('user');
    this.stopReason = 'user';
    const result = await this.endSession(this.clock());
    this.emit('motor_stopped', 'warn', '모터를 정지했습니다. 다시 시작하려면 훈련 시작을 누르세요.');
    this.pushNow();
    return result ?? ok({ saved: false });
  }

  private async endSession(now: number): Promise<CommandResult | null> {
    const s = this.session;
    if (!s) return null;
    this.session = null; // 이후 tick은 더 이상 기록하지 않는다
    const duration = Math.round(now - s.startT);
    const count = this.controller.movementCount;
    try {
      this.flush(s);
      await this.writeChain;
      if (duration < MIN_SESSION_S) {
        await this.repo.discardSession(s.id);
        this.emit('session_discarded', 'info', '훈련 시간이 너무 짧아 저장하지 않았습니다.');
        return ok({ saved: false, sessionId: s.id });
      }
      await this.repo.finishSession(s.id, {
        duration,
        movementCount: count,
        avgEmg: s.n ? s.sumActivity / s.n : 0,
        maxEmg: s.maxActivity,
        assistLevel: this.controller.assistLevel,
      });
      this.emit('session_saved', 'info', `훈련 기록을 저장했습니다. (동작 ${count}회)`);
      await this.refreshToday();
      return ok({ saved: true, sessionId: s.id, duration, movementCount: count });
    } catch {
      this.emit('storage_error', 'error', '기록을 저장하지 못했습니다.');
      return fail('storage', '기록을 저장하지 못했습니다.');
    }
  }

  async calibrate(phase: CalibrationPhase | 'cancel'): Promise<CommandResult> {
    if (phase === 'cancel') {
      if (this.calib) this.cancelCalibration('보정을 취소했습니다.');
      this.pushNow();
      return ok();
    }
    if (phase !== 'rest' && phase !== 'contract') {
      return fail('bad_phase', '보정 단계는 rest 또는 contract여야 합니다.');
    }
    if (this.controller.trainingActive) {
      return fail('busy_training', '훈련 중에는 보정할 수 없습니다. 먼저 훈련을 끝내세요.');
    }
    if (!this.validator.valid) return fail('signal_invalid', '센서 신호를 확인한 뒤 다시 시도하세요.');
    this.calib = new CalibrationSession(phase, this.clock());
    this.signal.hint = phase;
    this.pushNow();
    return ok({ });
  }

  private cancelCalibration(message: string, level: DeviceEvent['level'] = 'info'): void {
    this.calib = null;
    this.signal.hint = null;
    this.emit('calibration_cancelled', level, message);
  }

  private finishCalibration(): void {
    const calib = this.calib;
    if (!calib) return;
    this.calib = null;
    this.signal.hint = null;
    const value = calib.result();
    if (value === null) {
      this.emit('calibration_failed', 'error', '측정값이 부족합니다. 다시 시도하세요.');
      return;
    }
    const before = isCalibrated(this.calibration);
    const { calibration, error } = applyPhaseResult(
      this.calibration,
      calib.phase,
      value,
      toLocalISODateTime(this.nowDate()),
    );
    if (error) {
      this.emit('calibration_failed', 'error', error);
      return;
    }
    this.calibration = calibration;
    void this.kv.setItem(CAL_KEY, JSON.stringify(calibration)).catch(() => undefined);
    const label = calib.phase === 'rest' ? '휴식' : '수축';
    if (isCalibrated(calibration) && !before) {
      this.emit('calibration_done', 'info', `${label} 기준을 저장했습니다. 보정이 완료되었습니다.`);
    } else {
      this.emit('calibration_saved', 'info', `${label} 기준을 저장했습니다.`);
    }
  }

  private async loadCalibration(): Promise<void> {
    try {
      const raw = await this.kv.getItem(CAL_KEY);
      if (raw) {
        const p = JSON.parse(raw) as Calibration;
        if (typeof p.rest === 'number' && typeof p.contract === 'number') {
          this.calibration = {
            rest: p.rest,
            contract: p.contract,
            restMeasured: !!p.restMeasured,
            contractMeasured: !!p.contractMeasured,
            updatedAt: p.updatedAt ?? null,
          };
        }
      }
    } catch {
      this.calibration = { ...DEFAULT_CALIBRATION };
    }
  }

  // ---------------------------------------------------------------- 기록
  private async refreshToday(): Promise<void> {
    const today = todayISO(this.nowDate());
    const rows = await this.repo.listSessions(today, today);
    this.todayBase = rows.reduce((a, r) => a + r.movement_count, 0);
  }

  listSessions(from?: string, to?: string): Promise<SessionRow[]> {
    return this.repo.listSessions(from, to, 300);
  }

  async getSessionDetail(id: number): Promise<SessionDetail> {
    const session = await this.repo.getSession(id);
    if (!session) throw new Error('해당 훈련 기록이 없습니다.');
    return { session, samples: await this.repo.getSamples(id, 300) };
  }

  async weekSummary(startISO: string): Promise<WeekSummary> {
    return summarizeWeek(await this.repo.listSessions(startISO, addDays(startISO, 6), 500), startISO);
  }

  async clearData(): Promise<number> {
    if (this.controller.trainingActive) throw new Error('훈련 중에는 기록을 지울 수 없습니다.');
    const n = await this.repo.clearAll();
    await this.refreshToday();
    this.pushNow();
    return n;
  }

  async seedSampleData(): Promise<number> {
    const n = await seedSampleSessions(this.repo, todayISO(this.nowDate()));
    await this.refreshToday();
    this.pushNow();
    return n;
  }

  setSensorFault(on: boolean): void {
    this.signal.fault = on;
  }
}
