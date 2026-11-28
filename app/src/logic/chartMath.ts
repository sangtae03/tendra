/** 그래프 좌표 계산. 그리기(SVG)와 분리해 두어서 숫자만 따로 시험할 수 있다. */

export interface XY {
  x: number;
  y: number;
}

const f = (n: number): string => (Math.round(n * 10) / 10).toString();

/** 점들을 이은 SVG 경로 문자열. 점이 하나뿐이면 빈 문자열 */
export function toPath(points: XY[]): string {
  if (points.length < 2) return '';
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${f(p.x)} ${f(p.y)}`).join(' ');
}

/** 선 아래를 채우는 닫힌 경로 */
export function toAreaPath(points: XY[], baseY: number): string {
  if (points.length < 2) return '';
  const line = toPath(points);
  const last = points[points.length - 1];
  const first = points[0];
  return `${line} L${f(last.x)} ${f(baseY)} L${f(first.x)} ${f(baseY)} Z`;
}

/** 점이 max개를 넘으면 일정 간격으로 줄인다. 마지막 점은 항상 남긴다. */
export function decimate<T>(items: T[], max: number): T[] {
  if (items.length <= max || max < 2) return items;
  const stride = Math.ceil(items.length / max);
  const out: T[] = [];
  for (let i = 0; i < items.length; i += stride) out.push(items[i]);
  if (out[out.length - 1] !== items[items.length - 1]) out.push(items[items.length - 1]);
  return out;
}

/**
 * 가로로 bucketPx 칸마다 가장 위쪽(값이 가장 큰) 점 하나만 남긴다. 오실로스코프의 "피크 검출"과 같다.
 * 일정 간격으로 솎아내면 신호 주기와 엇물려 선이 무작위로 들쭉날쭉해지는데, 이 방식은 봉우리를 그대로 남기면서
 * 선을 깔끔하게 만든다. 값을 평균내거나 깎지 않는다. 가장 최근 점은 항상 남긴다.
 * 점들은 x가 커지는 순서여야 한다.
 */
export function peakDecimate<T extends XY>(points: T[], bucketPx = 3): T[] {
  if (points.length < 3 || bucketPx <= 0) return points;
  const out: T[] = [];
  let bucket = Number.NaN;
  let best: T | null = null;
  for (const p of points) {
    const b = Math.floor(p.x / bucketPx);
    if (b !== bucket) {
      if (best) out.push(best);
      bucket = b;
      best = p;
    } else if (best && p.y < best.y) {
      best = p;
    }
  }
  if (best) out.push(best);
  const last = points[points.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

export interface TimedValue {
  t: number;
  v: number;
}

/**
 * 값(0~yMax)을 세로 좌표로. 위쪽이 큰 값이다. 범위 밖의 값은 끝에 붙인다.
 * 그래프의 선과 눈금 글씨가 같은 식을 쓰도록 한 곳에 둔다.
 */
export function valueToY(value: number, height: number, yMax = 110, pad = 4): number {
  const clamped = Math.max(0, Math.min(yMax, value));
  return height - pad - (clamped / yMax) * (height - 2 * pad);
}

/** 시간 창(windowS초)에 맞춰 점들을 화면 좌표로 바꾼다. 창 밖의 점은 버린다. */
export function toScreenPoints(
  points: TimedValue[],
  now: number,
  windowS: number,
  width: number,
  height: number,
  yMax = 110,
  pad = 4,
): Array<XY & { index: number }> {
  const start = now - windowS;
  const out: Array<XY & { index: number }> = [];
  points.forEach((p, index) => {
    if (p.t < start || p.t > now + 0.5) return;
    const x = ((p.t - start) / windowS) * width;
    out.push({ x, y: valueToY(p.v, height, yMax, pad), index });
  });
  return out;
}

/** 같은 조건(예: 강한 수축)이 이어지는 구간들. 앞뒤 한 점씩 붙여서 선이 끊겨 보이지 않게 한다. */
export function runsWhere<T>(items: T[], test: (item: T) => boolean): T[][] {
  const runs: T[][] = [];
  let current: T[] = [];
  items.forEach((item, i) => {
    if (test(item)) {
      if (current.length === 0 && i > 0) current.push(items[i - 1]);
      current.push(item);
    } else if (current.length > 0) {
      current.push(item);
      runs.push(current);
      current = [];
    }
  });
  if (current.length > 0) runs.push(current);
  return runs;
}

/** 축 최대값: steps로 나누어떨어지는 값으로 올림. 최소 steps */
export function niceMax(max: number, steps = 4): number {
  if (!Number.isFinite(max) || max <= 0) return steps;
  return Math.max(steps, Math.ceil(max / steps) * steps);
}

/** 반원 게이지의 진행 호. 왼쪽 끝에서 오른쪽으로 p(0~1)만큼. p=0이면 빈 문자열 */
export function gaugeArc(cx: number, cy: number, r: number, p: number): string {
  const clamped = Math.max(0, Math.min(1, p));
  if (clamped <= 0.001) return '';
  const angle = Math.PI * (1 - clamped);
  const x = cx + r * Math.cos(angle);
  const y = cy - r * Math.sin(angle);
  return `M${f(cx - r)} ${f(cy)} A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y)}`;
}

/** 반원 게이지의 바탕 호 */
export function gaugeTrack(cx: number, cy: number, r: number): string {
  return `M${f(cx - r)} ${f(cy)} A${f(r)} ${f(r)} 0 0 1 ${f(cx + r)} ${f(cy)}`;
}
