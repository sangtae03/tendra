import React, { useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';

import { niceMax } from '../logic/chartMath';
import { weekdayShort } from '../logic/format';
import type { DaySummary } from '../logic/types';
import { colors, fonts } from '../theme/tokens';
import { AppText } from './AppText';

interface Props {
  days: DaySummary[];
  /** 활성도 막대를 함께 그린다(이중 축). false면 동작 횟수만. */
  showActivity?: boolean;
  height?: number;
}

const LEFT = 32;
const RIGHT = 42;
const TOP = 10;
const BOTTOM = 24;

/** 최근 7일 막대그래프. 왼쪽 축은 동작 횟수, 오른쪽 축은 평균 활성도(%). (참고 이미지 1의 이중 축 그래프) */
export function WeekBars({ days, showActivity = true, height = 200 }: Props) {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const maxCount = useMemo(() => niceMax(Math.max(0, ...days.map((d) => d.movement_count))), [days]);

  const plotW = Math.max(0, width - LEFT - RIGHT);
  const plotH = height - TOP - BOTTOM;
  const groupW = plotW / Math.max(1, days.length);
  const barW = Math.min(showActivity ? 11 : 18, groupW * 0.3);
  const total = days.reduce((a, d) => a + d.movement_count, 0);
  const label = `최근 7일 동작 횟수 합계 ${total}회`;

  return (
    <View>
      <View onLayout={onLayout} style={{ height }} accessibilityRole="image" accessibilityLabel={label}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            {[0, 1, 2, 3, 4].map((i) => {
              const y = TOP + plotH - (plotH * i) / 4;
              return (
                <React.Fragment key={i}>
                  <Line x1={LEFT} x2={LEFT + plotW} y1={y} y2={y} stroke={colors.grid} strokeWidth={1} strokeDasharray={i === 0 ? undefined : '3 4'} />
                  <SvgText x={LEFT - 6} y={y + 4} fontSize={12} fontFamily={fonts.regular} fill={colors.textSecondary} textAnchor="end">
                    {Math.round((maxCount * i) / 4)}
                  </SvgText>
                  {showActivity ? (
                    <SvgText x={LEFT + plotW + 6} y={y + 4} fontSize={12} fontFamily={fonts.regular} fill={colors.textSecondary} textAnchor="start">
                      {i * 25}%
                    </SvgText>
                  ) : null}
                </React.Fragment>
              );
            })}
            {days.map((d, i) => {
              const cx = LEFT + groupW * i + groupW / 2;
              const countH = (Math.min(d.movement_count, maxCount) / maxCount) * plotH;
              const actH = (Math.min(d.avg_emg, 100) / 100) * plotH;
              const countX = showActivity ? cx - barW - 1.5 : cx - barW / 2;
              return (
                <React.Fragment key={d.date}>
                  {countH > 0 ? <Rect x={countX} y={TOP + plotH - countH} width={barW} height={countH} rx={3} fill={colors.accent} /> : null}
                  {showActivity && actH > 0 ? <Rect x={cx + 1.5} y={TOP + plotH - actH} width={barW} height={actH} rx={3} fill={colors.connected} /> : null}
                  <SvgText x={cx} y={height - 5} fontSize={12} fontFamily={fonts.regular} fill={colors.textSecondary} textAnchor="middle">
                    {weekdayShort(d.date)}
                  </SvgText>
                </React.Fragment>
              );
            })}
          </Svg>
        ) : null}
      </View>
      <View style={styles.legend}>
        <LegendItem color={colors.accent} text="동작 횟수" />
        {showActivity ? <LegendItem color={colors.connected} text="평균 활성도" /> : null}
      </View>
    </View>
  );
}

function LegendItem({ color, text }: { color: string; text: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.swatch, { backgroundColor: color }]} />
      <AppText variant="label" color={colors.textSecondary}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 18, marginTop: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
});
