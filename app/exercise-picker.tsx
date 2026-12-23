/**
 * Exercise picker modal.
 *
 * Adds movements to the *active* draft workout. The picker is a multi-select:
 * tapping a row writes straight into `useActiveWorkout`, the row switches to a
 * check mark, and the footer's "Add N exercises" button simply dismisses the
 * modal — there is no pending local selection to reconcile.
 *
 * Layout note: this route renders a plain `View` root with
 * `useSafeAreaInsets()` instead of the shared `Screen` component. The body is a
 * virtualised `FlatList` (the library can hold well over 40 rows), and a
 * `FlatList` cannot be nested inside `Screen`'s `ScrollView` without losing
 * virtualisation and breaking the scroll gesture.
 */

import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ListRenderItem,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CheckIcon, PlusIcon, SearchIcon, XIcon } from '@/components/icons';
import { ScrollEdgeFade } from '@/components/ui/ScrollEdgeFade';
import {
  Button,
  Chip,
  EmptyState,
  ListRow,
  SectionHeader,
  Sheet,
  Stepper,
} from '@/components/ui';
import { resolveMuscleTargets } from '@/domain/exerciseMuscles';
import { MUSCLES } from '@/domain/muscles';
import { quickLogExercise } from '@/features/workout/quickLog';
import { displayWeightFromKg, toKgFromDisplay } from '@/lib/units';
import { EQUIPMENT, MUSCLE_GROUPS, type Exercise, type MuscleGroup } from '@/domain/types';
import { ExerciseFormSheet, useActiveWorkout, useExercises, useSettings } from '@/features';
import {
  fontSizes,
  fontWeights,
  layout,
  lineHeights,
  minTouchTarget,
  radius,
  spacing,
  useTheme,
} from '@/theme';

/** Muscle-group filter value; `'all'` disables the filter. */
type GroupFilter = MuscleGroup | 'all';

/** One rendered line of the list: a group header or an exercise row. */
type PickerItem =
  | { kind: 'header'; key: string; title: string }
  | { kind: 'row'; key: string; exercise: Exercise };

/** Height reserved for the pinned footer so the list can clear it. */
const FOOTER_HEIGHT = 88;

/** Extracts the stable key of a picker line. */
function keyExtractor(item: PickerItem): string {
  return item.key;
}

/** Display label of an equipment value, sourced from the domain list. */
function equipmentLabel(equipment: Exercise['equipment']): string {
  const match = EQUIPMENT.find((entry) => entry.value === equipment);
  return match ? match.label : 'Other';
}

/** Builds the flattened, grouped list of headers and rows. */
function buildItems(exercises: Exercise[], filter: GroupFilter): PickerItem[] {
  const inGroup =
    filter === 'all'
      ? exercises
      : exercises.filter((exercise) => exercise.muscleGroup === filter);

  const items: PickerItem[] = [];
  for (const group of MUSCLE_GROUPS) {
    const groupRows = inGroup.filter((exercise) => exercise.muscleGroup === group.value);
    if (groupRows.length === 0) continue;
    items.push({ kind: 'header', key: `header:${group.value}`, title: group.label });
    for (const exercise of groupRows) {
      items.push({ kind: 'row', key: `row:${exercise.id}`, exercise });
    }
  }
  return items;
}

interface ExerciseRowProps {
  exercise: Exercise;
  added: boolean;
  onAdd: (exerciseId: string) => void;
}

/**
 * One selectable exercise. Memoised: adding an exercise elsewhere must not
 * re-render the whole visible page.
 *
 * Rows that are already part of the draft stay pressable (the parent guards
 * against the duplicate write) so VoiceOver keeps a stable set of actionable
 * rows; the trailing check mark carries the added state.
 */
const ExerciseRow = memo(function ExerciseRow({ exercise, added, onAdd }: ExerciseRowProps) {
  const theme = useTheme();

  const handlePress = useCallback(() => {
    onAdd(exercise.id);
  }, [exercise.id, onAdd]);

  return (
    <ListRow
      title={exercise.name}
      subtitle={equipmentLabel(exercise.equipment)}
      onPress={handlePress}
      right={
        added ? (
          <CheckIcon size={20} color={theme.colors.success} />
        ) : (
          <PlusIcon size={20} color={theme.colors.accent} />
        )
      }
    />
  );
});

/**
 * The picker route.
 *
 * `addedCount` is read from the live draft, so the footer always describes the
 * workout the user is actually building, even when the picker is opened twice.
 */
export default function ExercisePickerScreen() {
  const theme = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();

  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const isQuickMode = mode === 'quick';

  const { settings } = useSettings();
  const unit = settings.weightUnit;
  const { search, loading } = useExercises();
  const { workout, addExercise } = useActiveWorkout();

  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [filter, setFilter] = useState<GroupFilter>('all');
  const [formVisible, setFormVisible] = useState(false);
  const [quickLoggedIds, setQuickLoggedIds] = useState<string[]>([]);
  const [quickTarget, setQuickTarget] = useState<Exercise | null>(null);
  const [quickSets, setQuickSets] = useState(3);
  const [quickReps, setQuickReps] = useState(10);
  const [quickWeightDisplay, setQuickWeightDisplay] = useState(0);
  const [quickSaving, setQuickSaving] = useState(false);

  const addedIds = useMemo<ReadonlySet<string>>(
    () =>
      isQuickMode
        ? new Set(quickLoggedIds)
        : new Set((workout?.exercises ?? []).map((exercise) => exercise.exerciseId)),
    [isQuickMode, quickLoggedIds, workout],
  );

  const addedCount = isQuickMode ? quickLoggedIds.length : (workout?.exercises.length ?? 0);

  const items = useMemo(
    () => buildItems(search(query), filter),
    [search, query, filter],
  );

  const handleAdd = useCallback(
    (exerciseId: string) => {
      if (isQuickMode) {
        const picked = search('').find((e) => e.id === exerciseId);
        if (!picked) return;
        setQuickTarget(picked);
        setQuickSets(3);
        setQuickReps(10);
        setQuickWeightDisplay(picked.equipment === 'bodyweight' ? 0 : displayWeightFromKg(40, unit, 1));
        Haptics.selectionAsync().catch(() => {});
        return;
      }
      // The store already ignores duplicates; checking first keeps the haptic
      // from firing on a row that is visibly marked as added.
      if (addedIds.has(exerciseId)) return;
      addExercise(exerciseId);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {
        /* ignore - haptics unavailable (simulator, web, low power mode) */
      });
    },
    [addExercise, addedIds, isQuickMode, search, unit],
  );

  const handleSaveQuickLog = useCallback(async () => {
    if (!quickTarget || quickSaving) return;
    setQuickSaving(true);
    try {
      await quickLogExercise({
        exerciseId: quickTarget.id,
        setsCount: quickSets,
        reps: quickReps,
        weightKg: toKgFromDisplay(quickWeightDisplay, unit),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setQuickLoggedIds((prev) => (prev.includes(quickTarget.id) ? prev : [...prev, quickTarget.id]));
      setQuickTarget(null);
    } catch (err: unknown) {
      console.warn('[IronLog] Quick log failed.', err);
    } finally {
      setQuickSaving(false);
    }
  }, [quickReps, quickSaving, quickSets, quickTarget, quickWeightDisplay, unit]);

  const handleDone = useCallback(() => {
    router.back();
  }, []);

  const handleOpenForm = useCallback(() => {
    setFormVisible(true);
  }, []);

  const handleCloseForm = useCallback(() => {
    setFormVisible(false);
  }, []);

  const handleCreated = useCallback(
    (exercise: Exercise) => {
      // The user created the movement to log it, so add it right away. The
      // store ignores duplicates, so this is safe if it was already present.
      addExercise(exercise.id);
    },
    [addExercise],
  );

  const renderItem = useCallback<ListRenderItem<PickerItem>>(
    ({ item }) => {
      if (item.kind === 'header') {
        return (
          <View style={styles.sectionHeader}>
            <SectionHeader title={item.title} />
          </View>
        );
      }
      return (
        <ExerciseRow
          exercise={item.exercise}
          added={addedIds.has(item.exercise.id)}
          onAdd={handleAdd}
        />
      );
    },
    [addedIds, handleAdd],
  );

  const renderEmpty = useCallback(
    () =>
      loading ? (
        // Distinguishes "the library is still being read" from a real empty
        // result, so the user is never told there are "No matches" mid-load.
        <Text style={[styles.loadingNote, { color: colors.textMuted }]}>
          Loading your exercise library...
        </Text>
      ) : (
        <EmptyState
          title="No matches"
          message="Try a different search or create a custom exercise."
          actionLabel="Create exercise"
          onAction={handleOpenForm}
        />
      ),
    [colors.textMuted, handleOpenForm, loading],
  );

  const footerHint =
    workout === null ? 'Select an exercise to log it right away' : 'Select an exercise to add';
  const addLabel = `Add ${addedCount} ${addedCount === 1 ? 'exercise' : 'exercises'}`;

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <View style={[styles.headerRow, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={handleDone}
          hitSlop={spacing.sm}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <XIcon size={20} color={colors.textSecondary} />
        </Pressable>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={[styles.headerTitle, { color: colors.text }]}
        >
          Add exercise
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Done adding exercises"
          onPress={handleDone}
          hitSlop={spacing.sm}
          style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}
        >
          <Text style={[styles.doneLabel, { color: colors.accent }]}>Done</Text>
        </Pressable>
      </View>

      <View
        style={[
          styles.searchRow,
          {
            backgroundColor: colors.surfaceElevated,
            borderColor: searchFocused ? colors.accent : colors.border,
          },
        ]}
      >
        <SearchIcon size={18} color={searchFocused ? colors.accent : colors.textMuted} />
        <TextInput
          accessibilityLabel="Search exercises"
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          clearButtonMode="while-editing"
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          onChangeText={setQuery}
          placeholder="Search exercises"
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
          style={[
            styles.searchInput,
            { color: colors.text },
            Platform.OS === 'web' ? ({ outlineStyle: 'none' } as never) : undefined,
          ]}
          value={query}
        />
      </View>

      <View style={styles.chipScrollWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipScroll}
          contentContainerStyle={styles.chipRow}
          keyboardShouldPersistTaps="handled"
        >
          <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
          {MUSCLE_GROUPS.map((group) => (
            <Chip
              key={group.value}
              label={group.label}
              selected={filter === group.value}
              onPress={() => setFilter(group.value)}
            />
          ))}
        </ScrollView>
        <ScrollEdgeFade />
      </View>

      <FlatList
        style={styles.list}
        data={items}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        extraData={addedIds}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: FOOTER_HEIGHT + insets.bottom + spacing.lg },
        ]}
        ListEmptyComponent={renderEmpty}
        initialNumToRender={20}
        windowSize={7}
        removeClippedSubviews
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        // Rows are measured rather than given a `getItemLayout` height: their
        // height depends on the Dynamic Type scale, so a hard-coded offset would
        // drift and cause scroll jumps for users with larger text sizes.
        accessibilityLabel="Exercise library"
      />

      <View
        style={[
          styles.footer,
          {
            paddingBottom: insets.bottom + spacing.md,
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
          },
        ]}
      >
        <Text style={[styles.footerCount, { color: colors.textSecondary }]}>
          {isQuickMode ? (addedCount === 1 ? '1 exercise logged today' : `${addedCount} logged today`) : `${addedCount} selected`}
        </Text>
        {addedCount > 0 ? (
          <Button
            label={addLabel}
            onPress={handleDone}
            variant="primary"
            size="md"
            style={styles.footerButton}
          />
        ) : (
          <Text style={[styles.footerHint, { color: colors.textMuted }]}>
            {loading ? 'Loading library...' : footerHint}
          </Text>
        )}
      </View>

      <Sheet
        visible={quickTarget !== null}
        onClose={() => setQuickTarget(null)}
        title={quickTarget?.name ?? 'Log exercise'}
      >
        {quickTarget ? (
          <View style={styles.quickSheetBody}>
            <Text style={[styles.quickMuscles, { color: colors.accent }]}>
              {resolveMuscleTargets(quickTarget)
                .map((t) => MUSCLES.find((m) => m.slug === t.slug)?.label ?? t.slug)
                .join(' · ')}
            </Text>
            <View style={styles.quickStepperGroup}>
              <Text style={[styles.quickLabel, { color: colors.textMuted }]}>SETS</Text>
              <Stepper
                value={quickSets}
                onChange={setQuickSets}
                step={1}
                min={1}
                max={20}
                decimals={0}
              />
            </View>
            <View style={styles.quickStepperGroup}>
              <Text style={[styles.quickLabel, { color: colors.textMuted }]}>REPS PER SET</Text>
              <Stepper
                value={quickReps}
                onChange={setQuickReps}
                step={1}
                min={1}
                max={100}
                decimals={0}
              />
            </View>
            <View style={styles.quickStepperGroup}>
              <Text style={[styles.quickLabel, { color: colors.textMuted }]}>
                WEIGHT ({unit.toUpperCase()})
              </Text>
              <Stepper
                value={quickWeightDisplay}
                onChange={setQuickWeightDisplay}
                step={unit === 'kg' ? 2.5 : 5}
                min={0}
                max={unit === 'kg' ? 400 : 900}
                decimals={1}
                unit={unit}
              />
            </View>
            <Button
              label={quickSaving ? 'Saving…' : 'Log to today'}
              loading={quickSaving}
              onPress={() => {
                void handleSaveQuickLog();
              }}
              variant="primary"
              size="lg"
              fullWidth
            />
          </View>
        ) : null}
      </Sheet>

      <ExerciseFormSheet
        visible={formVisible}
        onClose={handleCloseForm}
        onSaved={handleCreated}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  quickSheetBody: {
    gap: spacing.lg,
    paddingBottom: spacing.xl,
  },
  quickMuscles: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.semibold,
  },
  quickStepperGroup: {
    gap: spacing.xs,
  },
  quickLabel: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.9,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing.md,
  },
  headerTitle: {
    flex: 1,
    fontSize: fontSizes.title2,
    fontWeight: fontWeights.bold,
    letterSpacing: -0.3,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: spacing.md,
    gap: spacing.sm,
  },
  iconButton: {
    width: minTouchTarget,
    height: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  doneButton: {
    minHeight: minTouchTarget,
    minWidth: minTouchTarget,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  doneLabel: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: layout.screenPadding,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    paddingVertical: spacing.md,
    paddingLeft: spacing.sm,
    fontSize: fontSizes.body,
  },
  chipScrollWrap: {
    position: 'relative',
    flexGrow: 0,
  },
  chipScroll: {
    flexGrow: 0,
    marginTop: spacing.md,
  },
  chipRow: {
    paddingHorizontal: layout.screenPadding,
    paddingVertical: spacing.xs,
    gap: spacing.sm,
  },
  list: {
    flex: 1,
    marginTop: spacing.sm,
  },
  listContent: {
    // `ListRow` already insets its own content by `spacing.lg`, so the list
    // container is pulled in by the same amount to keep text on the screen grid.
    paddingHorizontal: layout.screenPadding - spacing.lg,
    flexGrow: 1,
  },
  sectionHeader: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xs,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: spacing.md,
  },
  footerCount: {
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.medium,
    flexShrink: 1,
  },
  footerHint: {
    flexShrink: 1,
    textAlign: 'right',
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.medium,
  },
  footerButton: {
    minWidth: 150,
  },
  loadingNote: {
    paddingVertical: spacing.xxxl,
    paddingHorizontal: spacing.lg,
    textAlign: 'center',
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
  pressed: {
    opacity: 0.6,
  },
});
