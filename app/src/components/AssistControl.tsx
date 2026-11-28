import Slider from '@react-native-community/slider';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { text } from '../logic/messages';
import { useStore, useStoreSelector } from '../store/hooks';
import { colors } from '../theme/tokens';
import { AppText } from './AppText';

interface Props {
  /** 연결이 안 돼 있으면 조절할 수 없다 */
  enabled: boolean;
}

/**
 * 보조 강도 슬라이더(0~100%). 움직이는 동안에는 화면의 값만 바뀌고,
 * 손을 뗄 때 한 번만 장치에 보낸다. 중간 값이 모터 명령이 되지 않게 하기 위해서다.
 * 장치가 실제로 적용했다고 알려 준 값으로 확정해서 보여 준다.
 */
export function AssistControl({ enabled }: Props) {
  const store = useStore();
  const applied = useStoreSelector((s) => s.device?.assistLevel ?? 50);
  const applying = useStoreSelector((s) => !!s.busy.assist);
  const [draft, setDraft] = useState<number | null>(null);
  const shown = draft ?? applied;

  const commit = async (value: number) => {
    setDraft(value);
    await store.setAssistLevel(Math.round(value));
    setDraft(null); // 실패하면 장치가 가진 값으로 되돌아간다
  };

  return (
    <View>
      <View style={styles.valueRow}>
        <AppText variant="value">
          {Math.round(shown)}
          <AppText variant="label" color={colors.textSecondary}>
            %
          </AppText>
        </AppText>
        <AppText variant="label" color={applying ? colors.accent : colors.textSecondary}>
          {applying ? text.assistApplying : text.assistHint}
        </AppText>
      </View>
      <Slider
        style={styles.slider}
        minimumValue={0}
        maximumValue={100}
        step={1}
        value={shown}
        disabled={!enabled}
        onValueChange={(v) => setDraft(v)}
        onSlidingComplete={(v) => void commit(v)}
        minimumTrackTintColor={colors.accent}
        maximumTrackTintColor={colors.cardBorder}
        thumbTintColor={colors.textPrimary}
        accessibilityLabel="보조 강도"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(shown) }}
      />
      <View style={styles.scale}>
        <AppText variant="axis" color={colors.textSecondary}>
          0%
        </AppText>
        <AppText variant="axis" color={colors.textSecondary}>
          100%
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  valueRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 },
  slider: { height: 44, marginHorizontal: -6 },
  scale: { flexDirection: 'row', justifyContent: 'space-between' },
});
