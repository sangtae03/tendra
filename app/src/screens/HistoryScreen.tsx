import React, { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '../components/AppText';
import { Card, CardHeader, Divider } from '../components/Card';
import { Icon } from '../components/Icon';
import { IconChip } from '../components/IconChip';
import { MiniLine } from '../components/MiniLine';
import { UnderlineTabs } from '../components/UnderlineTabs';
import { WeekBars } from '../components/WeekBars';
import { formatDateKo, formatDuration, formatDurationShort, formatRangeKo, formatTimeKo } from '../logic/format';
import { errorText, text } from '../logic/messages';
import { addDays, defaultWeekStart, groupByDate, summarizeDay, todayISO } from '../logic/stats';
import type { SessionDetail, SessionRow, WeekSummary } from '../logic/types';
import { useStore, useStoreSelector } from '../store/hooks';
import { colors, sizes, space } from '../theme/tokens';

type TabKey = 'week' | 'days';

/** 기록: 주간 요약(막대그래프)과 일별 기록(카드 → 훈련 상세) */
export function HistoryScreen({ active }: { active: boolean }) {
  const store = useStore();
  const insets = useSafeAreaInsets();
  const kind = useStoreSelector((s) => s.kind);
  const connection = useStoreSelector((s) => s.connection);
  const version = useStoreSelector((s) => s.historyVersion);
  const host = useStoreSelector((s) => s.settings.host);
  const online = kind === 'demo' || connection.status === 'connected';

  const today = useMemo(() => todayISO(), [active]); // 탭에 들어올 때마다 오늘 날짜를 다시 잡는다
  const latestStart = defaultWeekStart(today);
  const [tab, setTab] = useState<TabKey>('week');
  const [weekStart, setWeekStart] = useState(latestStart);
  const [week, setWeek] = useState<WeekSummary | null>(null);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [openDate, setOpenDate] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<number, SessionDetail>>({});

  // 목록 불러오기
  useEffect(() => {
    if (!active) return;
    if (!online) {
      setError(kind === 'remote' ? `${errorText.notConnected} 설정에서 연결하면 장치의 기록을 볼 수 있습니다.` : errorText.notConnected);
      return;
    }
    const history = store.history;
    if (!history) return;
    let cancelled = false;
    (async () => {
      try {
        if (tab === 'week') {
          const data = await history.weekSummary(weekStart);
          if (!cancelled) setWeek(data);
        } else {
          const rows = await history.listSessions(addDays(today, -29), today);
          if (!cancelled) setSessions(rows);
        }
        if (!cancelled) setError(null);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : '기록을 불러오지 못했습니다.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active, online, kind, tab, weekStart, version, host, store, today]);

  // 선택한 날의 훈련 상세(그래프용 샘플)
  const daySessions = useMemo(() => sessions.filter((s) => s.date === openDate && s.duration > 0), [sessions, openDate]);
  useEffect(() => {
    if (!openDate || !store.history) return;
    let cancelled = false;
    (async () => {
      try {
        const loaded = await Promise.all(daySessions.map((s) => store.history!.getSessionDetail(s.id)));
        if (!cancelled) setDetails((prev) => ({ ...prev, ...Object.fromEntries(loaded.map((d) => [d.session.id, d])) }));
      } catch {
        /* 그래프만 빠지고 숫자는 그대로 보인다 */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [openDate, daySessions, store]);

  // 안드로이드 뒤로 가기: 훈련 상세 → 목록
  useEffect(() => {
    if (!active || !openDate) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpenDate(null);
      return true;
    });
    return () => sub.remove();
  }, [active, openDate]);

  const grouped = useMemo(() => groupByDate(sessions), [sessions]);

  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 12 }]}
      showsVerticalScrollIndicator={false}
    >
      <AppText variant="screenTitle" accessibilityRole="header">
        기록
      </AppText>
      <UnderlineTabs
        tabs={[
          { key: 'week', label: '주간 요약' },
          { key: 'days', label: '일별 기록' },
        ]}
        active={tab}
        onChange={(k) => {
          setTab(k);
          setOpenDate(null);
        }}
      />

      {error ? (
        <Card borderColor={colors.danger} style={styles.row}>
          <Icon name="warning" size={22} color={colors.danger} />
          <AppText variant="body" style={styles.flex1}>
            {error}
          </AppText>
        </Card>
      ) : null}

      {tab === 'week' ? (
        <WeekTab week={week} weekStart={weekStart} latestStart={latestStart} onShift={(n) => setWeekStart(addDays(weekStart, 7 * n))} />
      ) : openDate ? (
        <DayDetail date={openDate} sessions={daySessions} details={details} onBack={() => setOpenDate(null)} />
      ) : (
        <DayList grouped={grouped} onOpen={setOpenDate} empty={!error && grouped.length === 0} />
      )}
    </ScrollView>
  );
}

// ------------------------------------------------------------------ 주간 요약
function WeekTab({
  week,
  weekStart,
  latestStart,
  onShift,
}: {
  week: WeekSummary | null;
  weekStart: string;
  latestStart: string;
  onShift: (n: number) => void;
}) {
  const end = addDays(weekStart, 6);
  const atLatest = weekStart >= latestStart;
  const t = week?.totals;
  const empty = !!week && week.totals.sessions === 0;
  return (
    <View style={styles.section}>
      <View style={styles.weekNav}>
        <Pressable onPress={() => onShift(-1)} accessibilityRole="button" accessibilityLabel="이전 주" style={styles.navButton}>
          <Icon name="caret-left" size={22} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.weekLabel}>
          <AppText variant="label" color={colors.textSecondary}>
            {atLatest ? '최근 7일 요약' : '주간 요약'}
          </AppText>
          <AppText variant="status">{formatRangeKo(weekStart, end)}</AppText>
        </View>
        <Pressable
          onPress={() => onShift(1)}
          disabled={atLatest}
          accessibilityRole="button"
          accessibilityLabel="다음 주"
          accessibilityState={{ disabled: atLatest }}
          style={[styles.navButton, atLatest && styles.navDisabled]}
        >
          <Icon name="caret-right" size={22} color={colors.textPrimary} />
        </Pressable>
      </View>

      {/* 요약은 카드 하나에: 큰 숫자 둘, 가는 선, 작은 숫자 셋 */}
      <Card>
        <View style={styles.statsRow}>
          <BigStat label="평균 근육 활성도" value={`${Math.round(t?.avg_emg ?? 0)}%`} />
          <View style={styles.vDivider} />
          <BigStat label="평균 보조 강도" value={`${Math.round(t?.avg_assist_level ?? 0)}%`} />
        </View>
        <Divider style={styles.hDivider} />
        <View style={styles.miniRow}>
          <MiniStat label="총 훈련 시간" value={formatDurationShort(t?.duration ?? 0)} />
          <View style={styles.vDivider} />
          <MiniStat label="동작 횟수" value={`${t?.movement_count ?? 0}회`} />
          <View style={styles.vDivider} />
          <MiniStat label="최대 활성도" value={`${Math.round(t?.max_emg ?? 0)}%`} />
        </View>
      </Card>

      <Card>
        <CardHeader title="일별 동작 횟수와 평균 활성도" />
        {week ? <WeekBars days={week.days} /> : null}
        {empty ? (
          <AppText variant="label" color={colors.textSecondary} style={styles.emptyNote}>
            {text.emptyWeek}
          </AppText>
        ) : null}
      </Card>
    </View>
  );
}

function BigStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.bigStat}>
      <AppText variant="value">{value}</AppText>
      <AppText variant="label" color={colors.textSecondary}>
        {label}
      </AppText>
    </View>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.miniStat}>
      <AppText variant="label" color={colors.textSecondary}>
        {label}
      </AppText>
      <AppText variant="valueSmall" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
    </View>
  );
}

// ------------------------------------------------------------------ 일별 기록
function DayList({
  grouped,
  onOpen,
  empty,
}: {
  grouped: Array<[string, SessionRow[]]>;
  onOpen: (date: string) => void;
  empty: boolean;
}) {
  if (empty) {
    return (
      <Card style={styles.emptyCard}>
        <IconChip icon="calendar-blank" color={colors.textSecondary} size={52} />
        <AppText variant="status">{text.emptyHistory}</AppText>
        <AppText variant="label" color={colors.textSecondary}>
          {text.emptyHistoryHint}
        </AppText>
      </Card>
    );
  }
  return (
    <View style={styles.section}>
      {grouped.map(([date, list]) => {
        const day = summarizeDay(date, list);
        return (
          <Card key={date} onPress={() => onOpen(date)} accessibilityLabel={`${formatDateKo(date)} 기록 열기`}>
            <View style={styles.dayHead}>
              <View style={styles.flex1}>
                <AppText variant="status">{formatDateKo(date)}</AppText>
                <AppText variant="label" color={colors.textSecondary}>
                  훈련 {day.sessions}회 · 총 {formatDuration(day.duration)}
                </AppText>
              </View>
              <View style={styles.dayCount}>
                <AppText variant="value">{day.movement_count}</AppText>
                <AppText variant="label" color={colors.textSecondary}>
                  동작
                </AppText>
              </View>
              <Icon name="caret-right" size={22} color={colors.textSecondary} />
            </View>
            <View style={styles.dayMeta}>
              <Meta label="평균 활성도" value={`${Math.round(day.avg_emg)}%`} />
              <Meta label="최대 활성도" value={`${Math.round(day.max_emg)}%`} />
              <Meta label="보조 강도" value={`${Math.round(day.avg_assist_level)}%`} />
            </View>
          </Card>
        );
      })}
    </View>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.meta}>
      <AppText variant="label" color={colors.textSecondary}>
        {label}
      </AppText>
      <AppText variant="status">{value}</AppText>
    </View>
  );
}

function DayDetail({
  date,
  sessions,
  details,
  onBack,
}: {
  date: string;
  sessions: SessionRow[];
  details: Record<number, SessionDetail>;
  onBack: () => void;
}) {
  return (
    <View style={styles.section}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="목록으로 돌아가기" style={styles.backRow}>
        <Icon name="caret-left" size={24} color={colors.textPrimary} />
        <AppText variant="valueSmall">{formatDateKo(date)}</AppText>
      </Pressable>
      {sessions.length === 0 ? (
        <AppText variant="body" color={colors.textSecondary}>
          이 날의 훈련 기록이 없습니다.
        </AppText>
      ) : null}
      {sessions.map((s) => {
        const samples = details[s.id]?.samples;
        return (
          <Card key={s.id}>
            <View style={styles.dayHead}>
              <View style={styles.flex1}>
                <AppText variant="status">{formatTimeKo(s.start_time)} 시작</AppText>
                <AppText variant="label" color={colors.textSecondary}>
                  훈련 시간 {formatDuration(s.duration)}
                </AppText>
              </View>
              <View style={styles.dayCount}>
                <AppText variant="value">{s.movement_count}</AppText>
                <AppText variant="label" color={colors.textSecondary}>
                  동작
                </AppText>
              </View>
            </View>
            <View style={styles.dayMeta}>
              <Meta label="평균 활성도" value={`${Math.round(s.avg_emg)}%`} />
              <Meta label="최대 활성도" value={`${Math.round(s.max_emg)}%`} />
              <Meta label="보조 강도" value={`${s.assist_level}%`} />
            </View>
            {samples && samples.length > 1 ? (
              <View style={styles.sparkWrap}>
                <MiniLine values={samples.map((x) => x.activity)} label={`${formatTimeKo(s.start_time)} 훈련의 근육 활성도 변화`} />
              </View>
            ) : null}
          </Card>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.screen, paddingBottom: 32, gap: space.gap },
  section: { gap: space.gap },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex1: { flex: 1 },
  weekNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  navButton: { width: sizes.touch, height: sizes.touch, alignItems: 'center', justifyContent: 'center' },
  navDisabled: { opacity: 0.25 },
  weekLabel: { alignItems: 'center' },
  statsRow: { flexDirection: 'row', alignItems: 'center' },
  bigStat: { flex: 1, gap: 2, paddingHorizontal: 4 },
  vDivider: { width: 1, alignSelf: 'stretch', backgroundColor: colors.cardBorder, marginHorizontal: 12 },
  hDivider: { marginVertical: 16 },
  miniRow: { flexDirection: 'row', alignItems: 'center' },
  miniStat: { flex: 1, gap: 2, paddingHorizontal: 4 },
  emptyNote: { textAlign: 'center', marginTop: 8 },
  emptyCard: { alignItems: 'center', gap: 10, paddingVertical: 32 },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dayCount: { alignItems: 'center', minWidth: 48 },
  // 안쪽 상자 대신 가는 선 하나로 나눈다
  dayMeta: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.cardBorder,
  },
  meta: { flex: 1, gap: 2 },
  sparkWrap: { marginTop: 12 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: sizes.touch },
});
