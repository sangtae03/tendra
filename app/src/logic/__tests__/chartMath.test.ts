import {
  decimate,
  gaugeArc,
  niceMax,
  peakDecimate,
  runsWhere,
  toAreaPath,
  toPath,
  toScreenPoints,
  valueToY,
} from '../chartMath';

describe('경로 만들기', () => {
  test('점을 이어 M/L 경로로', () => {
    expect(toPath([{ x: 0, y: 10 }, { x: 5.55, y: 20 }])).toBe('M0 10 L5.6 20');
  });
  test('점이 2개보다 적으면 빈 문자열', () => {
    expect(toPath([])).toBe('');
    expect(toPath([{ x: 1, y: 1 }])).toBe('');
    expect(toAreaPath([{ x: 1, y: 1 }], 50)).toBe('');
  });
  test('면 경로는 바닥으로 내려와 닫힌다', () => {
    expect(toAreaPath([{ x: 0, y: 10 }, { x: 10, y: 5 }], 40)).toBe('M0 10 L10 5 L10 40 L0 40 Z');
  });
});

describe('점 줄이기', () => {
  test('개수가 적으면 그대로', () => {
    const a = [1, 2, 3];
    expect(decimate(a, 10)).toBe(a);
  });
  test('많으면 줄이고 마지막 점은 남긴다', () => {
    const a = Array.from({ length: 1000 }, (_, i) => i);
    const d = decimate(a, 200);
    expect(d.length).toBeLessThanOrEqual(201);
    expect(d[0]).toBe(0);
    expect(d[d.length - 1]).toBe(999);
  });
});

describe('시간 → 화면 좌표', () => {
  test('창의 왼쪽 끝이 0, 오른쪽 끝(지금)이 width', () => {
    const pts = toScreenPoints(
      [{ t: 92, v: 0 }, { t: 96, v: 55 }, { t: 100, v: 110 }],
      100,
      8,
      200,
      100,
      110,
      0,
    );
    expect(pts.map((p) => Math.round(p.x))).toEqual([0, 100, 200]);
    expect(pts.map((p) => Math.round(p.y))).toEqual([100, 50, 0]);
  });
  test('창 밖의 점은 버린다', () => {
    const pts = toScreenPoints([{ t: 50, v: 10 }, { t: 99, v: 10 }], 100, 8, 200, 100);
    expect(pts).toHaveLength(1);
    expect(pts[0].index).toBe(1);
  });
  test('값이 범위를 벗어나면 위·아래 끝에 붙인다', () => {
    const pts = toScreenPoints([{ t: 99, v: 999 }, { t: 99.5, v: -5 }], 100, 8, 100, 100, 110, 4);
    expect(pts[0].y).toBe(4);
    expect(pts[1].y).toBe(96);
  });
});

describe('피크 검출 솎아내기', () => {
  const pt = (x: number, y: number) => ({ x, y });
  test('칸마다 가장 위쪽(y가 가장 작은) 점을 남긴다', () => {
    // 3px 칸: [0,1,2] [3,4,5] [6,7]
    const pts = [pt(0, 50), pt(1, 10), pt(2, 40), pt(3, 30), pt(4, 35), pt(5, 20), pt(6, 90), pt(7, 80)];
    const out = peakDecimate(pts, 3);
    expect(out.map((p) => p.y)).toEqual([10, 20, 80]);
  });
  test('봉우리 높이를 깎지 않는다 (가장 높은 점이 반드시 남는다)', () => {
    const pts = Array.from({ length: 200 }, (_, i) => pt(i * 0.5, i === 137 ? 3 : 60 + (i % 7)));
    const out = peakDecimate(pts, 3);
    expect(Math.min(...out.map((p) => p.y))).toBe(3);
    expect(out.length).toBeLessThan(pts.length / 4);
  });
  test('가장 최근 점은 항상 남고, 순서는 유지된다', () => {
    const pts = [pt(0, 5), pt(1, 9), pt(2, 7), pt(2.5, 8)];
    const out = peakDecimate(pts, 3);
    expect(out[out.length - 1]).toBe(pts[3]);
    expect(out.map((p) => p.x)).toEqual([...out.map((p) => p.x)].sort((a, b) => a - b));
  });
  test('점이 적으면 그대로 돌려준다', () => {
    const pts = [pt(0, 1), pt(1, 2)];
    expect(peakDecimate(pts, 3)).toBe(pts);
  });
});

describe('값 → 세로 좌표', () => {
  test('0은 아래쪽 여백 위, yMax는 위쪽 여백 아래', () => {
    expect(valueToY(0, 100, 110, 4)).toBe(96);
    expect(valueToY(110, 100, 110, 4)).toBe(4);
    expect(valueToY(55, 100, 110, 0)).toBe(50);
  });
  test('범위를 벗어난 값은 끝에 붙인다', () => {
    expect(valueToY(-20, 100, 110, 4)).toBe(96);
    expect(valueToY(500, 100, 110, 4)).toBe(4);
  });
  test('toScreenPoints의 y와 같은 식이다 (눈금과 선이 어긋나지 않는다)', () => {
    const [p] = toScreenPoints([{ t: 99.9, v: 37 }], 100, 8, 100, 140);
    expect(p.y).toBe(valueToY(37, 140));
  });
});

describe('이어지는 구간', () => {
  test('조건이 참인 구간을 앞뒤 한 점씩 붙여 돌려준다', () => {
    const items = [0, 0, 1, 1, 0, 0, 1];
    const runs = runsWhere(items.map((v, i) => ({ v, i })), (x) => x.v === 1);
    expect(runs.map((r) => r.map((x) => x.i))).toEqual([[1, 2, 3, 4], [5, 6]]);
  });
  test('조건이 한 번도 안 맞으면 빈 목록', () => {
    expect(runsWhere([0, 0], (x) => x === 1)).toEqual([]);
  });
});

describe('축 최대값', () => {
  test('4로 나누어떨어지게 올림', () => {
    expect(niceMax(0)).toBe(4);
    expect(niceMax(3)).toBe(4);
    expect(niceMax(5)).toBe(8);
    expect(niceMax(30)).toBe(32);
    expect(niceMax(40)).toBe(40);
    expect(niceMax(NaN)).toBe(4);
  });
});

describe('반원 게이지', () => {
  test('0이면 호가 없고 100%면 오른쪽 끝까지', () => {
    expect(gaugeArc(70, 70, 56, 0)).toBe('');
    expect(gaugeArc(70, 70, 56, 1)).toBe('M14 70 A56 56 0 0 1 126 70');
  });
  test('50%면 꼭대기', () => {
    expect(gaugeArc(70, 70, 56, 0.5)).toBe('M14 70 A56 56 0 0 1 70 14');
  });
  test('범위를 벗어난 값은 자른다', () => {
    expect(gaugeArc(70, 70, 56, 5)).toBe(gaugeArc(70, 70, 56, 1));
    expect(gaugeArc(70, 70, 56, -2)).toBe('');
  });
});
