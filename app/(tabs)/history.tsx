/**
 * History tab.
 *
 * Two read models share one screen: a six-week calendar of the days the user
 * trained, and the flat list of every session. Both come from `useHistory()`,
 * so the dot under a calendar day and the row in the list can never disagree
 * about what was logged.
 *
 * The screen scrolls rather than virtualising on purpose: the calendar is a
 * fixed 42-cell grid (`monthGrid` always returns six weeks) and the list is
 * capped at the 20 most recent sessions, so the node count stays small and
 * `Screen` can own the pull-to-refresh control.
 *
 * Day keys are the same `yyyy-mm-dd` strings the history hook groups by, so a
 * session that started at 23:50 still lands on the day it started.
 */

import { router } from 'expo-router';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DumbbellIcon,
  TrophyIcon,
} from '@/components/icons';
import {
  Card,
  Divider,
  EmptyState,
  FadeIn,
  ListRow,
  Screen,
  SectionHeader,
} from '@/components/ui';
import { sessionVolume, sessionWorkingSetCount } from '@/domain/calc';
import type { WorkoutSession } from '@/domain/types';
import { personalRecordRepository } from '@/data/repositories';
import { useHistory, useSettings } from '@/features';
import { useDataVersion } from '@/features/internal/dataVersion';
import {
  addMonths,
  formatDuration,
  formatRelativeDay,
  formatShortDate,
  isSameMonth,
  monthGrid,
  parseISODate,
  toISODate,
} from '@/lib/dates';
import { formatWeightWithUnit, type WeightUnit } from '@/lib/units';
import {
  fontSizes,
  fontWeights,
  layout,
  minTouchTarget,
  radius,
  spacing,
  tabularNums,
  useTheme,
} from '@/theme';

/**
 * Month names, spelled out here rather than derived from `toLocaleString`.
 * A locale-dependent label would make the calendar header differ between
 * devices and test runs; this list is the same everywhere.
 */
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** Weekday captions, Monday-first to match `monthGrid(date, 1)`. */
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** How many sessions the flat list below the calendar shows. */
const RECENT_LIMIT = 20;

/** Delay between staggered section entrances. */
const STAGGER_MS = 60;

/** Full month name of `date`, e.g. `March`. */
function monthName(date: Date): string {
  return MONTH_NAMES[date.getMonth()] ?? '';
}

/** Sortable month ordinal, so months of different years compare correctly. */
function monthOrdinal(date: Date): number {
  return date.getFullYear() * 12 + date.getMonth();
}

/** Wall-clock start time of a session as `HH:mm`, or undefined if unparsable. */
function startTime(startedAtISO: string): string | undefined {
  const date = new Date(startedAtISO);
  if (!Number.isFinite(date.getTime())) return undefined;
  const hours = date.getHours();
  const minutes = date.getMinutes();
  return `${hours < 10 ? '0' : ''}${hours}:${minutes < 10 ? '0' : ''}${minutes}`;
}

/** Plural-aware "n sets" fragment used in row subtitles. */
function formatVolumeGrouped(volumeKg: number, unit: WeightUnit): string {
  const raw = formatWeightWithUnit(volumeKg, unit, 0);
  const parts = raw.split(' ');
  const num = Number(parts[0]);
  if (!Number.isFinite(num)) return raw;
  return `${num.toLocaleString('en-US')} ${parts.slice(1).join(' ')}`;
}

function setsLabel(count: number): string {
  return count === 1 ? '1 set' : `${count} sets`;
}

/** One month bucket of the flat session list. */
interface MonthGroup {
  key: string;
  title: string;
  sessions: WorkoutSession[];
}

/**
 * Groups a newest-first session list into month buckets, keeping the incoming
 * order. The list arrives sorted by the repository, so a single pass is enough
 * and no session can be dropped.
 */
function groupSessionsByMonth(sessions: WorkoutSession[]): MonthGroup[] {
  const groups: MonthGroup[] = [];
  for (const session of sessions) {
    const date = parseISODate(session.date);
    const key = `${date.getFullYear()}-${date.getMonth()}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      groups[groups.length - 1] = { ...last, sessions: [...last.sessions, session] };
    } else {
      groups.push({
        key,
        title: `${monthName(date)} ${date.getFullYear()}`,
        sessions: [session],
      });
    }
  }
  return groups;
}

interface CalendarCellProps {
  day: Date;
  sessionCount: number;
  selected: boolean;
  isToday: boolean;
  isFuture: boolean;
  onSelect: (dayISO: string) => void;
}

/**
 * One square of the calendar grid.
 *
 * A future day renders the same layout but is not a press target: selecting a
 * day that cannot hold data would only lead to an empty panel.
 */
function CalendarCell({
  day,
  sessionCount,
  selected,
  isToday,
  isFuture,
  onSelect,
}: CalendarCellProps) {
  const theme = useTheme();
  const { colors } = theme;
  const dayISO = toISODate(day);

  const countLabel =
    sessionCount === 0
      ? 'no workouts'
      : sessionCount === 1
        ? '1 workout'
        : `${sessionCount} workouts`;
  const label = `${monthName(day)} ${day.getDate()}, ${countLabel}`;

  const body = (
    <>
      <View
        style={[
          styles.dayCircle,
          selected && { backgroundColor: colors.accent },
          !selected && isToday && { borderWidth: 1, borderColor: colors.accent },
        ]}
      >
        <Text
          style={[
            styles.dayNumber,
            {
              color: selected
                ? colors.onAccent
                : isFuture
                  ? colors.textMuted
                  : colors.text,
            },
          ]}
        >
          {day.getDate()}
        </Text>
      </View>
      <View
        style={[
          styles.dayDot,
          { backgroundColor: sessionCount > 0 ? colors.accent : 'transparent' },
        ]}
      />
    </>
  );

  if (isFuture) {
    return <View style={styles.cell}>{body}</View>;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={() => {
        onSelect(dayISO);
      }}
      style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  );
}

/**
 * Every session ever logged, grouped by month, with a calendar on top.
 *
 * Selection is derived (`pickedDayISO ?? defaultDayISO`) instead of seeded into
 * state from an effect: the first load would otherwise overwrite a day the user
 * tapped before the sessions arrived.
 */
export default function HistoryScreen() {
  const theme = useTheme();
  const { colors } = theme;
  const { settings } = useSettings();
  const { sessions, loading, sessionsByDay, reload } = useHistory();
  const dataVersion = useDataVersion();
  const [prCountBySession, setPrCountBySession] = useState<Map<string, number>>(() => new Map());

  useEffect(() => {
    let cancelled = false;
    personalRecordRepository
      .list()
      .then((records) => {
        if (cancelled) return;
        const counts = new Map<string, number>();
        for (const pr of records) {
          if (!pr.sessionId) continue;
          counts.set(pr.sessionId, (counts.get(pr.sessionId) ?? 0) + 1);
        }
        setPrCountBySession(counts);
      })
      .catch(() => {
        /* non-blocking badge data */
      });
    return () => {
      cancelled = true;
    };
  }, [dataVersion]);
  const unit = settings.weightUnit;

  // The clock is read once per mount so every label in one render agrees.
  const today = useMemo(() => new Date(), []);
  const todayIso = useMemo(() => toISODate(today), [today]);

  const [displayedMonth, setDisplayedMonth] = useState<Date>(today);
  const [pickedDayISO, setPickedDayISO] = useState<string | null>(null);

  // Today when it has sessions, otherwise the most recent day that does,
  // otherwise today. Always defined, so the panel is never empty-by-omission.
  const defaultDayISO = useMemo(() => {
    if (sessionsByDay.has(todayIso)) return todayIso;
    const newest = sessions[0];
    return newest ? toISODate(parseISODate(newest.date)) : todayIso;
  }, [sessions, sessionsByDay, todayIso]);

  const selectedDayISO = pickedDayISO ?? defaultDayISO;
  const selectedSessions = sessionsByDay.get(selectedDayISO) ?? [];

  const grid = useMemo(() => monthGrid(displayedMonth, 1), [displayedMonth]);
  const selectedSessionIds = useMemo(
    () => new Set(selectedSessions.map((s) => s.id)),
    [selectedSessions],
  );
  const recentSessions = useMemo(
    () =>
      sessions
        .filter((s) => !selectedSessionIds.has(s.id))
        .slice(0, RECENT_LIMIT),
    [sessions, selectedSessionIds],
  );
  const monthGroups = useMemo(
    () => groupSessionsByMonth(recentSessions),
    [recentSessions],
  );

  // Prev/next only ever move within or before the current month, so "is this
  // the current month" is the condition that disables "next". The ordinal
  // comparison is a belt-and-braces guard against a future month ever being
  // reached (it cannot be today, but it also must never become reachable).
  const nextDisabled =
    isSameMonth(displayedMonth, today) ||
    monthOrdinal(displayedMonth) > monthOrdinal(today);

  const handlePrevMonth = useCallback(() => {
    setDisplayedMonth((previous) => addMonths(previous, -1));
  }, []);

  const handleNextMonth = useCallback(() => {
    setDisplayedMonth((previous) =>
      isSameMonth(previous, today) ? previous : addMonths(previous, 1),
    );
  }, [today]);

  const handleSelectDay = useCallback((dayISO: string) => {
    setPickedDayISO(dayISO);
  }, []);

  const handleRefresh = useCallback(() => {
    void reload();
  }, [reload]);

  const handleOpenSession = useCallback((sessionId: string) => {
    router.push({ pathname: '/session/[id]', params: { id: sessionId } });
  }, []);

  const loggedLabel =
    sessions.length === 1 ? '1 workout logged' : `${sessions.length} workouts logged`;

  return (
    <Screen
      scroll
      edges={['top', 'bottom']}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={handleRefresh}
          tintColor={colors.accent}
        />
      }
    >
      {/* 1. Header --------------------------------------------------------- */}
      <FadeIn>
        <View style={styles.header}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={[styles.headerTitle, { color: colors.text }]}
          >
            History
          </Text>
          <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
            {loggedLabel}
          </Text>
        </View>
      </FadeIn>

      {/* 2. Calendar ------------------------------------------------------- */}
      <FadeIn delay={STAGGER_MS}>
        <Card style={styles.calendarCard}>
          <View style={styles.monthRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous month"
              onPress={handlePrevMonth}
              hitSlop={spacing.sm}
              style={({ pressed }) => [styles.monthArrow, pressed && styles.pressed]}
            >
              <ChevronLeftIcon size={20} color={colors.textSecondary} />
            </Pressable>
            <Text
              accessibilityRole="header"
              style={[styles.monthLabel, { color: colors.text }]}
            >
              {`${monthName(displayedMonth)} ${displayedMonth.getFullYear()}`}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next month"
              accessibilityState={{ disabled: nextDisabled }}
              disabled={nextDisabled}
              onPress={handleNextMonth}
              hitSlop={spacing.sm}
              style={({ pressed }) => [
                styles.monthArrow,
                nextDisabled && styles.disabled,
                pressed && !nextDisabled && styles.pressed,
              ]}
            >
              <ChevronRightIcon
                size={20}
                color={nextDisabled ? colors.textMuted : colors.textSecondary}
              />
            </Pressable>
          </View>

          <View style={styles.weekdayRow}>
            {WEEKDAYS.map((label) => (
              <View key={label} style={styles.weekdayCell}>
                <Text style={[styles.weekdayLabel, { color: colors.textMuted }]}>
                  {label}
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.grid}>
            {grid.map((cell, index) => (
              <Fragment key={cell ? toISODate(cell) : `empty-${index}`}>
                {cell ? (
                  <CalendarCell
                    day={cell}
                    sessionCount={sessionsByDay.get(toISODate(cell))?.length ?? 0}
                    selected={toISODate(cell) === selectedDayISO}
                    isToday={toISODate(cell) === todayIso}
                    isFuture={toISODate(cell) > todayIso}
                    onSelect={handleSelectDay}
                  />
                ) : (
                  <View style={styles.cell} />
                )}
              </Fragment>
            ))}
          </View>
        </Card>
      </FadeIn>

      {/* 3. Selected day --------------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 2}>
        <View style={styles.section}>
          <SectionHeader title={formatRelativeDay(selectedDayISO)} />
          {selectedSessions.length > 0 ? (
            <View style={styles.stack}>
              {selectedSessions.map((session) => {
                const time = startTime(session.startedAt);
                return (
                  <Pressable
                    key={session.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${
                      session.title ?? 'workout'
                    } from ${formatShortDate(session.date)}`}
                    onPress={() => {
                      handleOpenSession(session.id);
                    }}
                  >
                    <Card>
                      <View style={styles.sessionTopRow}>
                        <Text
                          numberOfLines={1}
                          style={[styles.sessionTitle, { color: colors.text }]}
                        >
                          {session.title ?? 'Workout'}
                        </Text>
                        <View style={styles.sessionTrailing}>
                          {time ? (
                            <Text
                              style={[styles.sessionTime, { color: colors.textMuted }]}
                            >
                              {time}
                            </Text>
                          ) : null}
                          <ChevronRightIcon size={16} color={colors.textMuted} />
                        </View>
                      </View>
                      <View style={styles.metaRow}>
                        <Text
                          style={[styles.metaValue, { color: colors.textSecondary }]}
                        >
                          {formatDuration(session.durationSeconds)}
                        </Text>
                        <Text style={[styles.metaDot, { color: colors.textMuted }]}>
                          ·
                        </Text>
                        <Text
                          style={[styles.metaValue, { color: colors.textSecondary }]}
                        >
                          {setsLabel(sessionWorkingSetCount(session))}
                        </Text>
                        <Text style={[styles.metaDot, { color: colors.textMuted }]}>
                          ·
                        </Text>
                        <Text style={[styles.metaValue, { color: colors.accent }]}>
                          {formatVolumeGrouped(sessionVolume(session), unit)}
                        </Text>
                        {(prCountBySession.get(session.id) ?? 0) > 0 ? (
                          <View style={[styles.prBadge, { backgroundColor: colors.accentMuted }]}>
                            <TrophyIcon size={11} color={colors.accent} />
                            <Text style={[styles.prBadgeText, { color: colors.accent }]}>
                              {prCountBySession.get(session.id)} PR{(prCountBySession.get(session.id) ?? 0) > 1 ? 's' : ''}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </Card>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <Card>
              <View style={styles.restRow}>
                <DumbbellIcon size={18} color={colors.textMuted} />
                <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
                  Rest day — no sessions logged.
                </Text>
              </View>
            </Card>
          )}
        </View>
      </FadeIn>

      {/* 4. All sessions --------------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 3}>
        <View style={styles.section}>
          <SectionHeader title={selectedSessions.length > 0 ? 'Earlier sessions' : 'All sessions'} />
          {monthGroups.length > 0 ? (
            monthGroups.map((group) => (
              <View key={group.key} style={styles.monthGroup}>
                <Text style={[styles.monthGroupLabel, { color: colors.textSecondary }]}>
                  {group.title}
                </Text>
                <Card padded={false}>
                  {group.sessions.map((session, index) => (
                    <Fragment key={session.id}>
                      {index > 0 ? <Divider inset={spacing.lg} /> : null}
                      <ListRow
                        title={session.title ?? 'Workout'}
                        subtitle={`${formatShortDate(session.date)} · ${formatDuration(
                          session.durationSeconds,
                        )} · ${setsLabel(sessionWorkingSetCount(session))}${
                          (prCountBySession.get(session.id) ?? 0) > 0
                            ? ` · ★ ${prCountBySession.get(session.id)} PR`
                            : ''
                        }`}
                        value={formatVolumeGrouped(sessionVolume(session), unit)}
                        showChevron
                        onPress={() => {
                          handleOpenSession(session.id);
                        }}
                      />
                    </Fragment>
                  ))}
                </Card>
              </View>
            ))
          ) : (
            <Card>
              <EmptyState
                title="No workouts yet"
                message="Finish your first session and every set lands here."
                actionLabel="Start workout"
                onAction={() => {
                  router.push('/workout');
                }}
                glyph="+"
              />
            </Card>
          )}
        </View>
      </FadeIn>

      <View style={styles.bottomSpacer} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    marginBottom: layout.sectionGap,
  },
  headerTitle: {
    fontSize: fontSizes.largeTitle,
    lineHeight: 40,
    fontWeight: fontWeights.bold,
    letterSpacing: -0.8,
  },
  headerSubtitle: {
    marginTop: spacing.xs,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.regular,
  },
  calendarCard: {
    marginBottom: layout.sectionGap,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthArrow: {
    minWidth: minTouchTarget,
    minHeight: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabel: {
    flex: 1,
    textAlign: 'center',
    fontSize: fontSizes.headline,
    fontWeight: fontWeights.semibold,
  },
  weekdayRow: {
    flexDirection: 'row',
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  weekdayCell: {
    width: '14.28%',
    alignItems: 'center',
  },
  weekdayLabel: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cell: {
    width: '14.28%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircle: {
    // Grows with Dynamic Type instead of pinning the day number into a 32pt box.
    // The dot below still sits inside the square calendar cell, which is what
    // keeps the grid aligned.
    minWidth: 32,
    minHeight: 32,
    paddingHorizontal: spacing.xxs,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumber: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
    ...tabularNums,
  },
  dayDot: {
    width: 4,
    height: 4,
    borderRadius: radius.pill,
    marginTop: spacing.xxs,
  },
  section: {
    marginBottom: layout.sectionGap,
  },
  stack: {
    gap: spacing.md,
  },
  sessionTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sessionTitle: {
    flex: 1,
    fontSize: fontSizes.title3,
    fontWeight: fontWeights.semibold,
    marginRight: spacing.md,
  },
  sessionTrailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sessionTime: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.medium,
    ...tabularNums,
  },
  prBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    marginLeft: spacing.xs,
  },
  prBadgeText: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.bold,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  metaValue: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
    ...tabularNums,
  },
  metaDot: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.regular,
  },
  restRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  mutedNote: {
    flex: 1,
    fontSize: fontSizes.footnote,
    lineHeight: 20,
    fontWeight: fontWeights.regular,
  },
  monthGroup: {
    marginBottom: spacing.lg,
  },
  monthGroupLabel: {
    marginBottom: spacing.sm,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.semibold,
  },
  bottomSpacer: {
    height: spacing.xxxl,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.6,
  },
});
