/**
 * "Data & backup" sheet, opened from Settings → Data.
 *
 * Everything in here is file- or clipboard-based; there is no network. The
 * restore path is two-step on purpose: choosing a file only shows what it
 * contains, and nothing is written until the user confirms the replace.
 */

import { memo, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  CopyIcon,
  DocumentIcon,
  DownloadIcon,
  RefreshIcon,
  ShareIcon,
} from '@/components/icons';
import { Button, Card, Divider, Sheet } from '@/components/ui';
import {
  countStoredMeasurements,
  type BackupCounts,
  type ParsedBackup,
} from '@/features/backup/backup';
import { useBackup } from '@/features/backup/useBackup';
import {
  fontSizes,
  fontWeights,
  lineHeights,
  spacing,
  tabularNums,
  useTheme,
} from '@/theme';

export interface BackupSheetProps {
  visible: boolean;
  onClose: () => void;
}

/** One "label — value" line of the restore preview. */
function CountRow({ label, value }: { label: string; value: number }) {
  const { colors } = useTheme();
  return (
    <View style={styles.countRow}>
      <Text style={[styles.countLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.countValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

/** All counters of a parsed backup, in a stable order. */
function RestoreCounts({ counts }: { counts: BackupCounts }) {
  return (
    <View style={styles.countGrid}>
      <CountRow label="Sessions" value={counts.sessions} />
      <CountRow label="Exercises" value={counts.exercises} />
      <CountRow label="Weigh-ins" value={counts.bodyWeights} />
      <CountRow label="Measurements" value={counts.measurements} />
      <CountRow label="Records" value={counts.personalRecords} />
    </View>
  );
}

/** `1 measurement` / `3 measurements`. */
function pluralMeasurements(count: number): string {
  return `${count} ${count === 1 ? 'measurement' : 'measurements'}`;
}

/**
 * Warns when a replace would drop stored measurement sessions.
 *
 * Restoring is a replace, so a file that carries fewer measurements than the
 * phone currently holds removes the rest. That is easy to miss in a counts
 * list, so it gets its own line — and it is the only warning here that talks
 * about data the user cannot get back from the file they picked.
 */
function MeasurementLossWarning({ incoming, stored }: { incoming: number; stored: number }) {
  const { colors } = useTheme();
  if (incoming >= stored) return null;

  const contains =
    incoming === 0
      ? 'This file contains no measurements'
      : `This file contains ${pluralMeasurements(incoming)}`;

  return (
    <Text style={[styles.lossWarning, { color: colors.warning }]}>
      {`${contains}; your ${pluralMeasurements(stored)} will be removed.`}
    </Text>
  );
}

/** Status line shared by success and failure, so the sheet never jumps. */
function StatusLine({ error, message }: { error: string | null; message: string | null }) {
  const { colors } = useTheme();
  if (error === null && message === null) return null;

  return (
    <Text
      accessibilityLiveRegion="polite"
      accessibilityRole={error === null ? 'text' : 'alert'}
      style={[styles.status, { color: error === null ? colors.success : colors.danger }]}
    >
      {error ?? message}
    </Text>
  );
}

function BackupSheetComponent({ visible, onClose }: BackupSheetProps) {
  const { colors } = useTheme();
  const {
    busy,
    message,
    error,
    pendingRestore,
    exportJson,
    copyJson,
    exportCsv,
    chooseRestore,
    confirmRestore,
    cancelRestore,
    reset,
  } = useBackup();

  /**
   * Measurement sessions currently on this phone, read only while a file is
   * pending so the preview can warn about a loss before anything is written.
   *
   * The count is stored together with the file it was read for. Comparing that
   * identity — rather than clearing state when the preview closes — keeps a
   * previous file's count from ever being shown against a new one, and avoids a
   * synchronous `setState` in the effect below.
   */
  const [localCount, setLocalCount] = useState<{
    pending: ParsedBackup;
    count: number;
  } | null>(null);

  useEffect(() => {
    if (pendingRestore === null) return undefined;

    const parsed = pendingRestore;
    let active = true;
    void countStoredMeasurements()
      .then((count) => {
        if (active) setLocalCount({ pending: parsed, count });
      })
      // A failed count simply hides the warning; the count list still shows the
      // incoming numbers, and the replace dialog is not blocked by a read error.
      .catch(() => {
        if (active) setLocalCount(null);
      });

    return () => {
      active = false;
    };
  }, [pendingRestore]);

  const storedMeasurements =
    pendingRestore !== null && localCount !== null && localCount.pending === pendingRestore
      ? localCount.count
      : null;

  /** Closing the sheet drops stale status lines and any unconfirmed preview. */
  const handleClose = () => {
    cancelRestore();
    reset();
    onClose();
  };

  return (
    <Sheet onClose={handleClose} title="Data & backup" visible={visible}>
      <Text style={[styles.intro, { color: colors.textSecondary }]}>
        IronLog keeps everything on this phone. A backup is a single JSON file
        you can store wherever you keep important files — it is the only way to
        move your training history to a new device.
      </Text>

      <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Back up</Text>
      <View style={styles.buttonStack}>
        <Button
          disabled={busy}
          fullWidth
          icon={<ShareIcon size={18} color={colors.onAccent} />}
          label="Share JSON backup"
          loading={busy}
          onPress={() => {
            void exportJson();
          }}
        />
        <View style={styles.buttonRow}>
          <Button
            disabled={busy}
            fullWidth
            icon={<CopyIcon size={16} color={colors.text} />}
            label="Copy JSON"
            onPress={() => {
              void copyJson();
            }}
            size="md"
            style={styles.flex}
            variant="secondary"
          />
          <Button
            disabled={busy}
            fullWidth
            icon={<DownloadIcon size={16} color={colors.text} />}
            label="CSV"
            onPress={() => {
              void exportCsv();
            }}
            size="md"
            style={styles.flex}
            variant="secondary"
          />
        </View>
      </View>
      <Text style={[styles.hint, { color: colors.textMuted }]}>
        The backup contains exercises, sessions with every set, body weight,
        tape measurements, personal records and settings. CSV contains sessions
        and sets only.
      </Text>

      <StatusLine error={error} message={message} />

      <Divider />

      <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Restore</Text>

      {pendingRestore === null ? (
        <>
          <Text style={[styles.body, { color: colors.textSecondary }]}>
            Choose a backup file to see what it contains. Nothing is written
            until you confirm.
          </Text>
          <Button
            disabled={busy}
            fullWidth
            icon={<DocumentIcon size={18} color={colors.text} />}
            label="Choose backup file"
            onPress={() => {
              void chooseRestore();
            }}
            style={styles.restoreButton}
            variant="secondary"
          />
        </>
      ) : (
        <Card style={styles.preview}>
          <Text style={[styles.previewTitle, { color: colors.text }]}>
            Replace all local data?
          </Text>
          <RestoreCounts counts={pendingRestore.counts} />
          <Text style={[styles.body, { color: colors.textSecondary }]}>
            This replaces everything currently stored on this phone. Your
            in-progress workout will be discarded. This cannot be undone.
          </Text>
          {pendingRestore.counts.skipped > 0 ? (
            <Text style={[styles.skipped, { color: colors.warning }]}>
              {pendingRestore.counts.skipped} unreadable rows will be skipped.
            </Text>
          ) : null}
          {storedMeasurements === null ? null : (
            <MeasurementLossWarning
              incoming={pendingRestore.counts.measurements}
              stored={storedMeasurements}
            />
          )}
          <View style={styles.confirmRow}>
            <Button
              disabled={busy}
              fullWidth
              label="Cancel"
              onPress={cancelRestore}
              size="md"
              style={styles.flex}
              variant="secondary"
            />
            <Button
              disabled={busy}
              fullWidth
              icon={<RefreshIcon size={16} color={colors.danger} />}
              label="Replace all data"
              loading={busy}
              onPress={() => {
                void confirmRestore();
              }}
              size="md"
              style={styles.flex}
              variant="danger"
            />
          </View>
        </Card>
      )}

      <Text style={[styles.hint, { color: colors.textMuted }]}>
        Backups are plain JSON, not encrypted. Keep the file somewhere you trust.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  intro: {
    marginBottom: spacing.xl,
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.normal,
  },
  sectionLabel: {
    marginBottom: spacing.sm,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  body: {
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.normal,
  },
  buttonStack: {
    gap: spacing.sm,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  flex: {
    flex: 1,
  },
  hint: {
    marginTop: spacing.md,
    fontSize: fontSizes.caption,
    lineHeight: lineHeights.tight,
  },
  status: {
    marginTop: spacing.lg,
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.medium,
  },
  restoreButton: {
    marginTop: spacing.md,
  },
  preview: {
    marginTop: spacing.sm,
    gap: spacing.md,
  },
  previewTitle: {
    fontSize: fontSizes.headline,
    fontWeight: fontWeights.semibold,
  },
  countGrid: {
    gap: spacing.xs,
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  countLabel: {
    fontSize: fontSizes.subhead,
  },
  countValue: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
    ...tabularNums,
  },
  skipped: {
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
  },
  lossWarning: {
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.medium,
  },
  confirmRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});

export const BackupSheet = memo(BackupSheetComponent);
