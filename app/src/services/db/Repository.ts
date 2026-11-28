/** 기록 저장소 규칙. 휴대폰에서는 SQLite, 시험과 웹 미리보기에서는 메모리로 구현한다. */
import type { SampleRow, SessionRow } from '../../logic/types';

export interface FinishFields {
  duration: number; // 초
  movementCount: number;
  avgEmg: number;
  maxEmg: number;
  assistLevel: number;
}

export interface Repository {
  init(): Promise<void>;
  createSession(startISO: string, assistLevel: number): Promise<number>;
  addSamples(sessionId: number, rows: SampleRow[]): Promise<void>;
  finishSession(id: number, fields: FinishFields): Promise<void>;
  discardSession(id: number): Promise<void>;
  /** 끝난 훈련(duration > 0)만, 최신순. from/to는 YYYY-MM-DD(포함) */
  listSessions(from?: string, to?: string, limit?: number): Promise<SessionRow[]>;
  getSession(id: number): Promise<SessionRow | null>;
  getSamples(id: number, maxPoints: number): Promise<SampleRow[]>;
  /** 지운 훈련 개수 */
  clearAll(): Promise<number>;
  /** 비정상 종료로 duration=0인 채 남은 훈련을 정리한 개수 */
  recoverUnfinished(): Promise<number>;
}

export function downsample<T>(items: T[], maxPoints: number): T[] {
  if (maxPoints <= 0 || items.length <= maxPoints) return items;
  const stride = items.length / maxPoints;
  return Array.from({ length: maxPoints }, (_, i) => items[Math.floor(i * stride)]);
}

/** 시작 시각(2026-11-24T10:30:05)에서 날짜(2026-11-24) */
export const dateOf = (startISO: string): string => startISO.slice(0, 10);
