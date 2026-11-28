import type { SampleRow, SessionRow } from '../../logic/types';
import { dateOf, downsample, type FinishFields, type Repository } from './Repository';

/** 시험과 웹 미리보기용. 앱을 끄면 사라진다. */
export class MemoryRepository implements Repository {
  private sessions: SessionRow[] = [];
  private samples = new Map<number, SampleRow[]>();
  private nextId = 1;

  async init(): Promise<void> {}

  async createSession(startISO: string, assistLevel: number): Promise<number> {
    const id = this.nextId++;
    this.sessions.push({
      id,
      date: dateOf(startISO),
      start_time: startISO,
      duration: 0,
      movement_count: 0,
      avg_emg: 0,
      max_emg: 0,
      assist_level: assistLevel,
    });
    return id;
  }

  async addSamples(sessionId: number, rows: SampleRow[]): Promise<void> {
    const list = this.samples.get(sessionId) ?? [];
    list.push(...rows);
    this.samples.set(sessionId, list);
  }

  async finishSession(id: number, f: FinishFields): Promise<void> {
    const s = this.sessions.find((x) => x.id === id);
    if (!s) return;
    s.duration = Math.round(f.duration);
    s.movement_count = f.movementCount;
    s.avg_emg = Math.round(f.avgEmg * 100) / 100;
    s.max_emg = Math.round(f.maxEmg * 100) / 100;
    s.assist_level = f.assistLevel;
  }

  async discardSession(id: number): Promise<void> {
    this.sessions = this.sessions.filter((s) => s.id !== id);
    this.samples.delete(id);
  }

  async listSessions(from?: string, to?: string, limit = 200): Promise<SessionRow[]> {
    return this.sessions
      .filter((s) => s.duration > 0 && (!from || s.date >= from) && (!to || s.date <= to))
      .sort((a, b) => (a.start_time < b.start_time ? 1 : -1))
      .slice(0, limit)
      .map((s) => ({ ...s }));
  }

  async getSession(id: number): Promise<SessionRow | null> {
    const s = this.sessions.find((x) => x.id === id);
    return s ? { ...s } : null;
  }

  async getSamples(id: number, maxPoints: number): Promise<SampleRow[]> {
    const rows = [...(this.samples.get(id) ?? [])].sort((a, b) => a.timestamp - b.timestamp);
    return downsample(rows, maxPoints);
  }

  async clearAll(): Promise<number> {
    const n = this.sessions.length;
    this.sessions = [];
    this.samples.clear();
    return n;
  }

  async recoverUnfinished(): Promise<number> {
    let fixed = 0;
    for (const s of [...this.sessions.filter((x) => x.duration === 0)]) {
      const rows = this.samples.get(s.id) ?? [];
      if (rows.length < 2) {
        await this.discardSession(s.id);
      } else {
        const ts = rows.map((r) => r.timestamp);
        const span = Math.max(...ts) - Math.min(...ts);
        if (span < 2) {
          await this.discardSession(s.id);
        } else {
          s.duration = Math.round(span);
          s.avg_emg = Math.round((rows.reduce((a, r) => a + r.activity, 0) / rows.length) * 100) / 100;
          s.max_emg = Math.round(Math.max(...rows.map((r) => r.activity)) * 100) / 100;
        }
      }
      fixed += 1;
    }
    return fixed;
  }
}
