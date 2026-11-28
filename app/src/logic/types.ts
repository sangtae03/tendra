/** 앱 전체에서 쓰는 형식. 서버(WebSocket 상태 메시지)와 같은 모양이다. */

export type Level = 'rest' | 'weak' | 'strong';
export type MotorState = 'standby' | 'assisting' | 'stopped' | 'error';
export type StopReason =
  | 'user'
  | 'signal_invalid'
  | 'comm_lost'
  | 'motor_fault'
  | 'internal_error'
  | null;
export type DeviceMode = 'real' | 'simulate' | 'demo';
export type CalibrationPhase = 'rest' | 'contract';

export interface DeviceEvent {
  code: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface DeviceState {
  t: number; // 초 단위 epoch
  mode: DeviceMode;
  emgValue: number; // 포락선 값(0~1023 눈금)
  activity: number; // 0~100 (%)
  level: Level;
  wave: number[]; // 직전 전송 이후의 순간 정류값(%) 목록. 그래프용
  motorState: MotorState;
  stopReason: StopReason;
  motorAngle: number;
  assistLevel: number;
  signal: 'ok' | 'invalid';
  training: {
    active: boolean;
    sessionId: number | null;
    elapsedS: number;
    movementCount: number;
  };
  today: { movementCount: number };
  calibration: {
    calibrated: boolean;
    restMeasured: boolean;
    contractMeasured: boolean;
    phase: CalibrationPhase | null;
    progress: number;
    restLevel: number;
    contractLevel: number;
  };
  events: DeviceEvent[];
}

export interface CommandResult {
  ok: boolean;
  error?: string;
  message?: string;
  applied?: number;
  saved?: boolean;
  sessionId?: number | null;
  movementCount?: number;
  duration?: number;
  already?: boolean;
}

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'lost';

export interface ConnectionInfo {
  status: ConnectionStatus;
  latencyMs: number | null;
  error: string | null;
}

/** DB 테이블 TrainingSessions의 한 행 */
export interface SessionRow {
  id: number;
  date: string; // YYYY-MM-DD
  start_time: string; // ISO 8601
  duration: number; // 초
  movement_count: number;
  avg_emg: number; // 평균 활성도 %
  max_emg: number; // 최대 활성도 %
  assist_level: number;
}

/** DB 테이블 EMGSamples의 한 행(세션 번호 제외) */
export interface SampleRow {
  timestamp: number;
  emg_value: number;
  activity: number;
  motor_state: string;
}

export interface DaySummary {
  date: string;
  sessions: number;
  duration: number;
  movement_count: number;
  avg_emg: number;
  max_emg: number;
  avg_assist_level: number;
}

export interface WeekSummary {
  start: string;
  end: string;
  days: DaySummary[];
  totals: Omit<DaySummary, 'date'>;
}

export interface SessionDetail {
  session: SessionRow;
  samples: SampleRow[];
}
