import React from 'react';
import Svg, { Circle, G, Path } from 'react-native-svg';

import { colors } from '../theme/tokens';

interface Props {
  size?: number;
}

/**
 * Tendra 로고. T 글자 하나에 움직임을 담았다.
 * 줄기(힘줄)와 왼쪽 팔은 그대로 있고, 오른쪽 팔이 가운데 축(서보)에서 30° 들린다.
 * 흐릿한 막대는 원래 위치(0°), 가는 호는 움직인 각도다. 앱 아이콘(assets/icon.png)과 같은 모양이다.
 */
export function Logo({ size = 30 }: Props) {
  const px = 50;
  const py = 35;
  const L = 28;
  const rad = (30 * Math.PI) / 180;
  const tipX = px + L * Math.cos(rad);
  const tipY = py - L * Math.sin(rad);
  const R = L + 6;
  const arcEndX = px + R * Math.cos(rad);
  const arcEndY = py - R * Math.sin(rad);
  return (
    <Svg
      width={size}
      height={size}
      viewBox="8 8 84 84"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <G fill="none" strokeLinecap="round" strokeLinejoin="round">
        <Path d={`M${px - L} ${py} L${px} ${py} L${px} 79`} stroke={colors.accent} strokeWidth={10} />
        <Path d={`M${px} ${py} L${px + L} ${py}`} stroke={colors.accent} strokeOpacity={0.28} strokeWidth={10} />
        <Path
          d={`M${px + R} ${py} A${R} ${R} 0 0 0 ${arcEndX} ${arcEndY}`}
          stroke={colors.textPrimary}
          strokeOpacity={0.55}
          strokeWidth={2.6}
        />
        <Path d={`M${px} ${py} L${tipX} ${tipY}`} stroke={colors.textPrimary} strokeWidth={10} />
      </G>
      <Circle cx={px} cy={py} r={3.6} fill={colors.background} />
    </Svg>
  );
}
