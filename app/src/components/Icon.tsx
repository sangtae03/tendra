import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { ICON_PATHS, type IconName } from './iconPaths';

export type { IconName };

interface Props {
  name: IconName;
  size?: number;
  color: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * 아이콘은 모두 Phosphor(regular 굵기)를 SVG로 그린다. 이름은 iconPaths.ts에 있는 것만 쓸 수 있어서
 * 오타는 타입 검사에서 잡힌다. 아이콘은 장식이라 화면 읽기 프로그램은 건너뛴다(뜻은 옆의 글씨나 라벨이 말한다).
 */
export function Icon({ name, size = 20, color, style }: Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      style={style}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {ICON_PATHS[name].map((d, i) => (
        <Path key={i} d={d} fill={color} />
      ))}
    </Svg>
  );
}
