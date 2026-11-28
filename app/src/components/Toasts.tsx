import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStore, useStoreSelector } from '../store/hooks';
import { colors, radius } from '../theme/tokens';
import { AppText } from './AppText';
import { Icon } from './Icon';

const levelColor = { info: colors.connected, warn: colors.accent, error: colors.danger } as const;
const levelIcon = { info: 'check-circle', warn: 'warning', error: 'warning' } as const;

/** 화면 위쪽에 잠깐 뜨는 알림. 누르면 바로 닫힌다. 색만으로 구분하지 않고 아이콘을 함께 쓴다. */
export function Toasts() {
  const store = useStore();
  const toasts = useStoreSelector((s) => s.toasts);
  const insets = useSafeAreaInsets();
  if (toasts.length === 0) return null;
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + 8 }]}>
      {toasts.map((t) => (
        <Pressable
          key={t.id}
          onPress={() => store.dismissToast(t.id)}
          accessibilityRole="alert"
          accessibilityLabel={t.message}
          style={[styles.toast, { borderColor: levelColor[t.level] }]}
        >
          <Icon name={levelIcon[t.level]} size={20} color={levelColor[t.level]} />
          <AppText variant="body" style={styles.message}>
            {t.message}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, gap: 8, zIndex: 50 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.cardInner,
    borderRadius: radius.inner,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  message: { flex: 1 },
});
