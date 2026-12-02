import {
  angleToMoveIndex,
  blendAngle,
  blendAt,
  decayVelocity,
  fractionToMoveIndex,
  isTap,
  MAX_ANGLE,
  motionFraction,
  MOVE_BLEND_LEVELS,
  moveBlend,
  moveIndexToAngle,
  MOVE_FRAMES,
  normalizeYaw,
  shortestYawDelta,
  TURN_FRAMES,
  turnBlend,
  turnIndexFromYaw,
  wrapIndex,
  yawFromDrag,
} from '../hero';

describe('서보 각도 ↔ 움직임 그림 번호', () => {
  test('끝점은 첫 그림과 마지막 그림', () => {
    expect(angleToMoveIndex(0)).toBe(0);
    expect(angleToMoveIndex(MAX_ANGLE)).toBe(MOVE_FRAMES - 1);
  });

  test('범위를 벗어나거나 숫자가 아니면 안전한 값', () => {
    expect(angleToMoveIndex(-12)).toBe(0);
    expect(angleToMoveIndex(90)).toBe(MOVE_FRAMES - 1);
    expect(angleToMoveIndex(NaN)).toBe(0);
    expect(angleToMoveIndex(Infinity)).toBe(0);
  });

  test('각도가 늘면 번호는 줄지 않는다', () => {
    let prev = -1;
    for (let a = 0; a <= MAX_ANGLE; a += 0.5) {
      const i = angleToMoveIndex(a);
      expect(i).toBeGreaterThanOrEqual(prev);
      prev = i;
    }
  });

  test('번호 → 각도는 0과 30을 정확히 지나고 다시 번호로 돌아온다', () => {
    expect(moveIndexToAngle(0)).toBe(0);
    expect(moveIndexToAngle(MOVE_FRAMES - 1)).toBe(MAX_ANGLE);
    for (let i = 0; i < MOVE_FRAMES; i++) expect(angleToMoveIndex(moveIndexToAngle(i))).toBe(i);
  });
});

describe('보는 각도 ↔ 돌리기 그림 번호', () => {
  test('0도는 0번, 22.5도마다 1씩 늘고 한 바퀴를 돌면 0번으로', () => {
    expect(turnIndexFromYaw(0)).toBe(0);
    expect(turnIndexFromYaw(22.5)).toBe(1);
    expect(turnIndexFromYaw(180)).toBe(8);
    expect(turnIndexFromYaw(337.5)).toBe(15);
    expect(turnIndexFromYaw(360)).toBe(0);
    expect(turnIndexFromYaw(359.9)).toBe(0);
  });

  test('음수 각도도 같은 위치를 가리킨다', () => {
    expect(turnIndexFromYaw(-22.5)).toBe(15);
    expect(turnIndexFromYaw(-360)).toBe(0);
    expect(turnIndexFromYaw(720 + 45)).toBe(2);
  });

  test('번호는 언제나 0~15', () => {
    for (let y = -800; y <= 800; y += 7.3) {
      const i = turnIndexFromYaw(y);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(TURN_FRAMES);
    }
  });

  test('wrapIndex / normalizeYaw', () => {
    expect(wrapIndex(-1, 16)).toBe(15);
    expect(wrapIndex(16, 16)).toBe(0);
    expect(normalizeYaw(-90)).toBe(270);
    expect(normalizeYaw(450)).toBe(90);
  });
});

describe('끌기', () => {
  test('오른쪽으로 끌면 번호가 줄어드는 방향(시계 방향 회전)', () => {
    const yaw = yawFromDrag(0, 30); // 오른쪽 30px
    expect(yaw).toBeGreaterThan(180); // 0에서 줄었으니 360 쪽으로 감긴 값
    expect(turnIndexFromYaw(yaw)).toBeGreaterThan(8);
  });

  test('왼쪽으로 끌면 번호가 는다', () => {
    const yaw = yawFromDrag(0, -30);
    expect(yaw).toBeGreaterThan(0);
    expect(yaw).toBeLessThan(180);
    expect(turnIndexFromYaw(yaw)).toBeGreaterThanOrEqual(1);
  });

  test('끌기를 이어서 하면 처음 위치 기준으로 계산된다(누적 오차 없음)', () => {
    const start = 100;
    expect(yawFromDrag(start, 50)).toBeCloseTo(55, 5); // 100 − 50 × 0.9
    expect(yawFromDrag(start, 0)).toBe(100);
  });

  test('누름과 끌기를 가른다', () => {
    expect(isTap(2, 3, 120)).toBe(true);
    expect(isTap(20, 0, 120)).toBe(false);
    expect(isTap(0, 30, 120)).toBe(false);
    expect(isTap(1, 1, 2000)).toBe(false); // 오래 누르고 있었으면 누름이 아니다
  });
});

describe('가까운 쪽으로 돌기', () => {
  test('0으로 돌아갈 때 짧은 쪽을 고른다', () => {
    expect(shortestYawDelta(350, 0)).toBe(10);
    expect(shortestYawDelta(10, 0)).toBe(-10);
    expect(shortestYawDelta(90, 0)).toBe(-90);
    expect(shortestYawDelta(270, 0)).toBe(90);
  });

  test('정반대(180도)는 한쪽으로 정해진다', () => {
    expect(Math.abs(shortestYawDelta(180, 0))).toBe(180);
    expect(shortestYawDelta(0, 0)).toBe(0);
  });
});

describe('동작 미리보기 곡선', () => {
  test('처음과 끝은 0, 가운데는 1', () => {
    expect(motionFraction(0)).toBe(0);
    expect(motionFraction(900)).toBeCloseTo(1, 5);
    expect(motionFraction(1800)).toBeCloseTo(0, 5);
    expect(motionFraction(99999)).toBeCloseTo(0, 5);
  });

  test('올라갔다가 내려온다', () => {
    let prev = 0;
    for (let t = 0; t <= 900; t += 50) {
      const f = motionFraction(t);
      expect(f).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = f;
    }
    for (let t = 900; t <= 1800; t += 50) {
      const f = motionFraction(t);
      expect(f).toBeLessThanOrEqual(prev + 1e-9);
      prev = f;
    }
  });

  test('거치는 그림 번호가 0 → 7 → 0이고 건너뛰는 번호가 크지 않다', () => {
    const seen: number[] = [];
    for (let t = 0; t <= 1800; t += 16) seen.push(fractionToMoveIndex(motionFraction(t)));
    expect(seen[0]).toBe(0);
    expect(Math.max(...seen)).toBe(MOVE_FRAMES - 1);
    expect(seen[seen.length - 1]).toBe(0);
    for (let i = 1; i < seen.length; i++) expect(Math.abs(seen[i] - seen[i - 1])).toBeLessThanOrEqual(1);
  });
});

describe('관성', () => {
  test('시간이 지날수록 느려지고 방향은 그대로', () => {
    const v1 = decayVelocity(0.5, 100);
    const v2 = decayVelocity(v1, 100);
    expect(v1).toBeLessThan(0.5);
    expect(v2).toBeLessThan(v1);
    expect(decayVelocity(-0.5, 100)).toBeLessThan(0);
  });

  test('1초 뒤에는 거의 멈춘다', () => {
    expect(Math.abs(decayVelocity(1, 1000))).toBeLessThan(0.05);
  });
});

describe('사진 사이 겹치기', () => {
  test('겹치지 않는 설정(levels 1)이면 가장 가까운 한 장만', () => {
    expect(blendAt(2.4, 16, 1, true)).toEqual({ a: 2, b: 2, w: 0 });
    expect(blendAt(2.6, 16, 1, true)).toEqual({ a: 3, b: 3, w: 0 });
    expect(blendAt(15.6, 16, 1, true)).toEqual({ a: 0, b: 0, w: 0 });
  });

  test('겹치는 설정(levels 4)이면 두 장과 1/4 단위의 진하기', () => {
    expect(blendAt(5, 48, 4, true)).toEqual({ a: 5, b: 5, w: 0 });
    expect(blendAt(5.5, 48, 4, true)).toEqual({ a: 5, b: 6, w: 0.5 });
    expect(blendAt(5.26, 48, 4, true)).toEqual({ a: 5, b: 6, w: 0.25 });
  });

  test('한 바퀴의 끝에서 처음으로 이어진다', () => {
    expect(blendAt(47.5, 48, 4, true)).toEqual({ a: 47, b: 0, w: 0.5 });
    // 반올림해서 다음 사진에 도달하면 번호가 하나 올라가고 진하기는 0
    expect(blendAt(47.9, 48, 4, true)).toEqual({ a: 0, b: 0, w: 0 });
    expect(blendAt(-0.4, 48, 4, true).a).toBe(47);
  });

  test('끝이 이어지지 않는 묶음(움직임)은 마지막 사진에서 멈춘다', () => {
    expect(blendAt(7, 8, 4, false)).toEqual({ a: 7, b: 7, w: 0 });
    expect(blendAt(6.9, 8, 4, false)).toEqual({ a: 7, b: 7, w: 0 });
    expect(blendAt(-1, 8, 4, false)).toEqual({ a: 0, b: 0, w: 0 });
  });

  test('돌리기: 지금 사진 수에서는 겹치지 않고 항상 올바른 범위', () => {
    for (let y = -400; y <= 800; y += 3.7) {
      const b = turnBlend(y);
      expect(b.a).toBeGreaterThanOrEqual(0);
      expect(b.a).toBeLessThan(TURN_FRAMES);
      expect(b.b).toBeGreaterThanOrEqual(0);
      expect(b.b).toBeLessThan(TURN_FRAMES);
      expect(b.w).toBeGreaterThanOrEqual(0);
      expect(b.w).toBeLessThan(1);
    }
    expect(turnBlend(0)).toEqual({ a: 0, b: 0, w: 0 });
  });

  test('움직임: 0°와 30°는 첫 사진과 마지막 사진', () => {
    expect(moveBlend(0)).toEqual({ a: 0, b: 0, w: 0 });
    expect(moveBlend(MAX_ANGLE)).toEqual({ a: MOVE_FRAMES - 1, b: MOVE_FRAMES - 1, w: 0 });
    expect(moveBlend(NaN)).toEqual({ a: 0, b: 0, w: 0 });
    expect(moveBlend(99)).toEqual({ a: MOVE_FRAMES - 1, b: MOVE_FRAMES - 1, w: 0 });
  });

  test('움직임: 사진이 나타내는 각도가 실제 각도와 사진 간격의 절반(겹치면 1/8) 안에서 맞고 줄지 않는다', () => {
    let prev = -1;
    const step = MAX_ANGLE / (MOVE_FRAMES - 1);
    const tol = step / (2 * MOVE_BLEND_LEVELS) + 1e-9;
    for (let a = 0; a <= MAX_ANGLE; a += 0.25) {
      const got = blendAngle(moveBlend(a));
      expect(Math.abs(got - a)).toBeLessThanOrEqual(tol);
      expect(got).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = got;
    }
  });
});
