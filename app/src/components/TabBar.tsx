import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, sizes } from '../theme/tokens';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export type TabKey = 'home' | 'history' | 'settings';

const TABS: Array<{ key: TabKey; label: string; icon: IconName }> = [
  { key: 'home', label: '홈', icon: 'pulse' },
  { key: 'history', label: '기록', icon: 'chart-line' },
  { key: 'settings', label: '설정', icon: 'gear' },
];

/** 하단 탭 3개. 선택된 탭은 accent 색과 한 단계 굵은 글씨로만 표시한다. */
export function TabBar({ active, onChange }: { active: TabKey; onChange: (key: TabKey) => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]} accessibilityRole="tablist">
      {TABS.map((tab) => {
        const on = tab.key === active;
        const color = on ? colors.accent : colors.textSecondary;
        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: on }}
            style={styles.item}
          >
            <Icon name={tab.icon} size={22} color={color} />
            <AppText variant="label" color={color} style={[styles.label, { fontFamily: on ? fonts.semibold : fonts.medium }]}>
              {tab.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.cardBorder,
    paddingTop: 6,
  },
  item: { flex: 1, minHeight: sizes.touch, alignItems: 'center', justifyContent: 'center', gap: 3 },
  label: { fontSize: 12, lineHeight: 16 },
});
