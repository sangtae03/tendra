import React, { useRef } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActivityGauge } from '../components/ActivityGauge';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { AssistControl } from '../components/AssistControl';
import { Card, CardHeader } from '../components/Card';
import { EmgChart } from '../components/EmgChart';
import { HeroDevice, type HeroHandle } from '../components/HeroDevice';
import { MOVE_SOURCES } from '../components/heroFrames';
import { Icon } from '../components/Icon';
import { IconButton } from '../components/IconButton';
import { IconChip } from '../components/IconChip';
import { Logo } from '../components/Logo';
import { formatClock } from '../logic/format';
import { MAX_ANGLE } from '../logic/hero';
import { levelLabel, motorLabel, text } from '../logic/messages';
import { connectionView, latencyLabel, levelColor, motorStyle, motorView } from '../logic/view';
import { GRAPH_WINDOW_S } from '../store/DeviceStore';
import { useStore, useStoreSelector } from '../store/hooks';
import { colors, radius, space } from '../theme/tokens';

const BAR_HEIGHT = 84;

/** 상태 점. 색만으로 뜻을 말하지 않도록 언제나 옆에 글씨가 함께 있다. */
function Dot({ color }: { color: string }) {
  return <View style={[styles.dot, { backgroundColor: color }]} />;
}

/** 홈: 실시간 EMG 모니터링 */
export function HomeScreen({ onOpenSettings }: { onOpenSettings: () => void }) {
  const store = useStore();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const heroWidth = Math.min(windowWidth, 520);
  const hero = useRef<HeroHandle>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const device = useStoreSelector((s) => s.device);
  const graph = useStoreSelector((s) => s.graph);
  const connection = useStoreSelector((s) => s.connection);
  const kind = useStoreSelector((s) => s.kind);
  const busy = useStoreSelector((s) => s.busy);

  const view = connectionView(kind, connection);
  const motor = motorView(kind, connection, device);
  const mStyle = motorStyle[motor.state];
  const online = kind === 'demo' || connection.status === 'connected';
  // 연결이 끊기면 장치가 훈련을 끝내고 모터를 정지한다. 마지막으로 받은 값이 남아 있어도 훈련 중으로 보여 주지 않는다.
  const training = online && !!device?.training.active;
  const calibrating = !!device?.calibration.phase;
  const signalBad = online && device?.signal === 'invalid';
  const needCalibration = online && !!device && !device.calibration.calibrated;
  const activity = online && device ? device.activity : 0;
  const level = online && device ? device.level : 'rest';
  const motorAngle = online && device ? device.motorAngle : 0;
  const now = Date.now() / 1000;

  // 동작 미리보기 그림을 누르면 위의 3D 그림이 그 자세로 움직인다. 화면 아래에서 눌렀을 때 보이도록 맨 위로 올린다.
  const preview = (deg: number) => {
    scroll.current?.scrollTo({ y: 0, animated: true });
    hero.current?.previewAngle(deg);
  };

  // 보정 카드의 내용
  const cal = (() => {
    if (!online || !device) return { title: text.calibrationTitle, hint: text.calibrationOffline, color: colors.textSecondary, border: undefined };
    if (calibrating) return { title: text.calibrationBusy, hint: text.calibrationBusyHint, color: colors.accent, border: undefined };
    if (needCalibration) return { title: text.notCalibrated, hint: '휴식과 수축을 한 번씩 측정하면 활성도가 정확해집니다', color: colors.accent, border: colors.accent };
    return { title: text.calibrationDone, hint: text.calibrationDoneHint, color: colors.connected, border: undefined };
  })();

  return (
    <View style={styles.root}>
      <ScrollView
        ref={scroll}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: BAR_HEIGHT + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* 위쪽: 로고와 기기 이름(가운데, 굵게), 그 아래 연결 상태. 장치 설정 버튼은 오른쪽 끝에 따로 둔다. */}
        <View style={styles.headerBlock}>
          <View style={styles.titleRow}>
            <Logo size={34} />
            <AppText
              variant="heroTitle"
              accessibilityRole="header"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={styles.titleText}
            >
              {text.deviceName}
            </AppText>
            <View style={styles.titleSide}>
              <IconButton icon="sliders-horizontal" label="장치 설정" onPress={onOpenSettings} />
            </View>
          </View>
          <View style={styles.statusRow}>
            <Dot color={view.color} />
            <AppText variant="status" color={view.color}>
              {view.label}
            </AppText>
            <AppText variant="label" color={colors.textSecondary} numberOfLines={1} style={styles.statusCaption}>
              {view.caption}
              {kind === 'remote' && online ? ` · 응답 ${latencyLabel(connection.latencyMs)}` : ''}
            </AppText>
          </View>
          {kind === 'remote' ? (
            <View style={styles.connectRow}>
              {connection.status === 'connected' ? (
                <AppButton label="연결 해제" icon="plugs" variant="outline" compact onPress={() => void store.disconnect()} />
              ) : (
                <AppButton
                  label="연결"
                  icon="plugs-connected"
                  variant="primary"
                  compact
                  loading={connection.status === 'connecting'}
                  onPress={() => void store.reconnect()}
                />
              )}
            </View>
          ) : null}
        </View>

        {/* 3D 기기: 평소엔 실제 서보 각도를 따라 움직이고, 끌면 돌려 보고, 누르면 동작을 보여 준다 */}
        <View style={styles.hero}>
          <HeroDevice ref={hero} angle={motorAngle} width={heroWidth} />
        </View>

        {/* 알림 카드: 연결 끊김, 센서 문제 */}
        {kind === 'remote' && !online ? (
          <Card borderColor={colors.danger} style={styles.notice}>
            <Icon name="warning" size={22} color={colors.danger} />
            <View style={styles.noticeText}>
              <AppText variant="status" color={colors.danger}>
                {connection.status === 'connecting' ? '장치에 연결하는 중입니다' : '장치와 연결되어 있지 않습니다'}
              </AppText>
              <AppText variant="label" color={colors.textSecondary}>
                {connection.error ?? '설정에서 장치 IP 주소를 확인하세요.'} 연결이 끊기면 장치가 모터를 정지합니다.
              </AppText>
            </View>
          </Card>
        ) : null}
        {signalBad ? (
          <Card borderColor={colors.danger} style={styles.notice}>
            <Icon name="warning" size={22} color={colors.danger} />
            <View style={styles.noticeText}>
              <AppText variant="status" color={colors.danger}>
                {text.noSignal}
              </AppText>
              <AppText variant="label" color={colors.textSecondary}>
                센서 연결을 확인하세요. 모터는 휴식 위치로 돌아가 멈춥니다.
              </AppText>
            </View>
          </Card>
        ) : null}

        {/* 실시간 EMG 그래프: 화면에서 가장 큰 카드 */}
        <Card>
          <CardHeader title={text.emgTitle} />
          <EmgChart
            points={graph}
            now={now}
            windowS={GRAPH_WINDOW_S}
            height={168}
            accessibilityLabel={`최근 ${GRAPH_WINDOW_S}초 근전도 신호. 현재 ${levelLabel[level]}, 활성도 ${Math.round(activity)}퍼센트`}
          />
          <AppText variant="label" color={colors.textSecondary} style={styles.chartCaption}>
            {text.emgCaption}
          </AppText>
        </Card>

        {/* 근육 활성도 / 모터 상태 */}
        <View style={styles.twoCol}>
          <Card style={styles.col}>
            <CardHeader title={text.activityTitle} />
            <ActivityGauge value={activity} color={levelColor(level)} active={online} />
            <View style={styles.levelRow}>
              {online ? <Dot color={levelColor(level)} /> : null}
              <AppText variant="status" color={online ? levelColor(level) : colors.textSecondary}>
                {online ? levelLabel[level] : '—'}
              </AppText>
            </View>
          </Card>
          <Card style={styles.col} borderColor={motor.state === 'error' || motor.state === 'stopped' ? mStyle.color : undefined}>
            <CardHeader title={text.motorTitle} />
            <View style={styles.motorBlock}>
              <View style={styles.motorState}>
                <Icon name={mStyle.icon} size={22} color={mStyle.color} />
                <AppText variant="valueSmall" color={mStyle.color} accessibilityLabel={`모터 상태 ${motorLabel[motor.state]}`}>
                  {motorLabel[motor.state]}
                </AppText>
              </View>
              {motor.reason ? (
                <AppText variant="label" color={colors.textSecondary}>
                  {motor.reason}
                </AppText>
              ) : null}
            </View>
            <AppButton
              label={text.motorStop}
              icon="stop-circle"
              variant="dangerOutline"
              compact
              loading={!!busy.stop}
              disabled={!online}
              onPress={() => void store.emergencyStop()}
              style={styles.stopButton}
              accessibilityHint="모터를 바로 멈추고 훈련을 끝냅니다"
            />
          </Card>
        </View>

        {/* 보정: 한 번 해 두면 활성도가 정확해진다. 누르면 설정의 보정으로 이동 */}
        <Card
          onPress={onOpenSettings}
          borderColor={cal.border}
          style={styles.calRow}
          accessibilityLabel={`${cal.title}. ${cal.hint}. 설정으로 이동`}
        >
          <IconChip icon="crosshair" color={cal.color} />
          <View style={styles.calText}>
            <AppText variant="status" color={cal.color === colors.textSecondary ? colors.textPrimary : cal.color}>
              {cal.title}
            </AppText>
            <AppText variant="label" color={colors.textSecondary}>
              {cal.hint}
            </AppText>
          </View>
          <Icon name="caret-right" size={18} color={colors.textSecondary} />
        </Card>

        {/* 동작 미리보기: 위의 3D 그림만 움직인다. 장치에는 아무것도 보내지 않는다. */}
        <Card>
          <CardHeader title={text.previewTitle} />
          <View style={styles.poseRow}>
            {[0, MAX_ANGLE].map((deg) => (
              <Pressable
                key={deg}
                onPress={() => preview(deg)}
                accessibilityRole="button"
                accessibilityLabel={`${deg === 0 ? text.previewRest : text.previewAssist} ${deg}도 자세 미리보기`}
                style={({ pressed }) => [styles.pose, pressed && styles.pressed]}
              >
                <View style={styles.poseImageWrap}>
                  <Image
                    source={MOVE_SOURCES[deg === 0 ? 0 : MOVE_SOURCES.length - 1]}
                    resizeMode="cover"
                    style={styles.poseImage}
                  />
                </View>
                <AppText variant="status">
                  {deg === 0 ? text.previewRest : text.previewAssist} {deg}°
                </AppText>
              </Pressable>
            ))}
          </View>
          <AppText variant="label" color={colors.textSecondary} style={styles.chartCaption}>
            {text.previewHint}
          </AppText>
        </Card>

        {/* 보조 강도 */}
        <Card>
          <CardHeader title={text.assistTitle} />
          <AssistControl enabled={online} />
        </Card>
      </ScrollView>

      {/* 아래 고정 바: 오늘 동작 횟수, 훈련 시간, 시작/종료. 탭 바와 이어지는 평평한 바. */}
      <View style={styles.bar}>
        <View style={styles.barStat}>
          <AppText variant="label" color={colors.textSecondary}>
            {text.todayCount}
          </AppText>
          <AppText variant="valueSmall">{online && device ? device.today.movementCount : 0}회</AppText>
        </View>
        <View style={styles.barStat}>
          <AppText variant="label" color={colors.textSecondary}>
            {text.trainingTime}
          </AppText>
          <AppText variant="valueSmall">{formatClock(training && device ? device.training.elapsedS : 0)}</AppText>
        </View>
        <View style={styles.barButton}>
          {training ? (
            <AppButton
              label={text.trainingEnd}
              icon="stop-fill"
              variant="dangerOutline"
              loading={!!busy.training}
              onPress={() => void store.stopTraining()}
            />
          ) : (
            <AppButton
              label={text.trainingStart}
              icon="play-fill"
              variant="primary"
              loading={!!busy.training}
              disabled={!online || calibrating}
              onPress={() => void store.startTraining()}
              accessibilityHint={calibrating ? '보정이 끝난 뒤에 시작할 수 있습니다' : undefined}
            />
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: space.screen, gap: space.gap },
  headerBlock: { gap: 8, marginBottom: 4 },
  // 로고와 이름을 화면 가운데에 두려고 양쪽에 같은 여백(설정 버튼 자리)을 준다.
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 60,
  },
  titleText: { flexShrink: 1 },
  titleSide: { position: 'absolute', right: 0, top: 2 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  connectRow: { alignItems: 'center', marginTop: 4 },
  // 그림은 화면 폭 전체를 쓴다. 그림 배경이 앱 배경과 같은 색이라 가장자리가 보이지 않는다.
  hero: { marginHorizontal: -space.screen, marginVertical: -4 },
  statusCaption: { flexShrink: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  noticeText: { flex: 1, gap: 2 },
  calRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  calText: { flex: 1, gap: 2 },
  poseRow: { flexDirection: 'row', gap: space.gap },
  pose: { flex: 1, gap: 8 },
  pressed: { opacity: 0.8 },
  poseImageWrap: {
    aspectRatio: 620 / 380,
    borderRadius: radius.inner,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  poseImage: { width: '100%', height: '100%' },
  chartCaption: { marginTop: 12 },
  twoCol: { flexDirection: 'row', gap: space.gap },
  col: { flex: 1, minHeight: 184 },
  levelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 8 },
  motorBlock: { gap: 4 },
  motorState: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stopButton: { marginTop: 'auto' },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: space.screen,
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.cardBorder,
  },
  barStat: { gap: 2, minWidth: 64 },
  barButton: { flex: 1, minWidth: 96 },
});
