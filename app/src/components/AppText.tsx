import React from 'react';
import { Text, type TextProps } from 'react-native';

import { colors, typeScale, type TextVariant } from '../theme/tokens';

interface Props extends TextProps {
  variant?: TextVariant;
  color?: string;
}

/** 모든 글자는 이 컴포넌트로 쓴다. 글꼴·크기·색이 토큰에서만 정해지도록 하기 위해서다. */
export function AppText({ variant = 'body', color = colors.textPrimary, style, ...rest }: Props) {
  return <Text maxFontSizeMultiplier={1.3} {...rest} style={[typeScale[variant], { color }, style]} />;
}
