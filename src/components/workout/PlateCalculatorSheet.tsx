import * as Haptics from 'expo-haptics';
import { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Card, SegmentedControl, Sheet, Stepper } from '@/components/ui';
import {
  BAR_WEIGHT_PRESETS,
  calculateBarbellPlates,
  defaultBarWeight,
} from '@/domain/plateCalculator';
import type { WeightUnit } from '@/lib/units';
import {
  fontFamily,
  fontSizes,
  fontWeights,
  radius,
  spacing,
  tabularNums,
  useTheme,
} from '@/theme';

export interface PlateCalculatorSheetProps {
  visible: boolean;
  onClose: () => void;
  unit: WeightUnit;
  /** Optional initial target weight in the user's display unit. */
  initialTargetWeight?: number;
}

/** Visual plate color & proportional diameter/thickness following IPF/IWF palettes. */
function plateVisual(
  weight: number,
  unit: WeightUnit,
): { bg: string; fg: string; height: number; width: number } {
  const kgEq = unit === 'kg' ? weight : weight / 2.20462;
  if (kgEq >= 24) return { bg: '#E53935', fg: '#FFFFFF', height: 84, width: 28 }; // 25 kg
  if (kgEq >= 19) return { bg: '#1E88E5', fg: '#FFFFFF', height: 76, width: 26 }; // 20 kg / 45 lb
  if (kgEq >= 14) return { bg: '#FDD835', fg: '#111116', height: 64, width: 22 }; // 15 kg / 35 lb
  if (kgEq >= 9.5) return { bg: '#43A047', fg: '#FFFFFF', height: 54, width: 20 }; // 10 kg / 25 lb
  if (kgEq >= 4.2) return { bg: '#F5F5F7', fg: '#111116', height: 42, width: 18 }; // 5 kg / 10 lb
  if (kgEq >= 2) return { bg: '#5C5C6E', fg: '#FFFFFF', height: 34, width: 16 }; // 2.5 kg / 5 lb
  return { bg: '#3E3E4C', fg: '#FFFFFF', height: 26, width: 14 }; // 1.25 kg / 2.5 lb
}

const QUICK_PRESETS: Record<WeightUnit, readonly number[]> = {
  kg: [60, 80, 100, 120, 140],
  lbs: [135, 185, 225, 275, 315],
};

/**
 * Interactive barbell plate calculator presented as a page sheet from the
 * active workout screen. Shows a colour-coded sleeve diagram and exact
 * per-side plate counts so lifters can load the bar in seconds.
 */
function PlateCalculatorSheetComponent({
  visible,
  onClose,
  unit,
  initialTargetWeight,
}: PlateCalculatorSheetProps) {
  const theme = useTheme();
  const { colors } = theme;

  const defaultTarget = unit === 'kg' ? 100 : 225;
  const [targetWeight, setTargetWeight] = useState<number>(
    initialTargetWeight && initialTargetWeight > 0 ? initialTargetWeight : defaultTarget,
  );
  const [barWeight, setBarWeight] = useState<number>(defaultBarWeight(unit));

  const step = unit === 'kg' ? 2.5 : 5;
  const maxWeight = unit === 'kg' ? 400 : 900;

  const barOptions = useMemo(
    () =>
      BAR_WEIGHT_PRESETS[unit].map((w) => ({
        label: `${w} ${unit} bar`,
        value: String(w),
      })),
    [unit],
  );

  const calc = useMemo(
    () => calculateBarbellPlates(targetWeight, unit, barWeight),
    [targetWeight, unit, barWeight],
  );

  // Flatten per-side plates into individual discs for the visual sleeve diagram.
  const sleevePlates = useMemo(() => {
    const discs: { key: string; weight: number }[] = [];
    for (const item of calc.perSide) {
      for (let i = 0; i < item.countPerSide; i++) {
        discs.push({ key: `${item.weight}-${i}`, weight: item.weight });
      }
    }
    return discs;
  }, [calc.perSide]);

  return (
    <Sheet visible={visible} onClose={onClose} title="Plate calculator">
      <View style={styles.content}>
        {/* Target weight stepper */}
        <Card style={styles.card}>
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
            TARGET WEIGHT ({unit.toUpperCase()})
          </Text>
          <Stepper
            value={targetWeight}
            onChange={setTargetWeight}
            step={step}
            min={0}
            max={maxWeight}
            unit={unit}
            decimals={unit === 'kg' ? 1 : 0}
                      />
          <View style={styles.presetRow}>
            {QUICK_PRESETS[unit].map((preset) => {
              const active = targetWeight === preset;
              return (
                <Pressable
                  key={preset}
                  accessibilityRole="button"
                  accessibilityLabel={`Set target to ${preset} ${unit}`}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setTargetWeight(preset);
                  }}
                  style={({ pressed }) => [
                    styles.presetChip,
                    {
                      backgroundColor: active ? colors.accentMuted : colors.surfaceElevated,
                      borderColor: active ? colors.accent : colors.border,
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.presetText,
                      { color: active ? colors.accent : colors.textSecondary },
                    ]}
                  >
                    {preset}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* Bar weight selector */}
        <View style={styles.barSelector}>
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
            BARBELL
          </Text>
          <SegmentedControl
            options={barOptions}
            value={String(barWeight)}
            onChange={(val) => {
              Haptics.selectionAsync().catch(() => {});
              setBarWeight(Number(val));
            }}
          />
        </View>

        {/* Visual barbell sleeve diagram */}
        <Card style={styles.card}>
          <View style={styles.diagramHeader}>
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
              PER SIDE
            </Text>
            <Text style={[styles.perSideTotal, { color: colors.accent }]}>
              {`${calc.perSideWeight}\u2009${unit} / side`}
            </Text>
          </View>

          <View style={[styles.barbellStage, { backgroundColor: colors.surfaceSunken, borderColor: colors.border }]}>
            {/* Shaft */}
            <View style={[styles.barShaft, { backgroundColor: colors.borderStrong }]} />
            {/* Collar */}
            <View style={[styles.barCollar, { backgroundColor: colors.textMuted }]} />
            {/* Plates */}
            <View style={styles.platesRow}>
              {sleevePlates.length === 0 ? (
                <Text style={[styles.barOnlyLabel, { color: colors.textMuted }]}>
                  Empty bar ({calc.barWeight} {unit})
                </Text>
              ) : (
                sleevePlates.map((disc) => {
                  const vis = plateVisual(disc.weight, unit);
                  return (
                    <View
                      key={disc.key}
                      style={[
                        styles.plateDisc,
                        {
                          backgroundColor: vis.bg,
                          height: vis.height,
                          width: vis.width,
                        },
                      ]}
                    >
                      <Text style={[styles.plateDiscText, { color: vis.fg }]}>
                        {disc.weight}
                      </Text>
                    </View>
                  );
                })
              )}
            </View>
            {/* Sleeve end */}
            <View style={[styles.barSleeveEnd, { backgroundColor: colors.borderStrong }]} />
          </View>

          {/* Breakdown list */}
          {calc.perSide.length > 0 ? (
            <View style={styles.breakdownList}>
              {calc.perSide.map((item) => {
                const vis = plateVisual(item.weight, unit);
                return (
                  <View
                    key={item.weight}
                    style={[styles.breakdownRow, { borderTopColor: colors.border }]}
                  >
                    <View style={styles.breakdownLeft}>
                      <View style={[styles.plateSwatch, { backgroundColor: vis.bg }]} />
                      <Text style={[styles.breakdownWeight, { color: colors.text }]}>
                        {`${item.weight}\u2009${unit}`}
                      </Text>
                    </View>
                    <Text style={[styles.breakdownCount, { color: colors.textSecondary }]}>
                      {item.countPerSide}× per side
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}

          {calc.remainder > 0 ? (
            <View style={[styles.remainderBanner, { backgroundColor: colors.warningMuted }]}>
              <Text style={[styles.remainderText, { color: colors.warning }]}>
                Loaded {calc.achievedWeight} {unit} ({calc.remainder} {unit} under target — smallest plate pair is {unit === 'kg' ? '2.5 kg' : '5 lb'}).
              </Text>
            </View>
          ) : null}
        </Card>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  card: {
    gap: spacing.md,
  },
  barSelector: {
    gap: spacing.sm,
  },
  sectionLabel: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.9,
  },
  presetRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  presetChip: {
    flex: 1,
    minWidth: 52,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: 'center',
  },
  presetText: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  diagramHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  perSideTotal: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.bold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  barbellStage: {
    minHeight: 96,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  barShaft: {
    width: 28,
    height: 8,
    borderTopLeftRadius: 4,
    borderBottomLeftRadius: 4,
  },
  barCollar: {
    width: 8,
    height: 24,
    borderRadius: 2,
    marginRight: 2,
  },
  platesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minHeight: 72,
    paddingHorizontal: spacing.xs,
  },
  plateDisc: {
    minWidth: 24,
    paddingHorizontal: 3,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plateDiscText: {
    fontSize: 10,
    fontWeight: fontWeights.bold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  barOnlyLabel: {
    fontSize: fontSizes.footnote,
    paddingHorizontal: spacing.md,
  },
  barSleeveEnd: {
    width: 22,
    height: 10,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
    marginLeft: 2,
  },
  breakdownList: {
    marginTop: spacing.xs,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  breakdownLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  plateSwatch: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  breakdownWeight: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  breakdownCount: {
    fontSize: fontSizes.footnote,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  remainderBanner: {
    padding: spacing.sm,
    borderRadius: radius.sm,
  },
  remainderText: {
    fontSize: fontSizes.caption,
    lineHeight: 16,
  },
  pressed: {
    opacity: 0.7,
  },
});

export const PlateCalculatorSheet = memo(PlateCalculatorSheetComponent);
