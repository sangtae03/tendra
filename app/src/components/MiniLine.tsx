import React, { useMemo, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';

import { decimate, toAreaPath, toPath } from '../logic/chartMath';
import { colors } from '../theme/tokens';

interface Props {
  /** 0~100 (%) 값들. 시간 순서대로 */
  values: number[];
  height?: number;
  label?: string;
}

/** 훈련 한 번의 활성도 변화를 보여 주는 작은 선 그래프 */
export function MiniLine({ values, height = 84, label }: Props) {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const { line, area } = useMemo(() => {
    if (width <= 0 || values.length < 2) return { line: '', area: '' };
    const pts = decimate(values, 200).map((v, i, arr) => ({
      x: (i / (arr.length - 1)) * width,
      y: height - 4 - (Math.max(0, Math.min(100, v)) / 100) * (height - 8),
    }));
    return { line: toPath(pts), area: toAreaPath(pts, height) };
  }, [values, width, height]);

  return (
    <View onLayout={onLayout} style={{ height }} accessibilityRole="image" accessibilityLabel={label}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient id="miniFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.accent} stopOpacity={0.2} />
              <Stop offset="1" stopColor={colors.accent} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {[0.5].map((r) => (
            <Line key={r} x1={0} x2={width} y1={height * r} y2={height * r} stroke={colors.grid} strokeWidth={1} />
          ))}
          {area ? <Path d={area} fill="url(#miniFill)" /> : null}
          {line ? <Path d={line} stroke={colors.accent} strokeWidth={1.6} fill="none" strokeLinejoin="round" /> : null}
        </Svg>
      ) : null}
    </View>
  );
}
