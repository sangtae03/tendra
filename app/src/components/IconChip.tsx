import React from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, radius } from '../theme/tokens';
import { Icon, type IconName } from './Icon';

interface Props {
  icon: IconName;
  color: string;
  size?: number;
}

/**
 * 아이콘 타일. 바탕과 테두리는 언제나 중립색이고, 의미(상태)는 아이콘 색으로만 말한다.
 * 색을 옅게 깐 동그라미는 쓰지 않는다.
 */
export function IconChip({ icon, color, size = 40 }: Props) {
  return (
    <View style={[styles.chip, { width: size, height: size, borderRadius: Math.min(radius.inner, size / 3) + 2 }]}>
      <Icon name={icon} size={size * 0.52} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.cardInner,
  },
});
