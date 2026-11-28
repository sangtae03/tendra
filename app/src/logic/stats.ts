/** 날짜 계산과 기록 집계. 서버의 db.py weekly_summary와 같은 결과를 낸다. */
import type { DaySummary, SessionRow, WeekSummary } from './types';

const pad = (n: number): string => String(n).padStart(2, '0');

/** 장치(휴대폰) 현지 날짜를 YYYY-MM-DD로 */
export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 현지 시각을 2026-11-24T10:30:05 형식으로 (서버의 start_time과 같은 모양) */
export function toLocalISODateTime(d: Date): string {
  return `${toISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso: string, n: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

export const todayISO = (now: Date = new Date()): string => toISODate(now);

/** 오늘을 마지막 날로 하는 최근 7일의 첫날 */
export const defaultWeekStart = (today: string): string => addDays(today, -6);

const round1 = (v: number): number => Math.round(v * 10) / 10;

export function emptyDay(date: string): DaySummary {
  return {
    date,
    sessions: 0,
    duration: 0,
    movement_count: 0,
    avg_emg: 0,
    max_emg: 0,
    avg_assist_level: 0,
  };
}

/** 같은 날 훈련들을 합친다. 평균은 훈련 시간으로 가중한다. */
export function summarizeDay(date: string, sessions: SessionRow[]): DaySummary {
  const done = sessions.filter((s) => s.duration > 0);
  if (done.length === 0) return emptyDay(date);
  const duration = done.reduce((a, s) => a + s.duration, 0);
  const wEmg = done.reduce((a, s) => a + s.avg_emg * s.duration, 0);
  const wAssist = done.reduce((a, s) => a + s.assist_level * s.duration, 0);
  return {
    date,
    sessions: done.length,
    duration,
    movement_count: done.reduce((a, s) => a + s.movement_count, 0),
    avg_emg: round1(wEmg / duration),
    max_emg: round1(Math.max(...done.map((s) => s.max_emg))),
    avg_assist_level: round1(wAssist / duration),
  };
}

/** start부터 7일(start~start+6)의 하루별 합계와 전체 평균 */
export function summarizeWeek(sessions: SessionRow[], start: string): WeekSummary {
  const days: DaySummary[] = [];
  for (let i = 0; i < 7; i += 1) {
    const date = addDays(start, i);
    days.push(summarizeDay(date, sessions.filter((s) => s.date === date)));
  }
  const used = days.filter((d) => d.sessions > 0);
  const duration = used.reduce((a, d) => a + d.duration, 0);
  const wEmg = used.reduce((a, d) => a + d.avg_emg * d.duration, 0);
  const wAssist = used.reduce((a, d) => a + d.avg_assist_level * d.duration, 0);
  return {
    start,
    end: addDays(start, 6),
    days,
    totals: {
      sessions: used.reduce((a, d) => a + d.sessions, 0),
      duration,
      movement_count: used.reduce((a, d) => a + d.movement_count, 0),
      avg_emg: duration ? round1(wEmg / duration) : 0,
      max_emg: round1(Math.max(0, ...used.map((d) => d.max_emg))),
      avg_assist_level: duration ? round1(wAssist / duration) : 0,
    },
  };
}

/** 날짜별로 묶는다. 최신 날짜가 먼저 오도록 정렬한 [날짜, 그날 훈련들(최신순)] 목록 */
export function groupByDate(sessions: SessionRow[]): Array<[string, SessionRow[]]> {
  const map = new Map<string, SessionRow[]>();
  for (const s of sessions) {
    if (s.duration <= 0) continue;
    const list = map.get(s.date) ?? [];
    list.push(s);
    map.set(s.date, list);
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([date, list]) => [date, list.sort((x, y) => (x.start_time < y.start_time ? 1 : -1))]);
}
