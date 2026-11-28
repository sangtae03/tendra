import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, sizes } from '../theme/tokens';
import { AppText } from './AppText';

interface Props<K extends string> {
  tabs: Array<{ key: K; label: string }>;
  active: K;
  onChange: (key: K) => void;
}

/** 글자 탭. 활성 탭은 accent 색이고 아래에 밑줄이 붙는다. (참고 이미지 1의 Program / Outcome Measures) */
export function UnderlineTabs<K extends string>({ tabs, active, onChange }: Props<K>) {
  return (
    <View style={styles.row} accessibilityRole="tablist">
      {tabs.map((t) => {
        const on = t.key === active;
        return (
          <Pressable
            key={t.key}
            onPress={() => onChange(t.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.tab, on && styles.tabOn]}
          >
            <AppText variant="tab" color={on ? colors.accent : colors.textSecondary}>
              {t.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.cardBorder },
  tab: { flex: 1, minHeight: sizes.touch, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1 },
  tabOn: { borderBottomColor: colors.accent },
});
