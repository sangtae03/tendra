import { addDays } from '../../logic/stats';
import type { SampleRow } from '../../logic/types';
import { mulberry32 } from '../../logic/scenario';
import type { Repository } from './Repository';

/**
 * 데모용 예시 기록을 만든다. 오늘을 제외한 최근 6일에 하루 0~2번씩, 모두 가상 값이다.
 * 같은 날짜에는 항상 같은 값이 나오도록 날짜로 난수 시드를 정한다.
 */
export async function seedSampleSessions(repo: Repository, today: string): Promise<number> {
  let created = 0;
  for (let back = 6; back >= 1; back -= 1) {
    const date = addDays(today, -back);
    const seed = Number(date.replace(/-/g, ''));
    const rng = mulberry32(seed);
    const count = back % 3 === 0 ? 0 : rng() < 0.5 ? 1 : 2; // 하루쯤은 쉬는 날
    for (let i = 0; i < count; i += 1) {
      const hour = i === 0 ? 9 : 16;
      const startISO = `${date}T${String(hour).padStart(2, '0')}:${rng() < 0.5 ? '00' : '30'}:00`;
      const duration = Math.round(180 + rng() * 420); // 3~10분
      const assist = 40 + Math.round(rng() * 8) * 5; // 40~80%
      const movement = Math.round(duration / 14 + rng() * 6);
      const id = await repo.createSession(startISO, assist);
      const base = Date.parse(startISO) / 1000;
      const rows: SampleRow[] = [];
      let sum = 0;
      let max = 0;
      const points = 60;
      for (let k = 0; k < points; k += 1) {
        const burst = Math.max(0, Math.sin((k / points) * Math.PI * 2 * (movement / 4)));
        const activity = Math.min(100, 8 + burst * (45 + rng() * 40));
        sum += activity;
        max = Math.max(max, activity);
        rows.push({
          timestamp: base + (k / points) * duration,
          emg_value: Math.round(activity * 3.1 * 10) / 10,
          activity: Math.round(activity * 10) / 10,
          motor_state: activity >= 25 ? 'assisting' : 'standby',
        });
      }
      await repo.addSamples(id, rows);
      await repo.finishSession(id, {
        duration,
        movementCount: movement,
        avgEmg: sum / points,
        maxEmg: max,
        assistLevel: assist,
      });
      created += 1;
    }
  }
  return created;
}
