/**
 * 홈 위쪽의 3D 기기 그림(HeroDevice)이 쓰는 계산. 화면 코드와 분리해서 시험할 수 있게 했다.
 *
 * 그림은 3D 프로그램에서 미리 뽑아 둔 사진 묶음이다.
 *  - 돌리기 묶음(turn): 기기를 한 바퀴 돌리며 16장(22.5도 간격). 번호가 늘수록 모형이 시계 반대 방향으로 돈다.
 *  - 움직임 묶음(move): 서보가 0°에서 30°까지 움직이는 8장. 보는 각도는 돌리기 0번과 같다.
 */

export const TURN_FRAMES = 16;
export const MOVE_FRAMES = 8;
/** 앱이 다루는 서보 보조 각도의 끝(도). 서버의 모터 범위와 같은 값이다. */
export const MAX_ANGLE = 30;
export const TURN_STEP_DEG = 360 / TURN_FRAMES;
/**
 * 두 사진 사이를 겹쳐서 이어 주는 단계 수(1이면 겹치지 않고 가장 가까운 한 장만 보여 준다).
 * 사진 간격이 이 각도보다 넓으면 겹친 그림이 두 개로 보여서 오히려 어색하므로 겹치지 않는다.
 */
export const BLEND_MAX_STEP_DEG = 10;
export const TURN_BLEND_LEVELS = TURN_STEP_DEG <= BLEND_MAX_STEP_DEG ? 4 : 1;
/**
 * 움직임 사진은 칸마다 보는 각도가 조금씩 달라서(docs/3D_기기_그림_만드는_법.md의 6번) 겹치면 손이 두 개로 보인다.
 * 같은 시점으로 다시 뽑은 뒤에 4로 올린다.
 */
export const MOVE_BLEND_LEVELS = 1;
/** 손가락을 1px 끌 때 돌아가는 각도(도). 화면 폭 하나를 끌면 대략 한 바퀴의 3분의 1이다. */
export const DEG_PER_PX = 0.9;
/** 이 거리보다 적게 움직이고 뗐으면 끌기가 아니라 '누름'으로 본다(px). */
export const TAP_SLOP = 8;
export const TAP_MAX_MS = 600;
/** 동작 미리보기가 한 번 왕복하는 데 걸리는 시간(ms) */
export const MOTION_MS = 1800;

export const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

/** 음수도 안전하게 0 ≤ 결과 < n 으로 */
export const wrapIndex = (i: number, n: number): number => ((i % n) + n) % n;

export const normalizeYaw = (yaw: number): number => ((yaw % 360) + 360) % 360;

/** 서보 각도(도) → 움직임 묶음의 몇 번째 그림인지. 범위를 벗어나거나 숫자가 아니면 0번(휴식). */
export function angleToMoveIndex(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  return Math.round((clamp(angle, 0, MAX_ANGLE) / MAX_ANGLE) * (MOVE_FRAMES - 1));
}

/** 움직임 묶음의 번호 → 그 그림이 나타내는 각도(도) */
export function moveIndexToAngle(index: number): number {
  return Math.round((clamp(index, 0, MOVE_FRAMES - 1) / (MOVE_FRAMES - 1)) * MAX_ANGLE);
}

/** 보는 각도(도) → 돌리기 묶음의 몇 번째 그림인지 */
export function turnIndexFromYaw(yaw: number): number {
  return wrapIndex(Math.round(normalizeYaw(yaw) / TURN_STEP_DEG), TURN_FRAMES);
}

/**
 * 끌기 거리(px)를 보는 각도로 바꾼다. 오른쪽으로 끌면(dx > 0) 모형의 앞면이 오른쪽으로 돌아가고,
 * 이는 그림 번호가 줄어드는 방향이다.
 */
export function yawFromDrag(startYaw: number, dx: number, degPerPx: number = DEG_PER_PX): number {
  return normalizeYaw(startYaw - dx * degPerPx);
}

/** from에서 to까지 가까운 쪽으로 돌 때의 각도 변화(도, −180 초과 ~ 180 이하) */
export function shortestYawDelta(from: number, to: number): number {
  let d = normalizeYaw(to) - normalizeYaw(from);
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

/** 처음과 끝은 천천히, 가운데는 빠르게 */
export const easeInOut = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** 동작 미리보기: 경과 시간 → 서보 위치 비율(0 → 1 → 0). */
export function motionFraction(elapsedMs: number, durationMs: number = MOTION_MS): number {
  const p = clamp(elapsedMs / durationMs, 0, 1);
  const tri = p < 0.5 ? p * 2 : 2 - p * 2;
  return easeInOut(tri);
}

/** 서보 위치 비율(0~1) → 움직임 묶음의 번호 */
export const fractionToMoveIndex = (f: number): number => Math.round(clamp(f, 0, 1) * (MOVE_FRAMES - 1));

/** 보여 줄 사진 두 장과 뒤쪽 사진을 얼마나 겹칠지: a를 깔고 b를 w(0 이상 1 미만)의 진하기로 덮는다 */
export interface Blend {
  a: number;
  b: number;
  w: number;
}

export function blendAt(pos: number, count: number, levels: number, wrap: boolean): Blend {
  const norm = (i: number) => (wrap ? wrapIndex(i, count) : clamp(i, 0, count - 1));
  if (levels <= 1) {
    const i = norm(Math.round(pos));
    return { a: i, b: i, w: 0 };
  }
  let a = Math.floor(pos);
  let q = Math.round((pos - a) * levels);
  if (q >= levels) {
    a += 1;
    q = 0;
  }
  const A = norm(a);
  const B = norm(a + 1);
  return A === B || q === 0 ? { a: A, b: A, w: 0 } : { a: A, b: B, w: q / levels };
}

/** 보는 각도(도) → 돌리기 사진 두 장과 겹침 정도 */
export function turnBlend(yaw: number): Blend {
  return blendAt(normalizeYaw(yaw) / TURN_STEP_DEG, TURN_FRAMES, TURN_BLEND_LEVELS, true);
}

/** 서보 각도(도) → 움직임 사진 두 장과 겹침 정도 */
export function moveBlend(angle: number): Blend {
  const a = Number.isFinite(angle) ? angle : 0;
  return blendAt((clamp(a, 0, MAX_ANGLE) / MAX_ANGLE) * (MOVE_FRAMES - 1), MOVE_FRAMES, MOVE_BLEND_LEVELS, false);
}

/** 움직임 사진 겹침이 나타내는 서보 각도(도) */
export function blendAngle(b: Blend): number {
  return ((b.a + b.w) * MAX_ANGLE) / (MOVE_FRAMES - 1);
}

/** 손을 뗀 순간의 움직임이 끌기였는지 누름이었는지 */
export function isTap(dx: number, dy: number, elapsedMs: number): boolean {
  return Math.hypot(dx, dy) < TAP_SLOP && elapsedMs < TAP_MAX_MS;
}

/** 손을 뗀 뒤 관성: 속도(도/ms)가 시간에 따라 줄어든다. 약 0.3초마다 절반 아래로. */
export function decayVelocity(v: number, dtMs: number): number {
  return v * Math.exp(-dtMs / 325);
}

/** 이 속도(도/ms)보다 느려지면 관성을 멈춘다 */
export const STOP_VELOCITY = 0.01;
