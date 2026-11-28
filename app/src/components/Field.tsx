import React, { useState } from 'react';
import { StyleSheet, TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { colors, fonts, radius, sizes } from '../theme/tokens';
import { AppText } from './AppText';

interface Props {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  error?: string | null;
  editable?: boolean;
  maxLength?: number;
}

/** 어두운 입력창. 선택하면 테두리가 accent 색으로 바뀌고, 오류가 있으면 빨간 테두리와 문구가 나온다. */
export function Field({ label, value, onChangeText, placeholder, keyboardType, error, editable = true, maxLength }: Props) {
  const [focused, setFocused] = useState(false);
  const border = error ? colors.danger : focused ? colors.accent : colors.cardBorder;
  return (
    <View style={styles.wrap}>
      <AppText variant="label" color={colors.textSecondary}>
        {label}
      </AppText>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textSecondary}
        keyboardType={keyboardType}
        editable={editable}
        maxLength={maxLength}
        autoCapitalize="none"
        autoCorrect={false}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        accessibilityLabel={label}
        style={[styles.input, { borderColor: border }, !editable && styles.disabled]}
      />
      {error ? (
        <AppText variant="label" color={colors.danger}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  input: {
    height: sizes.touch,
    backgroundColor: colors.cardInner,
    borderRadius: radius.inner,
    borderWidth: 1,
    paddingHorizontal: 14,
    color: colors.textPrimary,
    fontFamily: fonts.regular,
    fontSize: 16,
  },
  disabled: { opacity: 0.5 },
});
