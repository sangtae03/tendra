import React, { useMemo, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';

import { peakDecimate, runsWhere, toAreaPath, toPath, toScreenPoints, valueToY } from '../logic/chartMath';
import type { GraphPoint } from '../store/DeviceStore';
import { colors, fonts } from '../theme/tokens';

interface Props {
  points: GraphPoint[];
  windowS: number;
  /** 지금 시각(초). 이 값을 기준으로 오른쪽 끝이 정해진다. */
  now: number;
  height?: number;
  accessibilityLabel?: string;
}

/** 세로 눈금(활성도 %). 선과 눈금 글씨가 같은 식(valueToY)으로 자리를 잡는다. */
const Y_TICKS = [0, 50, 100];
/** 왼쪽 눈금 글씨 자리 */
const AXIS_W = 30;
/** 오른쪽 끝의 현재 값 점이 잘리지 않게 비워 두는 자리 */
const END_PAD = 6;
/** 가로 몇 px마다 봉우리 하나를 남길지 */
const BUCKET_PX = 3;

/**
 * 실시간 EMG 선 그래프. 기본 선은 accent(연한 청보라), 강한 수축 구간만 strong(붉은색).
 * 효과 없이 가는 선 하나, 아주 옅은 채움, 가는 눈금선과 눈금 글씨, 오른쪽 끝의 현재 값 점만 그린다.
 * 점이 많으면 줄여서 그린다.
 */
export function EmgChart({ points, windowS, now, height = 140, accessibilityLabel }: Props) {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const plotW = Math.max(0, width - AXIS_W - END_PAD);

  const { line, area, strongPaths, end } = useMemo(() => {
    if (plotW <= 0) return { line: '', area: '', strongPaths: [] as string[], end: null as null | { x: number; y: number; strong: boolean } };
    const screen = peakDecimate(toScreenPoints(points, now, windowS, plotW, height), BUCKET_PX);
    const withLevel = screen.map((p) => ({ ...p, strong: points[p.index].level === 'strong' }));
    const last = withLevel[withLevel.length - 1];
    // 가장 최근 점이 오른쪽 끝(지금)에서 너무 멀면(신호가 끊겼으면) 현재 값 점을 그리지 않는다.
    const fresh = last && last.x >= plotW - (plotW / windowS) * 1.5;
    return {
      line: toPath(screen),
      area: toAreaPath(screen, height),
      strongPaths: runsWhere(withLevel, (p) => p.strong).map((run) => toPath(run)),
      end: fresh ? { x: last.x, y: last.y, strong: last.strong } : null,
    };
  }, [points, now, windowS, plotW, height]);

  return (
    <View onLayout={onLayout} style={{ height }} accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient id="emgFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.accent} stopOpacity={0.14} />
              <Stop offset="1" stopColor={colors.accent} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {Y_TICKS.map((v) => {
            const y = valueToY(v, height);
            return (
              <React.Fragment key={v}>
                <Line x1={AXIS_W} x2={width} y1={y} y2={y} stroke={v === 0 ? colors.cardBorder : colors.grid} strokeWidth={1} />
                <SvgText x={0} y={y + 4} fontSize={12} fontFamily={fonts.regular} fill={colors.textSecondary}>
                  {v}
                </SvgText>
              </React.Fragment>
            );
          })}
          <G x={AXIS_W}>
            {area ? <Path d={area} fill="url(#emgFill)" /> : null}
            {line ? <Path d={line} stroke={colors.accent} strokeWidth={1.5} fill="none" strokeLinejoin="round" strokeLinecap="round" /> : null}
            {strongPaths.map((d, i) =>
              d ? <Path key={i} d={d} stroke={colors.strong} strokeWidth={1.5} fill="none" strokeLinejoin="round" strokeLinecap="round" /> : null,
            )}
            {end ? (
              <Circle cx={end.x} cy={end.y} r={3.5} fill={end.strong ? colors.strong : colors.accent} stroke={colors.card} strokeWidth={2} />
            ) : null}
          </G>
        </Svg>
      ) : null}
    </View>
  );
}
