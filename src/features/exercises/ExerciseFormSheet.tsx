/**
 * Create/edit sheet for an exercise.
 *
 * Kept as a component (not a screen) so it can be opened from the library, from
 * the active workout and from the summary without pushing a route. Validation is
 * inline: the name must be at least two characters after trimming.
 */

import { memo, useCallback, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Divider } from '@/components/ui/Divider';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Sheet } from '@/components/ui/Sheet';
import {
  EQUIPMENT,
  MUSCLE_GROUPS,
  type Equipment,
  type Exercise,
  type MuscleGroup,
} from '@/domain/types';
import { useExercises } from '@/features/exercises/useExercises';
import {
  fontSizes,
  fontWeights,
  lineHeights,
  radius,
  spacing,
  useTheme,
} from '@/theme';

/** Minimum accepted length of a trimmed exercise name. */
const MIN_NAME_LENGTH = 2;

export interface ExerciseFormSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Called with the created or updated exercise after a successful save. */
  onSaved?: (exercise: Exercise) => void;
  /** Existing exercise to edit; omit to create a new one. */
  initial?: Exercise;
}

const CARDIO_NOTE_PLACEHOLDER = 'Optional cues, setup notes, reminders...';

function ExerciseFormSheetComponent({
  visible,
  onClose,
  onSaved,
  initial,
}: ExerciseFormSheetProps) {
  const theme = useTheme();
  const { colors } = theme;
  const { create, update } = useExercises();

  const [name, setName] = useState('');
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup>('chest');
  const [equipment, setEquipment] = useState<Equipment>('barbell');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  // Re-seed the form whenever the sheet opens or the edit target changes.
  // The key uses the target's primitive fields rather than the object itself, so
  // a parent re-render that recreates an equal `initial` does not wipe what the
  // user has already typed.
  //
  // The reseed is expressed as React's "adjust state while rendering" pattern
  // instead of a `useEffect`: the setState calls run during this component's own
  // render, guarded by a comparison against the previously seeded key, so React
  // re-renders immediately and never commits the stale values — no effect, no
  // extra commit, and no cascading render.
  const initialId = initial?.id;
  const initialName = initial?.name;
  const initialMuscleGroup = initial?.muscleGroup;
  const initialEquipment = initial?.equipment;
  const initialNotes = initial?.notes;
  const seedKey = visible
    ? JSON.stringify([
        initialId ?? '',
        initialName ?? '',
        initialMuscleGroup ?? '',
        initialEquipment ?? '',
        initialNotes ?? '',
      ])
    : null;
  const [seededKey, setSeededKey] = useState<string | null>(null);

  if (seedKey !== seededKey) {
    setSeededKey(seedKey);
    if (seedKey !== null) {
      setName(initialName ?? '');
      setMuscleGroup(initialMuscleGroup ?? 'chest');
      setEquipment(initialEquipment ?? 'barbell');
      setNotes(initialNotes ?? '');
      setError(undefined);
      setSaving(false);
    }
  }

  const title = initial ? 'Edit Exercise' : 'New Exercise';

  const trimmedName = name.trim();
  const nameIsValid = trimmedName.length >= MIN_NAME_LENGTH;

  const handleSave = useCallback(async () => {
    if (!nameIsValid) {
      setError(`Enter a name with at least ${MIN_NAME_LENGTH} characters.`);
      return;
    }

    setSaving(true);
    setError(undefined);
    const trimmedNotes = notes.trim();
    try {
      let saved: Exercise;
      if (initial) {
        await update(initial.id, {
          name: trimmedName,
          muscleGroup,
          equipment,
          ...(trimmedNotes === '' ? {} : { notes: trimmedNotes }),
        });
        // The repository returns the stored entity, but the hook only resolves
        // the patch result, so mirror the applied values onto the source.
        saved = {
          ...initial,
          name: trimmedName,
          muscleGroup,
          equipment,
          ...(trimmedNotes === '' ? {} : { notes: trimmedNotes }),
        };
      } else {
        saved = await create({
          name: trimmedName,
          muscleGroup,
          equipment,
          ...(trimmedNotes === '' ? {} : { notes: trimmedNotes }),
        });
      }

      onSaved?.(saved);
      onClose();
    } catch (saveError: unknown) {
      console.warn('[IronLog] Failed to save exercise.', saveError);
      setError('Could not save the exercise. Please try again.');
    } finally {
      setSaving(false);
    }
  }, [
    nameIsValid,
    initial,
    trimmedName,
    muscleGroup,
    equipment,
    notes,
    create,
    update,
    onSaved,
    onClose,
  ]);

  const inputStyle = [
    styles.input,
    {
      backgroundColor: colors.surfaceElevated,
      borderColor: colors.border,
      color: colors.text,
    },
  ];

  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? spacing.huge : 0}
        style={styles.flex}
      >
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Name</Text>
          <TextInput
            accessibilityLabel="Exercise name"
            autoCapitalize="words"
            autoCorrect={false}
            onChangeText={(next) => {
              setName(next);
              if (error) setError(undefined);
            }}
            placeholder="e.g. Barbell Bench Press"
            placeholderTextColor={colors.textMuted}
            returnKeyType="done"
            style={inputStyle}
            value={name}
          />
          {error ? (
            <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
              {error}
            </Text>
          ) : (
            <Text style={[styles.hint, { color: colors.textMuted }]}>
              At least {MIN_NAME_LENGTH} characters.
            </Text>
          )}
        </View>

        <Divider style={styles.divider} />

        <View style={styles.field}>
          <SectionHeader title="Muscle group" />
          <View style={styles.chipRow}>
            {MUSCLE_GROUPS.map((option) => (
              <Chip
                key={option.value}
                label={option.label}
                selected={muscleGroup === option.value}
                onPress={() => setMuscleGroup(option.value)}
              />
            ))}
          </View>
        </View>

        <View style={styles.field}>
          <SectionHeader title="Equipment" />
          <View style={styles.chipRow}>
            {EQUIPMENT.map((option) => (
              <Chip
                key={option.value}
                label={option.label}
                selected={equipment === option.value}
                onPress={() => setEquipment(option.value)}
              />
            ))}
          </View>
        </View>

        <Divider style={styles.divider} />

        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>
            Notes (optional)
          </Text>
          <TextInput
            accessibilityLabel="Exercise notes"
            multiline
            numberOfLines={4}
            onChangeText={setNotes}
            placeholder={CARDIO_NOTE_PLACEHOLDER}
            placeholderTextColor={colors.textMuted}
            style={[inputStyle, styles.multiline]}
            textAlignVertical="top"
            value={notes}
          />
        </View>

        <View style={styles.actions}>
          <Button
            disabled={saving}
            fullWidth
            label={initial ? 'Save Changes' : 'Create Exercise'}
            loading={saving}
            onPress={() => {
              void handleSave();
            }}
          />
          <Button
            disabled={saving}
            fullWidth
            label="Cancel"
            onPress={onClose}
            variant="ghost"
          />
        </View>
      </KeyboardAvoidingView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  field: {
    marginBottom: spacing.lg,
  },
  label: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.semibold,
    marginBottom: spacing.sm,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: fontSizes.body,
  },
  multiline: {
    minHeight: 100,
    lineHeight: lineHeights.normal,
  },
  hint: {
    marginTop: spacing.sm,
    fontSize: fontSizes.caption,
  },
  error: {
    marginTop: spacing.sm,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.medium,
  },
  divider: {
    marginBottom: spacing.lg,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  actions: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
});

export const ExerciseFormSheet = memo(ExerciseFormSheetComponent);
