import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, space } from '../theme/tokens';
import { AppButton } from './AppButton';
import { AppText } from './AppText';

interface Props {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** 되돌릴 수 없는 일이면 true. 확인 버튼이 빨간색이 된다. */
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = '취소',
  destructive,
  onConfirm,
  onCancel,
}: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <Pressable style={styles.overlay} onPress={onCancel} accessibilityLabel="닫기">
        <Pressable style={styles.box} onPress={() => undefined} accessibilityViewIsModal>
          <AppText variant="valueSmall">{title}</AppText>
          <AppText variant="body" color={colors.textSecondary} style={styles.message}>
            {message}
          </AppText>
          <View style={styles.actions}>
            <AppButton label={cancelLabel} onPress={onCancel} variant="outline" compact style={styles.action} />
            <AppButton
              label={confirmLabel}
              onPress={onConfirm}
              variant={destructive ? 'danger' : 'primary'}
              compact
              style={styles.action}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: space.screen },
  box: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    padding: 20,
    gap: 8,
  },
  message: { marginBottom: 12 },
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1 },
});
