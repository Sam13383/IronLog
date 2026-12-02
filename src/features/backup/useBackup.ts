/**
 * Backup screen state machine.
 *
 * Keeps the asynchronous file/share/pick/restore flow out of the sheet
 * component: the component renders `busy`, `message`, `error` and
 * `pendingRestore`, and calls one action per button. Restoring is deliberately
 * two-step — picking a file only parses it and fills `pendingRestore`; nothing
 * is written until `confirmRestore()` runs, so a wrong file costs a cancel
 * instead of the whole training history.
 */

import Constants from 'expo-constants';
import { useCallback, useState } from 'react';

import {
  buildBackupPayload,
  buildSessionsCsv,
  copyBackupJson,
  pickBackupFile,
  parseBackup,
  restoreBackup,
  shareBackupJson,
  shareSessionsCsv,
  type BackupCounts,
  type ParsedBackup,
} from '@/features/backup/backup';
import { useSettings } from '@/features/settings/useSettings';

/** Result shape of {@link useBackup}. */
export interface BackupApi {
  /** True while a file is being written, shared, picked or restored. */
  busy: boolean;
  /** Success text of the last completed action. */
  message: string | null;
  /** Failure text of the last action; mutually exclusive with `message`. */
  error: string | null;
  /** A parsed file waiting for confirmation; `null` when nothing is pending. */
  pendingRestore: ParsedBackup | null;
  /** Shares the JSON backup, or copies it when no share sheet is available. */
  exportJson(): Promise<void>;
  /** Copies the JSON backup to the clipboard. */
  copyJson(): Promise<void>;
  /** Shares the sessions as CSV. */
  exportCsv(): Promise<void>;
  /** Opens the file picker and parses the chosen file. */
  chooseRestore(): Promise<void>;
  /** Replaces all local data with the pending backup. */
  confirmRestore(): Promise<void>;
  /** Drops the pending restore without writing anything. */
  cancelRestore(): void;
  /** Clears the status lines. */
  reset(): void;
}

/** Turns a thrown value into a sentence the sheet can show verbatim. */
function toMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== '') return error.message;
  return 'Something went wrong. Please try again.';
}

/** `142 sessions, 40 exercises, 88 weigh-ins and 310 records.` */
function describeCounts(counts: BackupCounts): string {
  return `${counts.sessions} sessions, ${counts.exercises} exercises, ${counts.bodyWeights} weigh-ins and ${counts.personalRecords} records.`;
}

/** Reads the app version for the backup envelope, without failing when absent. */
function appVersion(): string | undefined {
  return Constants.expoConfig?.version;
}

/** Backup, CSV export and restore actions for the settings sheet. */
export function useBackup(): BackupApi {
  const { reload } = useSettings();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<ParsedBackup | null>(null);

  /** Runs one action, mapping its outcome onto the status lines. */
  const run = useCallback(async (task: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const outcome = await task();
      if (outcome !== null) setMessage(outcome);
    } catch (caught: unknown) {
      console.warn('[IronLog] Backup action failed.', caught);
      setError(toMessage(caught));
    } finally {
      setBusy(false);
    }
  }, []);

  const exportJson = useCallback(async () => {
    await run(async () => {
      const payload = await buildBackupPayload(appVersion());
      const transport = await shareBackupJson(payload);
      return transport === 'shared'
        ? 'Backup shared.'
        : 'No share sheet available, so the backup was copied to the clipboard.';
    });
  }, [run]);

  const copyJson = useCallback(async () => {
    await run(async () => {
      await copyBackupJson(await buildBackupPayload(appVersion()));
      return 'Backup copied to the clipboard.';
    });
  }, [run]);

  const exportCsv = useCallback(async () => {
    await run(async () => {
      const payload = await buildBackupPayload(appVersion());
      if (payload.data.sessions.length === 0) {
        return 'There are no sessions to export yet.';
      }
      const csv = buildSessionsCsv(payload.data.sessions, payload.data.exercises);
      const transport = await shareSessionsCsv(csv);
      return transport === 'shared'
        ? 'Sessions exported as CSV.'
        : 'No share sheet available, so the CSV was copied to the clipboard.';
    });
  }, [run]);

  const chooseRestore = useCallback(async () => {
    await run(async () => {
      const text = await pickBackupFile();
      if (text === null) return null;
      const parsed = parseBackup(text);
      setPendingRestore(parsed);
      return null;
    });
  }, [run]);

  const confirmRestore = useCallback(async () => {
    if (pendingRestore === null) return;
    const parsed = pendingRestore;
    await run(async () => {
      const counts = await restoreBackup(parsed.payload);
      // The settings store keeps its own snapshot; the repository write behind
      // `restoreBackup` is not enough to re-render the settings screen.
      await reload();
      setPendingRestore(null);
      const skipped =
        parsed.counts.skipped > 0
          ? ` ${parsed.counts.skipped} unreadable rows were skipped.`
          : '';
      return `Restored ${describeCounts(counts)}${skipped}`;
    });
  }, [pendingRestore, reload, run]);

  const cancelRestore = useCallback(() => {
    setPendingRestore(null);
  }, []);

  const reset = useCallback(() => {
    setMessage(null);
    setError(null);
  }, []);

  return {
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
  };
}
