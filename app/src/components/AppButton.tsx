import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, sizes } from '../theme/tokens';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export type ButtonVariant = 'primary' | 'danger' | 'dangerOutline' | 'outline' | 'ghost';

interface Props {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  /** 요청을 보내고 응답을 기다리는 중 */
  loading?: boolean;
  disabled?: boolean;
  /** 작은 버튼. 높이는 터치 영역 최소 크기(48)를 지킨다. */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}

const palette: Record<ButtonVariant, { bg: string; border: string; text: string }> = {
  primary: { bg: colors.primaryButton, border: colors.primaryButton, text: colors.textPrimary },
  danger: { bg: colors.danger, border: colors.danger, text: colors.textPrimary },
  dangerOutline: { bg: 'transparent', border: colors.danger, text: colors.danger },
  outline: { bg: 'transparent', border: colors.cardBorder, text: colors.textPrimary },
  ghost: { bg: colors.cardInner, border: colors.cardInner, text: colors.textPrimary },
};

/** 상태(보통 / 눌림 / 요청 중 / 비활성)를 모두 가진 버튼 */
export function AppButton({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  compact = false,
  style,
  accessibilityHint,
}: Props) {
  const p = palette[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      onPress={inactive ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        compact ? styles.compact : styles.regular,
        { backgroundColor: p.bg, borderColor: p.border },
        pressed && !inactive && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <View style={styles.row}>
        {loading ? (
          <ActivityIndicator size="small" color={p.text} />
        ) : icon ? (
          <Icon name={icon} size={compact ? 18 : 20} color={p.text} />
        ) : null}
        <AppText variant="button" color={p.text} numberOfLines={1} style={compact && styles.compactText}>
          {label}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.button, borderWidth: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16 },
  regular: { height: sizes.button },
  compact: { height: sizes.touch, paddingHorizontal: 14 },
  compactText: { fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pressed: { opacity: 0.82 },
  disabled: { opacity: 0.4 },
});
