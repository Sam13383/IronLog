import { ScrollEdgeFade } from '@/components/ui/ScrollEdgeFade';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChevronRightIcon, PlusIcon, SearchIcon } from '@/components/icons';
import {
  Chip,
  Divider,
  EmptyState,
  FadeIn,
  ListRow,
  Sheet,
} from '@/components/ui';
import {
  EQUIPMENT,
  MUSCLE_GROUPS,
  type Equipment,
  type Exercise,
  type MuscleGroup,
} from '@/domain/types';
import { ExerciseFormSheet, useExercises } from '@/features';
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

/** Delay between the staggered header entrances. */
const STAGGER_MS = 60;
/** Diameter of the round "create exercise" affordance in the header. */
const CREATE_BUTTON_SIZE = 44;
/** Grace period between dismissing the action sheet and opening the form sheet. */
const MODAL_HANDOFF_MS = 320;

/** Display label of a muscle group, sourced from the domain's ordered list. */
function muscleGroupLabel(group: MuscleGroup): string {
  const match = MUSCLE_GROUPS.find((entry) => entry.value === group);
  return match ? match.label : group;
}

/** Display label of an equipment type, sourced from the domain's list. */
function equipmentLabel(equipment: Equipment): string {
  const match = EQUIPMENT.find((entry) => entry.value === equipment);
  return match ? match.label : equipment;
}

/** Pluralised count line under the screen title, e.g. "42 movements". */
function countLabel(count: number): string {
  return count === 1 ? '1 movement' : `${count} movements`;
}

/** Row separator. Module scope so the list never sees a new component type. */
function ExerciseSeparator() {
  return <Divider />;
}

interface ExerciseRowProps {
  exercise: Exercise;
  /** Stable handler passed down so the memoised row can stay cold. */
  onPress: (exercise: Exercise) => void;
  onLongPress: (exercise: Exercise) => void;
}

/**
 * One library row: name, "muscle · equipment" subtitle, an optional custom
 * badge and a chevron. Memoised because the filter chips and the search field
 * re-render the screen on every keystroke while the rows themselves are stable.
 */
const ExerciseRow = memo(function ExerciseRow({
  exercise,
  onPress,
  onLongPress,
}: ExerciseRowProps) {
  const theme = useTheme();
  const { colors } = theme;

  const muscle = muscleGroupLabel(exercise.muscleGroup);
  const equipment = equipmentLabel(exercise.equipment);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${exercise.name}, ${muscle}, ${equipment}`}
      accessibilityHint="Opens the exercise detail. Long-press to edit or delete."
      delayLongPress={350}
      onLongPress={() => onLongPress(exercise)}
      onPress={() => onPress(exercise)}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: colors.surfaceElevated },
      ]}
    >
      <View style={styles.rowText}>
        <Text
          numberOfLines={1}
          style={[styles.rowName, { color: colors.text }]}
        >
          {exercise.name}
        </Text>
        <Text
          numberOfLines={1}
          style={[styles.rowMeta, { color: colors.textSecondary }]}
        >
          {muscle}
          {' · '}
          {equipment}
        </Text>
      </View>

      {exercise.isCustom ? (
        <View
          style={[styles.customBadge, { backgroundColor: colors.accentMuted }]}
        >
          <Text style={[styles.customLabel, { color: colors.accent }]}>
            Custom
          </Text>
        </View>
      ) : null}

      <View style={styles.chevron}>
        <ChevronRightIcon size={16} color={colors.textMuted} />
      </View>
    </Pressable>
  );
});

/**
 * The exercise library: search, muscle-group and equipment filters, and a
 * virtualised list of every movement.
 *
 * The root is built from a plain `View` instead of the shared `Screen` on
 * purpose: `Screen` renders a `ScrollView`, and a `VirtualizedList` cannot live
 * inside a plain `ScrollView` — the outer scroller swallows the inner one's
 * gestures and destroys windowing, so every one of the 40+ seed exercises plus
 * the user's customs would mount at once. The safe-area insets are applied by
 * hand instead: `top` on the root, `bottom` (the tab-bar inset) on the list's
 * content container.
 *
 * Filtering routes through the two `useExercises()` selectors that exist for
 * exactly this purpose, so the list is a plain derived value rather than a
 * second source of truth.
 */
export default function ExercisesScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { exercises, loading, byMuscleGroup, remove } = useExercises();

  // ---- Filter state -------------------------------------------------------
  const [query, setQuery] = useState('');
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup | 'all'>('all');
  const [equipment, setEquipment] = useState<Equipment | 'any'>('any');

  // ---- Sheet state --------------------------------------------------------
  const [formVisible, setFormVisible] = useState(false);
  const [formTarget, setFormTarget] = useState<Exercise | undefined>(undefined);
  // The target is kept after the sheet is dismissed so the content stays put
  // while `Modal` plays its slide-out; `actionVisible` alone drives visibility.
  const [actionTarget, setActionTarget] = useState<Exercise | null>(null);
  const [actionVisible, setActionVisible] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Pending hand-off from the action sheet to the form sheet; cleared on unmount
  // so a timer can never touch state after the screen is gone.
  const editTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (editTimerRef.current !== null) {
        clearTimeout(editTimerRef.current);
        editTimerRef.current = null;
      }
    },
    [],
  );

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return byMuscleGroup(muscleGroup).filter(
      (exercise) =>
        (equipment === 'any' || exercise.equipment === equipment) &&
        (term.length === 0 || exercise.name.toLowerCase().includes(term)),
    );
  }, [byMuscleGroup, muscleGroup, equipment, query]);

  // ---- Handlers -----------------------------------------------------------
  const openCreate = useCallback(() => {
    setFormTarget(undefined);
    setFormVisible(true);
  }, []);

  const closeForm = useCallback(() => {
    setFormVisible(false);
  }, []);

  const openExercise = useCallback((exercise: Exercise) => {
    router.push({
      pathname: '/exercise/[id]',
      params: { id: exercise.id },
    });
  }, []);

  const openActions = useCallback((exercise: Exercise) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {
      /* ignore — haptics unavailable (simulator, web, low power mode) */
    });
    setConfirmDelete(false);
    setActionTarget(exercise);
    setActionVisible(true);
  }, []);

  const closeActions = useCallback(() => {
    setConfirmDelete(false);
    setActionVisible(false);
  }, []);

  const startEdit = useCallback(() => {
    if (actionTarget === null) return;
    const target = actionTarget;
    setConfirmDelete(false);
    setActionVisible(false);
    // The action sheet and the form sheet are both native modals. iOS ignores a
    // present request that lands while the previous modal is still dismissing,
    // which would leave the user on a blank sheet — so the form opens once the
    // slide-out has had time to finish.
    editTimerRef.current = setTimeout(() => {
      editTimerRef.current = null;
      setFormTarget(target);
      setFormVisible(true);
    }, MODAL_HANDOFF_MS);
  }, [actionTarget]);

  // Two-step delete: the first tap arms the action, the second one performs it.
  // The sheet stays open between the taps so the warning copy is visible.
  const handleDelete = useCallback(async () => {
    if (actionTarget === null) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const target = actionTarget;
    setConfirmDelete(false);
    setActionVisible(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
      () => {
        /* ignore — haptics unavailable */
      },
    );
    try {
      await remove(target.id);
    } catch (error: unknown) {
      console.warn('[IronLog] Failed to delete the exercise.', error);
    }
  }, [actionTarget, confirmDelete, remove]);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<Exercise>) => (
      <ExerciseRow
        exercise={item}
        onLongPress={openActions}
        onPress={openExercise}
      />
    ),
    [openActions, openExercise],
  );

  const keyExtractor = useCallback((exercise: Exercise) => exercise.id, []);

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: theme.colors.bg,
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {/* Header --------------------------------------------------------- */}
      <View style={styles.header}>
        <FadeIn>
          <View style={styles.headerRow}>
            <View style={styles.headerText}>
              <Text
                accessibilityRole="header"
                numberOfLines={1}
                style={[styles.headerTitle, { color: theme.colors.text }]}
              >
                Exercises
              </Text>
              <Text
                style={[
                  styles.headerSubtitle,
                  { color: theme.colors.textSecondary },
                ]}
              >
                {countLabel(exercises.length)}
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Create exercise"
              hitSlop={spacing.sm}
              onPress={openCreate}
              style={({ pressed }) => [
                styles.createButton,
                { backgroundColor: theme.colors.accent },
                pressed && styles.pressed,
              ]}
            >
              <PlusIcon size={22} color={theme.colors.onAccent} />
            </Pressable>
          </View>
        </FadeIn>

        {/* Search ------------------------------------------------------- */}
        <FadeIn delay={STAGGER_MS}>
          <View
            style={[
              styles.searchBar,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <SearchIcon size={18} color={theme.colors.textMuted} />
            <TextInput
              accessibilityLabel="Search exercises"
              accessibilityRole="search"
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="while-editing"
              onChangeText={setQuery}
              placeholder="Search exercises"
              placeholderTextColor={theme.colors.textMuted}
              returnKeyType="search"
              style={[styles.searchInput, { color: theme.colors.text }]}
              value={query}
            />
          </View>
        </FadeIn>

        {/* Muscle group filter ------------------------------------------ */}
        <FadeIn delay={STAGGER_MS * 2}>
          <View style={styles.chipScrollWrap}>
          <ScrollView
            horizontal
            bounces={false}
            contentContainerStyle={styles.chipRow}
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
          >
            <Chip
              label="All"
              onPress={() => setMuscleGroup('all')}
              selected={muscleGroup === 'all'}
            />
            {MUSCLE_GROUPS.map((option) => (
              <Chip
                key={option.value}
                label={option.label}
                onPress={() => setMuscleGroup(option.value)}
                selected={muscleGroup === option.value}
              />
            ))}
          </ScrollView>

          <ScrollEdgeFade />
          </View>
          {/* Equipment filter ------------------------------------------- */}
          <View style={styles.chipScrollWrap}>
          <ScrollView
            horizontal
            bounces={false}
            contentContainerStyle={styles.chipRow}
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
          >
            <Chip
              label="Any"
              onPress={() => setEquipment('any')}
              selected={equipment === 'any'}
            />
            {EQUIPMENT.map((option) => (
              <Chip
                key={option.value}
                label={option.label}
                onPress={() => setEquipment(option.value)}
                selected={equipment === option.value}
              />
            ))}
          </ScrollView>
          <ScrollEdgeFade />
          </View>
        </FadeIn>

        {/* One-time affordance hint ------------------------------------- */}
        <Text style={[styles.hint, { color: theme.colors.textMuted }]}>
          Tap any movement to view history, edit, or log sets.
        </Text>
      </View>

      {/* List ----------------------------------------------------------- */}
      <FlatList
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: insets.bottom + spacing.xxl },
          filtered.length === 0 && styles.listContentEmpty,
        ]}
        data={filtered}
        initialNumToRender={24}
        ItemSeparatorComponent={ExerciseSeparator}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        keyExtractor={keyExtractor}
        ListEmptyComponent={
          loading && exercises.length === 0 ? (
            <Text style={[styles.loadingNote, { color: theme.colors.textMuted }]}>
              Loading your library…
            </Text>
          ) : (
            <EmptyState
              actionLabel="Create exercise"
              glyph="+"
              message="Clear the filters or create your own exercise."
              onAction={openCreate}
              title="No movements match"
            />
          )
        }
        maxToRenderPerBatch={16}
        removeClippedSubviews
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        style={styles.list}
        windowSize={9}
      />

      {/* Create / edit sheet -------------------------------------------- */}
      <ExerciseFormSheet
        initial={formTarget}
        onClose={closeForm}
        visible={formVisible}
      />

      {/* Long-press actions --------------------------------------------- */}
      <Sheet
        onClose={closeActions}
        title={actionTarget === null ? 'Exercise' : actionTarget.name}
        visible={actionVisible}
      >
        {actionTarget === null ? null : (
          <View>
            <Text
              style={[styles.sheetMeta, { color: theme.colors.textSecondary }]}
            >
              {muscleGroupLabel(actionTarget.muscleGroup)}
              {' · '}
              {equipmentLabel(actionTarget.equipment)}
              {actionTarget.isCustom ? ' · Custom' : ' · Library'}
            </Text>

            <View
              style={[
                styles.sheetActions,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <ListRow onPress={startEdit} showChevron title="Edit" />
              <Divider />
              <ListRow
                destructive
                onPress={() => {
                  void handleDelete();
                }}
                subtitle="Removes it from your library and from past sessions' sets."
                title={
                  confirmDelete ? 'Tap again to confirm' : 'Delete exercise'
                }
              />
            </View>
          </View>
        )}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  headerText: {
    flex: 1,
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
  createButton: {
    width: CREATE_BUTTON_SIZE,
    height: CREATE_BUTTON_SIZE,
    minWidth: minTouchTarget,
    minHeight: minTouchTarget,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
    marginLeft: spacing.md,
  },
  pressed: {
    opacity: 0.8,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: fontSizes.body,
    paddingVertical: spacing.sm,
  },
  chipScrollWrap: {
    position: 'relative',
  },
  chipRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingTop: spacing.md,
  },
  hint: {
    marginTop: spacing.md,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.regular,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: layout.screenPadding,
  },
  listContentEmpty: {
    flexGrow: 1,
  },
  loadingNote: {
    marginTop: spacing.xxl,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.regular,
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    paddingVertical: spacing.sm,
  },
  rowText: {
    flex: 1,
    marginRight: spacing.md,
  },
  rowName: {
    fontSize: fontSizes.body,
    fontWeight: fontWeights.semibold,
  },
  rowMeta: {
    marginTop: spacing.xxs,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  customBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radius.pill,
  },
  customLabel: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  chevron: {
    marginLeft: spacing.md,
    justifyContent: 'center',
  },
  sheetMeta: {
    marginBottom: spacing.md,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.medium,
  },
  sheetActions: {
    borderWidth: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
});
