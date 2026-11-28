/** 화면에 보여 줄 글자 만들기 */
import { parseISODate } from './stats';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** 03:25 또는 1:05:09 (훈련 시간 타이머) */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** 3분 25초, 1시간 5분 (기록 요약) */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s < 60) return `${s}초`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return m > 0 ? `${h}시간 ${m}분` : `${h}시간`;
  return sec > 0 ? `${m}분 ${sec}초` : `${m}분`;
}

/** 좁은 칸용: 1분 넘으면 초를 생략한다. 48분, 1시간 5분 */
export function formatDurationShort(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s < 60) return `${s}초`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return m > 0 ? `${h}시간 ${m}분` : `${h}시간`;
  return `${m}분`;
}

export function weekdayShort(iso: string): string {
  return WEEKDAYS[parseISODate(iso).getDay()];
}

/** 11월 24일 */
export function formatMonthDay(iso: string): string {
  const d = parseISODate(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

/** 11월 24일 (월) */
export function formatDateKo(iso: string): string {
  return `${formatMonthDay(iso)} (${weekdayShort(iso)})`;
}

/** 11월 18일 – 11월 24일 */
export function formatRangeKo(startISO: string, endISO: string): string {
  return `${formatMonthDay(startISO)} – ${formatMonthDay(endISO)}`;
}

/** ISO 시각(2026-11-24T10:30:05)에서 "오전 10:30" */
export function formatTimeKo(isoDateTime: string): string {
  const m = /T(\d{2}):(\d{2})/.exec(isoDateTime);
  if (!m) return '';
  const hour = Number(m[1]);
  const period = hour < 12 ? '오전' : '오후';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${period} ${h12}:${m[2]}`;
}

export const formatPercent = (v: number): string => `${Math.round(v)}%`;
