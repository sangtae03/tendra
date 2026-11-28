/**
 * 장치와 주고받는 방법의 공통 규칙.
 * - DemoDevice: 휴대폰 안에서 가상 신호를 만들고 기록은 휴대폰 SQLite(emg_demo.db)에 저장
 * - RemoteDevice: Raspberry Pi 서버와 WebSocket(실시간)·REST(기록)로 통신
 * 화면은 이 규칙만 알면 되므로 두 방식을 바꿔 끼울 수 있다.
 */
import type {
  CalibrationPhase,
  CommandResult,
  ConnectionInfo,
  DeviceState,
  SessionDetail,
  SessionRow,
  WeekSummary,
} from '../../logic/types';

export type Unsubscribe = () => void;

export class DeviceError extends Error {
  constructor(message: string, readonly code: string = 'error') {
    super(message);
    this.name = 'DeviceError';
  }
}

export interface DeviceClient {
  readonly kind: 'demo' | 'remote';
  start(): Promise<void>;
  /** 진행 중인 훈련은 저장하고 닫는다. */
  stop(): Promise<void>;
  onState(listener: (state: DeviceState) => void): Unsubscribe;
  onConnection(listener: (info: ConnectionInfo) => void): Unsubscribe;
  getConnection(): ConnectionInfo;

  /** 모든 명령은 실패해도 예외 대신 {ok:false, error, message}로 돌려준다. */
  setAssistLevel(value: number): Promise<CommandResult>;
  startTraining(): Promise<CommandResult>;
  stopTraining(): Promise<CommandResult>;
  emergencyStop(): Promise<CommandResult>;
  calibrate(phase: CalibrationPhase | 'cancel'): Promise<CommandResult>;

  /** 기록 조회. 실패하면 DeviceError를 던진다. */
  listSessions(from?: string, to?: string): Promise<SessionRow[]>;
  getSessionDetail(id: number): Promise<SessionDetail>;
  weekSummary(startISO: string): Promise<WeekSummary>;
  /** 현재 모드(데모 또는 실측)의 기록만 지우고, 지운 훈련 개수를 돌려준다. */
  clearData(): Promise<number>;

  /** 데모 전용 */
  seedSampleData?(): Promise<number>;
  setSensorFault?(on: boolean): void;
}
