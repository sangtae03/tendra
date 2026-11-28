import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, space } from '../theme/tokens';
import { AppText } from './AppText';

interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** 상태를 보여 주는 얇은 테두리 색. 카드 전체를 칠하지 않고 테두리만 바꾼다. */
  borderColor?: string;
}

/** 카드. 그림자나 그라데이션 없이, 배경과 거의 같은 색에 얇은 테두리 1px로만 구분한다. */
export function Card({ children, style, onPress, accessibilityLabel, borderColor }: CardProps) {
  const base = [styles.card, borderColor ? { borderColor } : null, style];
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [base, pressed && styles.pressed]}
      >
        {children}
      </Pressable>
    );
  }
  return (
    <View style={base} accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  );
}

interface HeaderProps {
  title: string;
  right?: React.ReactNode;
}

/** 카드 제목. 값보다 눈에 띄지 않게 보조색 작은 글씨로 쓴다. */
export function CardHeader({ title, right }: HeaderProps) {
  return (
    <View style={styles.header}>
      <AppText variant="cardTitle" color={colors.textSecondary} style={styles.headerTitle}>
        {title}
      </AppText>
      {right}
    </View>
  );
}

/** 카드 안에서 항목을 나누는 가는 선. 상자 안에 상자를 또 넣지 않기 위해 쓴다. */
export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.divider, style]} />;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    padding: space.card,
  },
  pressed: { opacity: 0.85 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  headerTitle: { flex: 1 },
  divider: { height: 1, backgroundColor: colors.cardBorder },
});
