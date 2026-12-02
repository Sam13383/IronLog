/**
 * Developer export document builder and transport.
 *
 * The document is a complete, self-contained briefing about the app: what it
 * is, how it is built, what works, what does not, and what to do next. It is
 * meant to be pasted into another AI agent or a new developer, so the content
 * is driven entirely by {@link PROJECT_META} and this module only formats it.
 *
 * Two output formats are supported:
 * - `md`  — plain GitHub-flavoured Markdown.
 * - `txt` — the same content with Markdown decoration removed: headings become
 *           uppercase underlined lines, tables become aligned columns, and code
 *           fences disappear while the tree keeps its indentation.
 *
 * The `txt` path is a real converter (a small line-based parser), not a regex
 * strip, so no stray `#`, `|` or backtick characters survive.
 */

import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import {
  PROJECT_META,
  type ChangelogEntry,
  type EntityModel,
  type FeatureStatus,
  type RoadmapItem,
} from '@/features/export/projectMeta';

/** Supported export formats. */
export type ExportFormat = 'md' | 'txt';

/** Raised when an export cannot be written, shared or copied. */
export class ExportError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = 'ExportError';
    if (options && options.cause !== undefined) {
      this.cause = options.cause;
    }
  }
}

/** Human label of a feature status, used in the status table. */
const STATUS_LABELS: Record<FeatureStatus['status'], string> = {
  done: 'Done',
  partial: 'Partial',
  planned: 'Planned',
};

/** Escapes `|` so table cells cannot break the row structure. */
function escapeCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

/** Renders one Markdown table from a header row plus body rows. */
function markdownTable(header: string[], rows: string[][]): string {
  const headerLine = `| ${header.map(escapeCell).join(' | ')} |`;
  const separator = `| ${header.map(() => '---').join(' | ')} |`;
  const bodyLines = rows.map((row) => `| ${row.map(escapeCell).join(' | ')} |`);
  return [headerLine, separator, ...bodyLines].join('\n');
}

/** Renders a bullet list, or a muted placeholder when empty. */
function bulletList(items: string[]): string {
  if (items.length === 0) return '_None._';
  return items.map((item) => `- ${item}`).join('\n');
}

/** Renders a numbered list. */
function numberedList(items: string[]): string {
  return items.map((item, index) => `${index + 1}. ${item}`).join('\n');
}

/** Renders one entity of the data model: heading, field table, relations. */
function renderEntity(entity: EntityModel): string {
  const table = markdownTable(
    ['Field', 'Type', 'Notes'],
    entity.fields.map((field) => [field.name, field.type, field.notes ?? '']),
  );
  const relations =
    entity.relations && entity.relations.length > 0
      ? `\n\n**Relations:**\n\n${bulletList(entity.relations)}`
      : '';
  return `### ${entity.entity}\n\n${table}${relations}`;
}

/** Renders one changelog entry. */
function renderChangelogEntry(entry: ChangelogEntry): string {
  return `### v${entry.version} — ${entry.date}\n\n${bulletList(entry.changes)}`;
}

/** Renders the roadmap table, highest priority first. */
function renderRoadmap(items: RoadmapItem[]): string {
  const order: Record<RoadmapItem['priority'], number> = { high: 0, medium: 1, low: 2 };
  const sorted = [...items].sort((a, b) => order[a.priority] - order[b.priority]);
  return markdownTable(
    ['Priority', 'Item'],
    sorted.map((item) => [item.priority.toUpperCase(), item.item]),
  );
}

/** Renders the feature status table. */
function renderFeatures(features: FeatureStatus[]): string {
  return markdownTable(
    ['Feature', 'Status', 'Notes'],
    features.map((feature) => [
      feature.feature,
      STATUS_LABELS[feature.status],
      feature.notes,
    ]),
  );
}

/** Renders the architecture layer table. */
function renderArchitecture(layers: { layer: string; description: string }[]): string {
  return markdownTable(
    ['Layer', 'Responsibility'],
    layers.map((entry) => [entry.layer, entry.description]),
  );
}

/**
 * Builds the Markdown document.
 *
 * `appVersion` and `buildNumber` are supplied by the caller (normally read from
 * `expo-constants`) so this module stays a pure formatter and stays testable.
 */
function buildMarkdown(appVersion: string, buildNumber: string): string {
  const meta = PROJECT_META;
  const generatedAt = new Date().toISOString();

  return [
    `# ${meta.appName} - Developer Export`,
    '',
    `Generated: ${generatedAt}`,
    `App Version: ${appVersion} (${buildNumber})`,
    '',
    '## 1. Project Overview',
    '',
    `**App:** ${meta.appName} ${meta.version}`,
    '',
    `**Purpose:** ${meta.purpose}`,
    '',
    `**Platform:** ${meta.platform}`,
    '',
    '**Tech stack:**',
    '',
    bulletList(meta.techStack),
    '',
    '## 2. Architecture',
    '',
    renderArchitecture(meta.architecture),
    '',
    '## 3. Data Model',
    '',
    'All data is stored locally in AsyncStorage under versioned `ironlog.v1.*` keys. ' +
      'Weights are always stored in kilograms; unit conversion happens only for display.',
    '',
    meta.dataModel.map(renderEntity).join('\n\n'),
    '',
    '## 4. Feature Status',
    '',
    renderFeatures(meta.features),
    '',
    '## 5. Known Limitations and Bugs',
    '',
    bulletList(meta.knownLimitations),
    '',
    '## 6. Changelog',
    '',
    meta.changelog.map(renderChangelogEntry).join('\n\n'),
    '',
    '## 7. Open TODOs and Roadmap',
    '',
    renderRoadmap(meta.roadmap),
    '',
    '## 8. Build and Installation',
    '',
    numberedList(meta.buildAndInstall),
    '',
    '## 9. File Structure',
    '',
    '```',
    ...meta.fileStructure,
    '```',
    '',
    '## 10. Notes for the Next AI Agent',
    '',
    numberedList(meta.notesForNextAgent),
    '',
    '---',
    '',
    `_End of export — ${meta.appName} ${appVersion} (${buildNumber}), generated ${generatedAt}._`,
    '',
  ].join('\n');
}

/** One parsed Markdown table: its header cells and body rows. */
interface ParsedTable {
  header: string[];
  rows: string[][];
}

/** Splits a table row line into trimmed cells, honouring escaped pipes. */
function splitTableRow(line: string): string[] {
  const trimmed = line.trim();
  const withoutEdges =
    trimmed.startsWith('|') ? trimmed.slice(1) : trimmed;
  const closed = withoutEdges.endsWith('|')
    ? withoutEdges.slice(0, -1)
    : withoutEdges;

  const cells: string[] = [];
  let buffer = '';
  for (let index = 0; index < closed.length; index += 1) {
    const char = closed[index];
    if (char === '\\' && closed[index + 1] === '|') {
      buffer += '|';
      index += 1;
      continue;
    }
    if (char === '|') {
      cells.push(buffer.trim());
      buffer = '';
      continue;
    }
    buffer += char;
  }
  cells.push(buffer.trim());
  return cells;
}

/** True when a line is a Markdown table separator (`|---|---|`). */
function isTableSeparator(line: string): boolean {
  const compact = line.replace(/[\s|:-]/g, '');
  return line.includes('-') && compact.length === 0;
}

/** Renders a parsed table as aligned plain-text columns. */
function renderPlainTable(table: ParsedTable): string[] {
  const columns = Math.max(table.header.length, ...table.rows.map((row) => row.length));
  const widths: number[] = [];
  for (let column = 0; column < columns; column += 1) {
    const headerWidth = (table.header[column] ?? '').length;
    const bodyWidth = table.rows.reduce(
      (widest, row) => Math.max(widest, (row[column] ?? '').length),
      0,
    );
    widths.push(Math.max(headerWidth, bodyWidth));
  }

  const renderRow = (cells: string[]): string => {
    const padded: string[] = [];
    for (let column = 0; column < columns; column += 1) {
      const value = cells[column] ?? '';
      const isLast = column === columns - 1;
      padded.push(isLast ? value : value.padEnd(widths[column], ' '));
    }
    return `  ${padded.join('  ').trimEnd()}`;
  };

  const ruler = `  ${widths.map((width) => '-'.repeat(Math.max(width, 3))).join('  ')}`;
  return [renderRow(table.header), ruler, ...table.rows.map(renderRow)];
}

/** Removes inline Markdown emphasis and code markers from a text run. */
function stripInline(value: string): string {
  return value
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2')
    .replace(/(^|[^_])_([^_\n]+)_/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1');
}

/** Renders a heading and its underline for the plain-text format. */
function plainHeading(text: string, level: number): string[] {
  const label = stripInline(text).toUpperCase();
  if (level >= 3) return [label];
  const underlineChar = level === 1 ? '=' : '-';
  return [label, underlineChar.repeat(label.length)];
}

/**
 * Converts the generated Markdown to plain text.
 *
 * A line-based pass keeps the structure intact: fenced blocks keep their exact
 * content (indented, unfenced), tables become padded columns, list markers and
 * numbering are preserved, and headings become uppercase underlined lines.
 */
function markdownToPlainText(markdown: string): string {
  const lines = markdown.split('\n');
  const output: string[] = [];
  let inCodeBlock = false;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];

    if (line.trimStart().startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      if (inCodeBlock) output.push('');
      continue;
    }

    if (inCodeBlock) {
      // Preserve the tree's own indentation exactly as authored.
      output.push(`  ${line}`);
      continue;
    }

    if (line.trim() === '') {
      output.push('');
      continue;
    }

    if (line.includes('|') && line.trim().startsWith('|')) {
      const header = splitTableRow(line);
      const bodyRows: string[][] = [];
      let cursor = index + 1;
      if (cursor < lines.length && isTableSeparator(lines[cursor])) {
        cursor += 1;
      }
      while (cursor < lines.length && lines[cursor].trim().startsWith('|')) {
        bodyRows.push(splitTableRow(lines[cursor]));
        cursor += 1;
      }
      output.push(...renderPlainTable({ header, rows: bodyRows }));
      index = cursor - 1;
      continue;
    }

    if (line.trim() === '---') {
      output.push('', '-'.repeat(60), '');
      continue;
    }

    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(line);
    if (headingMatch) {
      output.push('');
      output.push(...plainHeading(headingMatch[2], headingMatch[1].length));
      output.push('');
      continue;
    }

    const bulletMatch = /^(\s*)[-*]\s+(.*)$/.exec(line);
    if (bulletMatch) {
      const indent = bulletMatch[1] ?? '';
      output.push(`${indent}* ${stripInline(bulletMatch[2])}`);
      continue;
    }

    const numberedMatch = /^(\s*)(\d+)\.\s+(.*)$/.exec(line);
    if (numberedMatch) {
      const indent = numberedMatch[1] ?? '';
      output.push(`${indent}${numberedMatch[2]}. ${stripInline(numberedMatch[3])}`);
      continue;
    }

    output.push(stripInline(line));
  }

  // Collapse runs of blank lines left behind by removed fences.
  return output
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd()
    .concat('\n');
}

/**
 * Builds the export document in the requested format.
 *
 * `appVersion` and `buildNumber` come from the caller (normally
 * `expo-constants`); this module never reads them itself.
 */
export function buildDeveloperExportDocument(
  format: ExportFormat,
  appVersion: string,
  buildNumber: string,
): string {
  const markdown = buildMarkdown(appVersion, buildNumber);
  return format === 'md' ? markdown : markdownToPlainText(markdown);
}

/** File extension for a format. */
function extensionFor(format: ExportFormat): string {
  return format === 'md' ? 'md' : 'txt';
}

/** MIME type per format, used by the share sheet. */
function mimeTypeFor(format: ExportFormat): string {
  return format === 'md' ? 'text/markdown' : 'text/plain';
}

/** Apple UTI per format. */
function utiFor(format: ExportFormat): string {
  return format === 'md' ? 'net.daringfireball.markdown' : 'public.plain-text';
}

/** A filesystem-safe timestamp for the export file name. */
function fileTimestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

/**
 * Message used when the running platform has no filesystem to write the export
 * to. Kept as a constant so the wording is pinned in one place, and phrased so
 * the screen's existing inline error handling can show it verbatim.
 */
const NO_FILE_EXPORT_MESSAGE = 'File export is not available on this platform';

/**
 * True when this platform has a real filesystem implementation.
 *
 * `expo-file-system` resolves to a stub on web: importing it is safe, but the
 * first member access throws (`Paths.cache` raises
 * `TypeError: this.validatePath is not a function`). The check therefore runs
 * before any `File` / `Paths` member is touched, so the caller gets a message it
 * can act on instead of the stub's internal error. The usage itself is already
 * confined to the function bodies below — nothing is resolved at module scope,
 * because expo-router eagerly bundles every route and a module-scope throw would
 * break the whole bundle.
 */
function isFileExportAvailable(): boolean {
  return Platform.OS !== 'web';
}

/**
 * Writes the document into the cache directory and returns its `file://` URI.
 * The cache directory is used because an export is disposable, and iOS clears
 * it automatically when storage runs low.
 *
 * Rejects with "File export is not available on this platform" where there is no
 * filesystem (web); `shareExport` turns that into a clipboard fallback.
 */
export async function writeExportToCache(
  document: string,
  format: ExportFormat,
): Promise<string> {
  if (!isFileExportAvailable()) {
    throw new ExportError(NO_FILE_EXPORT_MESSAGE);
  }
  const fileName = `ironlog-developer-export-${fileTimestamp()}.${extensionFor(format)}`;
  try {
    const file = new File(Paths.cache, fileName);
    if (file.exists) {
      file.delete();
    }
    file.create({ overwrite: true });
    await file.write(document);
    return file.uri;
  } catch (error: unknown) {
    throw new ExportError('Could not write the export file to the cache directory.', {
      cause: error,
    });
  }
}

/** Copies the document to the clipboard. */
export async function copyExportToClipboard(document: string): Promise<void> {
  try {
    await Clipboard.setStringAsync(document);
  } catch (error: unknown) {
    throw new ExportError('Could not copy the export to the clipboard.', { cause: error });
  }
}

/**
 * Writes the document and opens the system share sheet.
 * Falls back to the clipboard when sharing is unavailable (e.g. a simulator
 * without a share target), so the user always ends up with the document.
 */
export async function shareExport(document: string, format: ExportFormat): Promise<void> {
  const available = await Sharing.isAvailableAsync().catch(() => false);

  if (!available) {
    await copyExportToClipboard(document);
    return;
  }

  const uri = await writeExportToCache(document, format);
  try {
    await Sharing.shareAsync(uri, {
      mimeType: mimeTypeFor(format),
      UTI: utiFor(format),
      dialogTitle: `${PROJECT_META.appName} developer export`,
    });
  } catch (error: unknown) {
    // Sharing can reject when the sheet is dismissed or has no handler; the
    // clipboard fallback keeps the export usable.
    await copyExportToClipboard(document).catch(() => {
      throw new ExportError('Could not share or copy the export.', { cause: error });
    });
  }
}
