import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BarChart, LineChart } from '@/components/charts';
import {
  Button,
  Card,
  Chip,
  Divider,
  EmptyState,
  FadeIn,
  ListRow,
  ProgressRing,
  Screen,
  SectionHeader,
  SegmentedControl,
  Sheet,
  StatTile,
  Stepper,
} from '@/components/ui';
import {
  fontFamily,
  fontSizes,
  fontWeights,
  layout,
  spacing,
  tabularNums,
  useTheme,
} from '@/theme';

const SEGMENTS = [
  { label: 'Week', value: 'week' },
  { label: 'Month', value: 'month' },
  { label: 'Quarter', value: 'quarter' },
  { label: 'Year', value: 'year' },
];

const LINE_DATA = [
  { x: 0, y: 135, label: 'Mon' },
  { x: 1, y: 140, label: 'Tue' },
  { x: 2, y: 132, label: 'Wed' },
  { x: 3, y: 150, label: 'Thu' },
  { x: 4, y: 155, label: 'Fri' },
  { x: 5, y: 148, label: 'Sat' },
  { x: 6, y: 160, label: 'Sun' },
];

const BAR_DATA = [
  { label: 'Mon', value: 4200 },
  { label: 'Tue', value: 6800 },
  { label: 'Wed', value: 5100 },
  { label: 'Thu', value: 7400 },
  { label: 'Fri', value: 8900 },
  { label: 'Sat', value: 3000 },
  { label: 'Sun', value: 0 },
];

/**
 * Development-only catalog rendering every UI primitive and chart.
 * Not wired into the router — mount it manually when inspecting the system.
 */
export function ComponentGallery() {
  const theme = useTheme();
  const { colors } = theme;

  const [weight, setWeight] = useState(80);
  const [reps, setReps] = useState(8);
  const [segment, setSegment] = useState('week');
  const [chip, setChip] = useState('push');
  const [selectedPoint, setSelectedPoint] = useState(6);
  const [sheetVisible, setSheetVisible] = useState(false);

  return (
    <Screen>
      <View style={styles.pageHeader}>
        <Text style={[styles.pageTitle, { color: colors.text }]}>
          Component gallery
        </Text>
        <Text style={[styles.pageSubtitle, { color: colors.textSecondary }]}>
          Every IronLog primitive in one place.
        </Text>
      </View>

      {/* Typography ------------------------------------------------------ */}
      <View style={styles.section}>
        <SectionHeader
          title="Typography"
          subtitle="System SF Pro with tabular numerals"
        />
        <Card>
          <Text style={[styles.display, { color: colors.text }]}>12,480</Text>
          <Text style={[styles.hint, { color: colors.textMuted }]}>
            Display / bold / tabular
          </Text>
          <Divider inset={0} />
          <View style={styles.typeRow}>
            <Text style={[styles.typeTitle, { color: colors.text }]}>
              Title
            </Text>
            <Text style={[styles.typeBody, { color: colors.textSecondary }]}>
              Body copy uses the secondary text colour.
            </Text>
            <Text style={[styles.typeCaption, { color: colors.textMuted }]}>
              CAPTION / MUTED
            </Text>
          </View>
        </Card>
      </View>

      {/* Buttons --------------------------------------------------------- */}
      <View style={styles.section}>
        <SectionHeader title="Buttons" />
        <View style={styles.stack}>
          <Button label="Start workout" onPress={() => undefined} fullWidth />
          <Button
            label="Secondary action"
            variant="secondary"
            onPress={() => undefined}
            fullWidth
          />
          <Button
            label="Ghost action"
            variant="ghost"
            onPress={() => undefined}
            fullWidth
          />
          <Button
            label="Delete workout"
            variant="danger"
            onPress={() => undefined}
            fullWidth
          />
          <View style={styles.row}>
            <View style={styles.rowItem}>
              <Button
                label="Medium"
                size="md"
                variant="secondary"
                onPress={() => undefined}
                fullWidth
              />
            </View>
            <View style={styles.rowItem}>
              <Button
                label="Loading"
                size="md"
                loading
                onPress={() => undefined}
                fullWidth
              />
            </View>
          </View>
          <Button
            label="Disabled"
            disabled
            onPress={() => undefined}
            fullWidth
          />
        </View>
      </View>

      {/* Stats ----------------------------------------------------------- */}
      <View style={styles.section}>
        <SectionHeader title="Stat tiles" action={{ label: 'See all', onPress: () => undefined }} />
        <View style={styles.row}>
          <StatTile
            label="Volume"
            value="12,480"
            unit="kg"
            delta="+4.2%"
            deltaPositive
          />
          <View style={styles.rowGap} />
          <StatTile
            label="Sessions"
            value="5"
            delta="-1"
            deltaPositive={false}
          />
        </View>
      </View>

      {/* Stepper --------------------------------------------------------- */}
      <View style={styles.section}>
        <SectionHeader title="Stepper" subtitle="Tap or hold to change" />
        <Card>
          <Stepper
            label="weight"
            value={weight}
            onChange={setWeight}
            step={2.5}
            min={0}
            max={400}
            decimals={1}
            unit="kg"
          />
          <View style={styles.stepperGap} />
          <Divider />
          <View style={styles.stepperGap} />
          <Stepper
            label="reps"
            value={reps}
            onChange={setReps}
            step={1}
            min={1}
            max={50}
            decimals={0}
            unit="reps"
          />
        </Card>
      </View>

      {/* Progress ring --------------------------------------------------- */}
      <View style={styles.section}>
        <SectionHeader title="Progress ring" />
        <Card>
          <View style={styles.ringRow}>
            <ProgressRing progress={0.72} size={92} strokeWidth={8}>
              <Text style={[styles.ringValue, { color: colors.text }]}>
                72%
              </Text>
            </ProgressRing>
            <ProgressRing progress={0.35} size={64} strokeWidth={6} />
            <ProgressRing progress={1} size={64} strokeWidth={6} />
            <ProgressRing progress={0} size={64} strokeWidth={6} />
          </View>
        </Card>
      </View>

      {/* Chips ----------------------------------------------------------- */}
      <View style={styles.section}>
        <SectionHeader title="Chips" />
        <View style={styles.chipRow}>
          <Chip
            label="Push"
            count={12}
            selected={chip === 'push'}
            onPress={() => setChip('push')}
          />
          <Chip
            label="Pull"
            count={9}
            selected={chip === 'pull'}
            onPress={() => setChip('pull')}
          />
          <Chip
            label="Legs"
            selected={chip === 'legs'}
            onPress={() => setChip('legs')}
          />
        </View>
      </View>

      {/* Segmented ------------------------------------------------------- */}
      <View style={styles.section}>
        <SectionHeader title="Segmented control" />
        <SegmentedControl
          options={SEGMENTS}
          value={segment}
          onChange={setSegment}
        />
      </View>

      {/* List rows ------------------------------------------------------- */}
      <View style={styles.section}>
        <SectionHeader title="List rows" />
        <Card padded={false}>
          <ListRow
            title="Units"
            subtitle="Used for all weight input"
            value="Kilograms"
            showChevron
            onPress={() => undefined}
          />
          <Divider inset={layout.cardPadding} />
          <ListRow
            title="Rest timer"
            value="90s"
            showChevron
            onPress={() => undefined}
          />
          <Divider inset={layout.cardPadding} />
          <ListRow
            title="Haptics"
            right={
              <Text style={[styles.rowRight, { color: colors.textSecondary }]}>
                On
              </Text>
            }
          />
          <Divider inset={layout.cardPadding} />
          <ListRow
            title="Delete all data"
            destructive
            onPress={() => undefined}
          />
        </Card>
      </View>

      {/* Charts --------------------------------------------------------- */}
      <View style={styles.section}>
        <SectionHeader title="Line chart" subtitle="Estimated 1RM over time" />
        <Card>
          <LineChart
            data={LINE_DATA}
            height={180}
            selectedIndex={selectedPoint}
            onPointPress={setSelectedPoint}
            yFormatter={(value) => `${Math.round(value)}`}
          />
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Bar chart" subtitle="Weekly volume" />
        <Card>
          <BarChart
            data={BAR_DATA}
            height={180}
            valueFormatter={(value) =>
              value >= 1000 ? `${Math.round(value / 100) / 10}k` : String(value)
            }
          />
        </Card>
      </View>

      {/* Empty state ----------------------------------------------------- */}
      <View style={styles.section}>
        <SectionHeader title="Empty state" />
        <Card padded={false}>
          <EmptyState
            title="Your first lift starts here"
            message="Log a set to start tracking volume, personal records, and progress trends."
            actionLabel="Start a workout"
            onAction={() => undefined}
          />
        </Card>
      </View>

      {/* Fade in + sheet ------------------------------------------------- */}
      <View style={styles.section}>
        <SectionHeader title="Motion" />
        <FadeIn delay={60}>
          <Card>
            <Text style={[styles.typeBody, { color: colors.textSecondary }]}>
              This card fades and lifts into place on mount. Reduce Motion is
              respected.
            </Text>
          </Card>
        </FadeIn>
        <View style={styles.stepperGap} />
        <Button
          label="Open sheet"
          variant="secondary"
          onPress={() => setSheetVisible(true)}
          fullWidth
        />
      </View>

      <Sheet
        visible={sheetVisible}
        onClose={() => setSheetVisible(false)}
        title="Plate calculator"
      >
        <Text style={[styles.typeBody, { color: colors.textSecondary }]}>
          Per-side loading for a {weight} kg lift.
        </Text>
        <View style={styles.stepperGap} />
        <ListRow title="Bar" value="20 kg" />
        <Divider />
        <ListRow title="Per side" value="30 kg" />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pageHeader: {
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
  },
  pageTitle: {
    fontSize: fontSizes.largeTitle,
    fontWeight: fontWeights.bold,
    letterSpacing: -0.5,
  },
  pageSubtitle: {
    marginTop: spacing.xs,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.regular,
  },
  section: {
    marginBottom: layout.sectionGap,
  },
  stack: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  rowItem: {
    flex: 1,
  },
  rowGap: {
    width: spacing.md,
  },
  display: {
    fontSize: fontSizes.display,
    fontWeight: fontWeights.bold,
    fontFamily: fontFamily.mono,
    letterSpacing: -1,
    ...tabularNums,
  },
  hint: {
    marginTop: spacing.xs,
    marginBottom: spacing.md,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.medium,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  typeRow: {
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  typeTitle: {
    fontSize: fontSizes.title3,
    fontWeight: fontWeights.semibold,
  },
  typeBody: {
    fontSize: fontSizes.body,
    fontWeight: fontWeights.regular,
  },
  typeCaption: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.6,
  },
  stepperGap: {
    height: spacing.lg,
  },
  ringRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  ringValue: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
    ...tabularNums,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  rowRight: {
    fontSize: fontSizes.body,
  },
});
