/**
 * Developer export feature hook.
 *
 * Owns the selected format and the memoised document. The document is rebuilt
 * only when the format changes, so switching between the Markdown and plain-text
 * previews is instant and the "generated at" timestamp stays stable while the
 * screen stays open.
 *
 * App version and build number are read from `expo-constants` here — at the edge
 * of the app — and passed into the pure builder as plain strings.
 */

import Constants from 'expo-constants';
import { useCallback, useDeferredValue, useMemo, useState } from 'react';

import {
  buildDeveloperExportDocument,
  copyExportToClipboard,
  shareExport,
  type ExportFormat,
} from '@/features/export/developerExport';

/** Fallback version when the config is unavailable (tests, bare JS runtime). */
const FALLBACK_VERSION = '1.0.0';

/** Fallback build number when the config is unavailable. */
const FALLBACK_BUILD = '1';

/** Result shape of {@link useDeveloperExport}. */
export interface DeveloperExportApi {
  format: ExportFormat;
  setFormat(format: ExportFormat): void;
  /** The rendered document for the current format. */
  document: string;
  /** True while the document is being rebuilt after a format switch. */
  regenerating: boolean;
  /** Writes a file and opens the share sheet; falls back to the clipboard. */
  share(): Promise<void>;
  /** Copies the document to the clipboard. */
  copy(): Promise<void>;
}

/** Reads `version` and the iOS build number from the resolved Expo config. */
function readVersionInfo(): { version: string; buildNumber: string } {
  const config = Constants.expoConfig;
  return {
    version: config?.version ?? FALLBACK_VERSION,
    buildNumber: config?.ios?.buildNumber ?? FALLBACK_BUILD,
  };
}

/** Wraps any thrown value in an `Error` with a readable, user-facing message. */
function toReadableError(action: string, error: unknown): Error {
  const detail = error instanceof Error ? error.message : String(error);
  return new Error(`Could not ${action} the export: ${detail}`);
}

/** Reads the app version/build and renders the developer export document. */
export function useDeveloperExport(): DeveloperExportApi {
  const [format, setFormatState] = useState<ExportFormat>('md');
  // `regenerating` marks the render pass that follows a format switch. It is
  // *derived* from the deferred copy of the format instead of being stored and
  // cleared from an effect: React re-renders once the deferred value catches up,
  // which is exactly when the flag has to fall back to false.
  const deferredFormat = useDeferredValue(format);
  const regenerating = deferredFormat !== format;
  const { version, buildNumber } = useMemo(() => readVersionInfo(), []);

  const document = useMemo(
    () => buildDeveloperExportDocument(format, version, buildNumber),
    [format, version, buildNumber],
  );

  const setFormat = useCallback((next: ExportFormat) => {
    setFormatState(next);
  }, []);

  const share = useCallback(async () => {
    try {
      await shareExport(document, format);
    } catch (error: unknown) {
      throw toReadableError('share', error);
    }
  }, [document, format]);

  const copy = useCallback(async () => {
    try {
      await copyExportToClipboard(document);
    } catch (error: unknown) {
      throw toReadableError('copy', error);
    }
  }, [document]);

  return { format, setFormat, document, regenerating, share, copy };
}
