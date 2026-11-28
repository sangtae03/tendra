import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { gaugeArc, gaugeTrack } from '../logic/chartMath';
import { colors } from '../theme/tokens';
import { AppText } from './AppText';

interface Props {
  /** 0~100 (%) */
  value: number;
  color: string;
  /** false면 값 대신 '—'를 보여 준다 (연결 안 됨 등) */
  active?: boolean;
}

const W = 132;
const H = 74;
const CX = W / 2;
const CY = 66;
const R = 56;
const STROKE = 6;

/** 반원 게이지. 가는 호 하나가 활성도만큼 차오르고, 색은 근육 상태를 따른다. */
export function ActivityGauge({ value, color, active = true }: Props) {
  const v = active ? Math.max(0, Math.min(100, value)) : 0;
  const arc = gaugeArc(CX, CY, R, v / 100);
  return (
    <View
      style={styles.wrap}
      accessibilityRole="progressbar"
      accessibilityLabel={`근육 활성도 ${active ? Math.round(v) : 0}퍼센트`}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v) }}
    >
      <Svg width={W} height={H}>
        <Path d={gaugeTrack(CX, CY, R)} stroke={colors.cardBorder} strokeWidth={STROKE} fill="none" strokeLinecap="round" />
        {arc ? <Path d={arc} stroke={color} strokeWidth={STROKE} fill="none" strokeLinecap="round" /> : null}
      </Svg>
      <View style={styles.center} pointerEvents="none">
        <AppText variant="value">
          {active ? Math.round(v) : '—'}
          {active ? (
            <AppText variant="label" color={colors.textSecondary}>
              %
            </AppText>
          ) : null}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: W, height: H, alignSelf: 'center' },
  center: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
});
