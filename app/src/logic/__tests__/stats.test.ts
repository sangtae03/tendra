import { formatClock, formatDateKo, formatDuration, formatDurationShort, formatRangeKo, formatTimeKo, weekdayShort } from '../format';
import { addDays, defaultWeekStart, groupByDate, summarizeWeek, toISODate, toLocalISODateTime } from '../stats';
import type { SessionRow } from '../types';

const row = (id: number, date: string, hour: number, duration: number, moves: number, avg: number, max: number, assist: number): SessionRow => ({
  id,
  date,
  start_time: `${date}T${String(hour).padStart(2, '0')}:00:00`,
  duration,
  movement_count: moves,
  avg_emg: avg,
  max_emg: max,
  assist_level: assist,
});

describe('날짜 계산', () => {
  test('addDays는 월·연 경계를 넘는다', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-11-24', -6)).toBe('2026-11-18');
  });
  test('최근 7일의 첫날은 오늘 - 6일', () => {
    expect(defaultWeekStart('2026-11-24')).toBe('2026-11-18');
  });
  test('현지 날짜·시각 문자열', () => {
    const d = new Date(2026, 10, 24, 9, 5, 7);
    expect(toISODate(d)).toBe('2026-11-24');
    expect(toLocalISODateTime(d)).toBe('2026-11-24T09:05:07');
  });
});

describe('주간 요약 (서버 test_db.py와 같은 기대값)', () => {
  const sessions = [
    row(1, '2026-11-18', 9, 100, 10, 40, 80, 50),
    row(2, '2026-11-18', 15, 300, 20, 60, 95, 70),
    row(3, '2026-11-20', 9, 60, 4, 10, 30, 30),
    row(4, '2026-11-30', 9, 60, 99, 99, 99, 99), // 범위 밖
  ];

  test('7일을 채우고 훈련 시간으로 가중 평균', () => {
    const week = summarizeWeek(sessions, '2026-11-18');
    expect(week.start).toBe('2026-11-18');
    expect(week.end).toBe('2026-11-24');
    expect(week.days).toHaveLength(7);
    const d18 = week.days[0];
    expect(d18.sessions).toBe(2);
    expect(d18.movement_count).toBe(30);
    expect(d18.duration).toBe(400);
    expect(d18.avg_emg).toBe(55);
    expect(d18.avg_assist_level).toBe(65);
    expect(d18.max_emg).toBe(95);
    expect(week.days[1].movement_count).toBe(0);
    expect(week.totals.movement_count).toBe(34);
    expect(week.totals.sessions).toBe(3);
    expect(week.totals.duration).toBe(460);
    expect(week.totals.max_emg).toBe(95);
  });

  test('기록이 없으면 모두 0', () => {
    const week = summarizeWeek([], '2026-11-18');
    expect(week.totals.movement_count).toBe(0);
    expect(week.totals.avg_emg).toBe(0);
    expect(week.totals.max_emg).toBe(0);
  });

  test('진행 중(duration 0) 훈련은 제외', () => {
    const week = summarizeWeek([row(9, '2026-11-18', 9, 0, 5, 0, 0, 50)], '2026-11-18');
    expect(week.totals.sessions).toBe(0);
  });
});

describe('날짜별 묶기', () => {
  test('최신 날짜가 먼저, 같은 날은 최신 훈련이 먼저', () => {
    const grouped = groupByDate([
      row(1, '2026-11-20', 9, 60, 1, 1, 1, 1),
      row(2, '2026-11-22', 8, 60, 1, 1, 1, 1),
      row(3, '2026-11-22', 15, 60, 1, 1, 1, 1),
      row(4, '2026-11-21', 8, 0, 1, 1, 1, 1), // 진행 중은 제외
    ]);
    expect(grouped.map(([d]) => d)).toEqual(['2026-11-22', '2026-11-20']);
    expect(grouped[0][1].map((s) => s.id)).toEqual([3, 2]);
  });
});

describe('글자 만들기', () => {
  test('타이머', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(205)).toBe('03:25');
    expect(formatClock(3909)).toBe('1:05:09');
    expect(formatClock(-5)).toBe('00:00');
  });
  test('시간 길이', () => {
    expect(formatDuration(45)).toBe('45초');
    expect(formatDuration(205)).toBe('3분 25초');
    expect(formatDuration(180)).toBe('3분');
    expect(formatDuration(3900)).toBe('1시간 5분');
    expect(formatDuration(3600)).toBe('1시간');
  });
  test('좁은 칸용 시간은 1분 넘으면 초를 생략', () => {
    expect(formatDurationShort(45)).toBe('45초');
    expect(formatDurationShort(2884)).toBe('48분');
    expect(formatDurationShort(3900)).toBe('1시간 5분');
    expect(formatDurationShort(7200)).toBe('2시간');
  });
  test('날짜와 요일', () => {
    expect(weekdayShort('2026-11-24')).toBe('화');
    expect(formatDateKo('2026-11-24')).toBe('11월 24일 (화)');
    expect(formatRangeKo('2026-11-18', '2026-11-24')).toBe('11월 18일 – 11월 24일');
  });
  test('오전/오후', () => {
    expect(formatTimeKo('2026-11-24T10:30:05')).toBe('오전 10:30');
    expect(formatTimeKo('2026-11-24T00:05:00')).toBe('오전 12:05');
    expect(formatTimeKo('2026-11-24T12:00:00')).toBe('오후 12:00');
    expect(formatTimeKo('2026-11-24T16:30:00')).toBe('오후 4:30');
    expect(formatTimeKo('이상한 값')).toBe('');
  });
});
