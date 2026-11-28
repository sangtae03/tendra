import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import appJson from '../../app.json';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { AssistControl } from '../components/AssistControl';
import { Card, CardHeader } from '../components/Card';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Field } from '../components/Field';
import { Icon } from '../components/Icon';
import { errorText, motorLabel, text } from '../logic/messages';
import { connectionView, latencyLabel, motorStyle, motorView } from '../logic/view';
import { validateHost, validatePort, type AppMode } from '../services/settings';
import { useStore, useStoreSelector } from '../store/hooks';
import { colors, radius, sizes, space } from '../theme/tokens';

/** 설정: 기기 연결, EMG 보정, 모터 설정, 기타 */
export function SettingsScreen() {
  const store = useStore();
  const insets = useSafeAreaInsets();
  const settings = useStoreSelector((s) => s.settings);
  const kind = useStoreSelector((s) => s.kind);
  const connection = useStoreSelector((s) => s.connection);
  const device = useStoreSelector((s) => s.device);
  const busy = useStoreSelector((s) => s.busy);
  const sensorFault = useStoreSelector((s) => s.sensorFault);

  const [formMode, setFormMode] = useState<AppMode>(settings.mode);
  const [host, setHost] = useState(settings.host);
  const [port, setPort] = useState(String(settings.port));
  const [hostError, setHostError] = useState<string | null>(null);
  const [portError, setPortError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    setFormMode(settings.mode);
    setHost(settings.host);
    setPort(String(settings.port));
  }, [settings.mode, settings.host, settings.port]);

  const view = connectionView(kind, connection);
  const online = kind === 'demo' || connection.status === 'connected';
  const motor = motorView(kind, connection, device);
  const mStyle = motorStyle[motor.state];
  const training = !!device?.training.active;
  const cal = device?.calibration;
  const measuring = cal?.phase ?? null;
  const modeLabel = settings.mode === 'demo' ? text.demoMode : '장치 연결';

  const chooseMode = (mode: AppMode) => {
    setFormMode(mode);
    setHostError(null);
    setPortError(null);
    if (mode === 'demo' && settings.mode !== 'demo') void store.applySettings({ mode: 'demo' });
  };

  const connect = async () => {
    const okHost = validateHost(host);
    const okPort = validatePort(port) !== null;
    setHostError(okHost ? null : errorText.badHost);
    setPortError(okPort ? null : '포트는 1~65535 사이 숫자여야 합니다.');
    if (!okHost || !okPort) return;
    await store.applySettings({ mode: 'device', host, port: validatePort(port) ?? 8000 });
  };

  const clearData = async () => {
    setConfirmClear(false);
    const res = await store.clearData();
    setNote(res.ok ? `기록 ${res.deleted}개를 지웠습니다.` : res.message ?? '기록을 지우지 못했습니다.');
  };

  const seed = async () => {
    const n = await store.seedSampleData();
    setNote(`예시 기록 ${n}개를 채웠습니다. 기록 탭에서 확인하세요.`);
  };

  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 12 }]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <AppText variant="screenTitle" accessibilityRole="header">
        설정
      </AppText>

      {/* 기기 연결 */}
      <Card>
        <CardHeader title="기기 연결" />
        <View style={styles.segment}>
          <SegmentButton label="데모 모드" selected={formMode === 'demo'} onPress={() => chooseMode('demo')} />
          <SegmentButton label="장치 연결" selected={formMode === 'device'} onPress={() => chooseMode('device')} />
        </View>

        <View style={styles.statusRow}>
          <View style={[styles.dot, { backgroundColor: view.color }]} />
          <View style={styles.flex1}>
            <AppText variant="status" color={view.color}>
              {view.label}
            </AppText>
            <AppText variant="label" color={colors.textSecondary}>
              현재: {modeLabel}
              {kind === 'remote' && connection.status === 'connected' ? ` · 응답 ${latencyLabel(connection.latencyMs)}` : ''}
            </AppText>
          </View>
        </View>
        {kind === 'remote' && connection.error ? (
          <AppText variant="label" color={colors.danger} style={styles.errorLine}>
            {connection.error}
          </AppText>
        ) : null}

        {formMode === 'demo' ? (
          <AppText variant="body" color={colors.textSecondary} style={styles.help}>
            장치 없이 앱 안의 가상 신호로 모든 기능을 시험합니다. 기록은 이 휴대폰에만 저장됩니다.
          </AppText>
        ) : (
          <View style={styles.form}>
            <Field label="Raspberry Pi IP 주소" value={host} onChangeText={setHost} placeholder="예: 192.168.0.10" keyboardType="numbers-and-punctuation" error={hostError} />
            <Field label="포트" value={port} onChangeText={setPort} placeholder="8000" keyboardType="number-pad" error={portError} maxLength={5} />
            <View style={styles.buttonRow}>
              <AppButton label="연결" icon="plugs-connected" onPress={() => void connect()} loading={connection.status === 'connecting'} style={styles.flex1} />
              <AppButton
                label="재연결"
                icon="arrows-clockwise"
                variant="outline"
                disabled={settings.mode !== 'device'}
                onPress={() => void store.reconnect()}
                style={styles.flex1}
              />
            </View>
            <AppButton
              label="연결 해제"
              icon="plugs"
              variant="ghost"
              compact
              disabled={settings.mode !== 'device' || connection.status === 'disconnected'}
              onPress={() => void store.disconnect()}
            />
            <AppText variant="label" color={colors.textSecondary}>
              휴대폰과 Raspberry Pi가 같은 Wi-Fi에 있어야 합니다. 연결이 끊기면 장치가 모터를 정지합니다.
            </AppText>
          </View>
        )}
      </Card>

      {/* EMG 보정 */}
      <Card>
        <CardHeader
          title="EMG 보정"
          right={
            <AppText variant="status" color={cal?.calibrated ? colors.connected : colors.textSecondary}>
              {cal?.calibrated ? '보정됨' : '보정 필요'}
            </AppText>
          }
        />
        <AppText variant="body" color={colors.textSecondary}>
          측정 팔에 센서를 붙인 채로 두 가지를 한 번씩 측정하면, 내 근육에 맞는 기준이 저장됩니다.
        </AppText>
        {cal ? (
          <View style={styles.calValues}>
            <CalValue label="휴식 기준" value={cal.restMeasured ? cal.restLevel.toFixed(0) : '—'} />
            <View style={styles.vDivider} />
            <CalValue label="수축 기준" value={cal.contractMeasured ? cal.contractLevel.toFixed(0) : '—'} />
          </View>
        ) : null}

        {measuring ? (
          <View style={styles.progressBox}>
            <AppText variant="status" color={colors.accent}>
              {measuring === 'rest' ? '힘을 완전히 빼고 가만히 계세요…' : '측정 팔 손목에 최대한 힘을 주고 유지하세요…'}
            </AppText>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.round((cal?.progress ?? 0) * 100)}%` }]} />
            </View>
            <AppButton label="측정 취소" variant="ghost" compact onPress={() => void store.calibrate('cancel')} />
          </View>
        ) : (
          <View style={styles.steps}>
            <StepRow n={1} text="측정 팔에 힘을 완전히 빼고 3초 기다립니다.">
              <AppButton label="휴식 상태 측정" icon="pause-circle" variant="outline" compact disabled={!online || training} onPress={() => void store.calibrate('rest')} />
            </StepRow>
            <StepRow n={2} text="측정 팔 손목에 최대한 힘을 주고 3초 유지합니다.">
              <AppButton label="근육 수축 측정" icon="lightning" variant="outline" compact disabled={!online || training} onPress={() => void store.calibrate('contract')} />
            </StepRow>
            {training ? (
              <AppText variant="label" color={colors.textSecondary}>
                훈련 중에는 보정할 수 없습니다. 먼저 훈련을 끝내세요.
              </AppText>
            ) : null}
          </View>
        )}
      </Card>

      {/* 모터 설정 */}
      <Card>
        <CardHeader title="모터 설정" />
        <AssistControl enabled={online} />
        <View style={styles.motorState}>
          <Icon name={mStyle.icon} size={22} color={mStyle.color} />
          <View style={styles.flex1}>
            <AppText variant="label" color={colors.textSecondary}>
              모터 작동 상태
            </AppText>
            <AppText variant="status" color={mStyle.color}>
              {motorLabel[motor.state]}
              {motor.reason ? ` · ${motor.reason}` : ''}
            </AppText>
          </View>
        </View>
        <AppButton
          label={text.motorStop}
          icon="stop-circle"
          variant="dangerOutline"
          loading={!!busy.stop}
          disabled={!online}
          onPress={() => void store.emergencyStop()}
          accessibilityHint="모터를 바로 멈추고 진행 중인 훈련을 끝냅니다"
        />
      </Card>

      {/* 데모 전용 시험 */}
      {kind === 'demo' ? (
        <Card>
          <CardHeader title="데모 시험" />
          <AppButton label="예시 기록 채우기" icon="calendar-blank" variant="outline" disabled={training} onPress={() => void seed()} />
          <View style={styles.switchRow}>
            <View style={styles.flex1}>
              <AppText variant="status">센서 분리 시험</AppText>
              <AppText variant="label" color={colors.textSecondary}>
                켜면 센서가 빠진 것처럼 동작합니다. 훈련 중이라면 모터가 멈추는지 확인할 수 있습니다.
              </AppText>
            </View>
            <Switch
              value={sensorFault}
              onValueChange={(v) => store.setSensorFault(v)}
              trackColor={{ false: colors.cardBorder, true: colors.accent }}
              thumbColor={colors.textPrimary}
              accessibilityLabel="센서 분리 시험"
            />
          </View>
        </Card>
      ) : null}

      {/* 기타 */}
      <Card>
        <CardHeader title="기타" />
        <View style={styles.infoRow}>
          <AppText variant="body" color={colors.textSecondary}>
            앱 버전
          </AppText>
          <AppText variant="body">{appJson.expo.version}</AppText>
        </View>
        <AppButton
          label="데이터 초기화"
          icon="trash"
          variant="dangerOutline"
          disabled={training}
          onPress={() => setConfirmClear(true)}
          style={styles.clearButton}
        />
        {note ? (
          <AppText variant="label" color={colors.accent} style={styles.errorLine}>
            {note}
          </AppText>
        ) : null}
      </Card>

      <View style={styles.disclaimer}>
        <Icon name="info" size={18} color={colors.textSecondary} />
        <AppText variant="label" color={colors.textSecondary} style={styles.flex1}>
          이 앱은 대학 플랫폼 수업용 프로토타입입니다. 의료 효과가 검증된 제품이 아니며, 시연은 사람에게 힘을 가하지 않는 모형 손목으로 진행하세요.
        </AppText>
      </View>

      <ConfirmDialog
        visible={confirmClear}
        title="기록을 모두 지울까요?"
        message={`현재 모드(${modeLabel})에 저장된 훈련 기록만 지웁니다. 되돌릴 수 없습니다.`}
        confirmLabel="모두 지우기"
        destructive
        onConfirm={() => void clearData()}
        onCancel={() => setConfirmClear(false)}
      />
    </ScrollView>
  );
}

function SegmentButton({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.segmentButton, selected && styles.segmentOn]}
    >
      <AppText variant="tab" color={selected ? colors.textPrimary : colors.textSecondary}>
        {label}
      </AppText>
    </Pressable>
  );
}

function CalValue({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.calValue}>
      <AppText variant="label" color={colors.textSecondary}>
        {label}
      </AppText>
      <AppText variant="valueSmall">{value}</AppText>
    </View>
  );
}

function StepRow({ n, text: body, children }: { n: number; text: string; children: React.ReactNode }) {
  return (
    <View style={styles.step}>
      <View style={styles.stepHead}>
        <View style={styles.stepNo}>
          <AppText variant="label" color={colors.accent}>
            {n}
          </AppText>
        </View>
        <AppText variant="body" style={styles.flex1}>
          {body}
        </AppText>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.screen, paddingBottom: 32, gap: space.gap },
  flex1: { flex: 1 },
  segment: { flexDirection: 'row', backgroundColor: colors.cardInner, borderRadius: radius.inner, padding: 4, marginBottom: 14 },
  segmentButton: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.inner - 4 },
  segmentOn: { backgroundColor: colors.cardBorder },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  errorLine: { marginTop: 8 },
  help: { marginTop: 12 },
  form: { gap: 12, marginTop: 14 },
  buttonRow: { flexDirection: 'row', gap: 10 },
  // 안쪽 상자 대신 위아래 가는 선과 세로 선으로 나눈다
  calValues: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.cardBorder,
  },
  calValue: { flex: 1, gap: 2, paddingHorizontal: 4 },
  vDivider: { width: 1, alignSelf: 'stretch', backgroundColor: colors.cardBorder, marginHorizontal: 12 },
  steps: { gap: 14, marginTop: 14 },
  step: { gap: 10 },
  stepHead: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  stepNo: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  progressBox: { gap: 12, marginTop: 14 },
  track: { height: 8, backgroundColor: colors.cardInner, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: colors.accent, borderRadius: 4 },
  motorState: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 14 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14, minHeight: sizes.touch },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  clearButton: { marginTop: 12 },
  disclaimer: { flexDirection: 'row', gap: 8, paddingHorizontal: 4, alignItems: 'flex-start' },
});
