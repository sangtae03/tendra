import * as SQLite from 'expo-sqlite';

import type { SampleRow, SessionRow } from '../../logic/types';
import { dateOf, downsample, type FinishFields, type Repository } from './Repository';

/** 서버와 같은 두 테이블(TrainingSessions, EMGSamples). 데모 기록은 emg_demo.db에 따로 저장한다. */
const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS TrainingSessions (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  date           TEXT    NOT NULL,
  start_time     TEXT    NOT NULL,
  duration       INTEGER NOT NULL DEFAULT 0,
  movement_count INTEGER NOT NULL DEFAULT 0,
  avg_emg        REAL    NOT NULL DEFAULT 0,
  max_emg        REAL    NOT NULL DEFAULT 0,
  assist_level   INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS EMGSamples (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id  INTEGER NOT NULL REFERENCES TrainingSessions(id) ON DELETE CASCADE,
  timestamp   REAL    NOT NULL,
  emg_value   REAL    NOT NULL,
  activity    REAL    NOT NULL,
  motor_state TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_date ON TrainingSessions(date);
CREATE INDEX IF NOT EXISTS idx_samples_session ON EMGSamples(session_id, timestamp);
`;

const COLUMNS = 'id, date, start_time, duration, movement_count, avg_emg, max_emg, assist_level';

export class SqliteRepository implements Repository {
  private db: SQLite.SQLiteDatabase | null = null;

  constructor(private readonly fileName: string = 'emg_demo.db') {}

  private get conn(): SQLite.SQLiteDatabase {
    if (!this.db) throw new Error('데이터베이스가 아직 열리지 않았습니다.');
    return this.db;
  }

  async init(): Promise<void> {
    if (this.db) return;
    this.db = await SQLite.openDatabaseAsync(this.fileName);
    await this.db.execAsync(SCHEMA);
  }

  async createSession(startISO: string, assistLevel: number): Promise<number> {
    const res = await this.conn.runAsync(
      'INSERT INTO TrainingSessions (date, start_time, assist_level) VALUES (?, ?, ?)',
      [dateOf(startISO), startISO, Math.round(assistLevel)],
    );
    return res.lastInsertRowId;
  }

  async addSamples(sessionId: number, rows: SampleRow[]): Promise<void> {
    if (rows.length === 0) return;
    await this.conn.withTransactionAsync(async () => {
      for (const r of rows) {
        await this.conn.runAsync(
          'INSERT INTO EMGSamples (session_id, timestamp, emg_value, activity, motor_state) VALUES (?, ?, ?, ?, ?)',
          [sessionId, r.timestamp, r.emg_value, r.activity, r.motor_state],
        );
      }
    });
  }

  async finishSession(id: number, f: FinishFields): Promise<void> {
    await this.conn.runAsync(
      'UPDATE TrainingSessions SET duration=?, movement_count=?, avg_emg=?, max_emg=?, assist_level=? WHERE id=?',
      [
        Math.round(f.duration),
        f.movementCount,
        Math.round(f.avgEmg * 100) / 100,
        Math.round(f.maxEmg * 100) / 100,
        f.assistLevel,
        id,
      ],
    );
  }

  async discardSession(id: number): Promise<void> {
    await this.conn.runAsync('DELETE FROM EMGSamples WHERE session_id=?', [id]);
    await this.conn.runAsync('DELETE FROM TrainingSessions WHERE id=?', [id]);
  }

  async listSessions(from?: string, to?: string, limit = 200): Promise<SessionRow[]> {
    const where = ['duration > 0'];
    const params: Array<string | number> = [];
    if (from) {
      where.push('date >= ?');
      params.push(from);
    }
    if (to) {
      where.push('date <= ?');
      params.push(to);
    }
    return this.conn.getAllAsync<SessionRow>(
      `SELECT ${COLUMNS} FROM TrainingSessions WHERE ${where.join(' AND ')} ORDER BY start_time DESC LIMIT ?`,
      [...params, limit],
    );
  }

  async getSession(id: number): Promise<SessionRow | null> {
    return this.conn.getFirstAsync<SessionRow>(
      `SELECT ${COLUMNS} FROM TrainingSessions WHERE id=?`,
      [id],
    );
  }

  async getSamples(id: number, maxPoints: number): Promise<SampleRow[]> {
    const rows = await this.conn.getAllAsync<SampleRow>(
      'SELECT timestamp, emg_value, activity, motor_state FROM EMGSamples WHERE session_id=? ORDER BY timestamp',
      [id],
    );
    return downsample(rows, maxPoints);
  }

  async clearAll(): Promise<number> {
    const row = await this.conn.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM TrainingSessions');
    await this.conn.runAsync('DELETE FROM EMGSamples');
    await this.conn.runAsync('DELETE FROM TrainingSessions');
    return row?.n ?? 0;
  }

  async recoverUnfinished(): Promise<number> {
    const open = await this.conn.getAllAsync<{ id: number }>(
      'SELECT id FROM TrainingSessions WHERE duration = 0',
    );
    for (const { id } of open) {
      const stat = await this.conn.getFirstAsync<{
        n: number;
        t0: number | null;
        t1: number | null;
        avg_a: number | null;
        max_a: number | null;
      }>(
        'SELECT COUNT(*) AS n, MIN(timestamp) AS t0, MAX(timestamp) AS t1, AVG(activity) AS avg_a, MAX(activity) AS max_a FROM EMGSamples WHERE session_id=?',
        [id],
      );
      if (!stat || !stat.n || stat.t0 === null || stat.t1 === null || stat.t1 - stat.t0 < 2) {
        await this.discardSession(id);
      } else {
        await this.conn.runAsync(
          'UPDATE TrainingSessions SET duration=?, avg_emg=?, max_emg=? WHERE id=?',
          [
            Math.round(stat.t1 - stat.t0),
            Math.round((stat.avg_a ?? 0) * 100) / 100,
            Math.round((stat.max_a ?? 0) * 100) / 100,
            id,
          ],
        );
      }
    }
    return open.length;
  }
}
