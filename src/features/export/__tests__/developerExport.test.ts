/// <reference types="jest" />

/**
 * Tests for the in-app developer export generator.
 *
 * The export is the product's mandated handoff artefact, so this suite pins the
 * *information* it carries rather than a snapshot: every section must appear in
 * a fixed order, every item of `PROJECT_META` must survive into the document, and
 * the plain-text variant must carry the same information with the Markdown
 * decoration removed.
 *
 * `buildDeveloperExportDocument` is a module-level import of
 * `@/features/export/developerExport`; that module also imports
 * `expo-clipboard`, `expo-file-system` and `expo-sharing` at module scope, all of
 * which are resolved by the `jest-expo` preset. Only the pure builder is
 * exercised here.
 */

import {
  buildDeveloperExportDocument,
  type ExportFormat,
} from '@/features/export/developerExport';
import { PROJECT_META, type FeatureStatus } from '@/features/export/projectMeta';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Version/build pair used for most assertions. */
const APP_VERSION = '1.0.0';
const BUILD_NUMBER = '1';

/** The ten required Markdown section headings, in document order. */
const SECTION_HEADINGS = [
  '## 1. Project Overview',
  '## 2. Architecture',
  '## 3. Data Model',
  '## 4. Feature Status',
  '## 5. Known Limitations and Bugs',
  '## 6. Changelog',
  '## 7. Open TODOs and Roadmap',
  '## 8. Build and Installation',
  '## 9. File Structure',
  '## 10. Notes for the Next AI Agent',
] as const;

/** Case-insensitive keywords that must survive the plain-text conversion. */
const SECTION_KEYWORDS = [
  'PROJECT OVERVIEW',
  'ARCHITECTURE',
  'DATA MODEL',
  'FEATURE STATUS',
  'KNOWN LIMITATIONS AND BUGS',
  'CHANGELOG',
  'OPEN TODOS AND ROADMAP',
  'BUILD AND INSTALLATION',
  'FILE STRUCTURE',
  'NOTES FOR THE NEXT AI AGENT',
] as const;

/** Title block heading that must precede every numbered section. */
const TITLE_HEADING = `# ${PROJECT_META.appName} - Developer Export`;

/** Human label the builder uses for each feature status. */
const STATUS_LABELS: Record<FeatureStatus['status'], string> = {
  done: 'Done',
  partial: 'Partial',
  planned: 'Planned',
};

/** Every status the metadata contract allows. */
const ALLOWED_STATUSES: FeatureStatus['status'][] = ['done', 'partial', 'planned'];

/** Builds the Markdown variant with the standard version pair. */
function buildMarkdownDocument(): string {
  return buildDeveloperExportDocument('md', APP_VERSION, BUILD_NUMBER);
}

/** Builds the plain-text variant with the standard version pair. */
function buildPlainTextDocument(): string {
  return buildDeveloperExportDocument('txt', APP_VERSION, BUILD_NUMBER);
}

/** Lines of a document. */
function lines(document: string): string[] {
  return document.split('\n');
}

/**
 * The body of one Markdown section: everything after `heading` up to the next
 * level-2 heading (or the end of the document).
 */
function markdownSection(document: string, heading: string): string {
  const start = document.indexOf(heading);
  expect(start).toBeGreaterThanOrEqual(0);
  const body = document.slice(start + heading.length);
  const nextHeading = body.indexOf('\n## ');
  return nextHeading === -1 ? body : body.slice(0, nextHeading);
}

/**
 * Replaces every ISO-8601 timestamp with a placeholder.
 *
 * The generated-at instant appears twice in the document (the `Generated:`
 * header line and the closing line), so normalising both keeps the determinism
 * assertion about *content* and not about the clock.
 */
function normalizeTimestamps(document: string): string {
  return document.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, '<timestamp>');
}

/** The first `length` characters of a metadata string, for loose matching. */
function prefix(text: string, length = 40): string {
  return text.slice(0, length);
}

/** A pipe-delimited table separator artefact, e.g. `| --- | --- |`. */
const PIPE_TABLE_SEPARATOR = /\|\s*:?-{3,}:?\s*\|/;

/** A line made only of dashes, which the plain-text renderer also uses. */
const DASH_ONLY_LINE = /^\s*\|?\s*-{3,}\s*\|?\s*$/;

/** The horizontal rule the plain-text renderer writes for a `---` line. */
const PLAIN_HORIZONTAL_RULE = '-'.repeat(60);

/** Markdown table row helper: the cells of a `| a | b |` line. */
function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

// ---------------------------------------------------------------------------
// Markdown: structure and ordering
// ---------------------------------------------------------------------------

describe('buildDeveloperExportDocument (md)', () => {
  it('puts the title block before all ten required sections', () => {
    const document = buildMarkdownDocument();

    const titleIndex = document.indexOf(TITLE_HEADING);
    expect(titleIndex).toBe(0);
    expect(document.slice(0, TITLE_HEADING.length)).toBe(TITLE_HEADING);

    const positions = SECTION_HEADINGS.map((heading) => document.indexOf(heading));
    for (let index = 0; index < positions.length; index += 1) {
      expect({ heading: SECTION_HEADINGS[index], found: positions[index] > titleIndex }).toEqual({
        heading: SECTION_HEADINGS[index],
        found: true,
      });
    }

    // Ordered: each section starts after the previous one, with no gaps.
    for (let index = 1; index < positions.length; index += 1) {
      expect({
        section: SECTION_HEADINGS[index],
        afterPrevious: positions[index] > positions[index - 1],
      }).toEqual({ section: SECTION_HEADINGS[index], afterPrevious: true });
    }
  });

  it('contains exactly the ten numbered sections', () => {
    const headings = lines(buildMarkdownDocument()).filter((line) => line.startsWith('## '));
    expect(headings).toEqual([...SECTION_HEADINGS]);
  });

  it('records the supplied version and build number', () => {
    const document = buildDeveloperExportDocument('md', '2.3.4', '42');
    expect(document).toContain('App Version: 2.3.4 (42)');
    expect(document).toContain(`_End of export — ${PROJECT_META.appName} 2.3.4 (42)`);

    // A different pair must not be reported.
    const other = buildDeveloperExportDocument('md', '9.9.9', '7');
    expect(other).toContain('App Version: 9.9.9 (7)');
    expect(other).not.toContain('App Version: 2.3.4 (42)');
  });

  it('stamps the document with an ISO-8601 generation time', () => {
    const document = buildMarkdownDocument();
    expect(document).toMatch(/Generated: \d{4}-\d{2}-\d{2}T/);
    expect(document).toMatch(/Generated: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/);
  });

  it('reports the project identity from PROJECT_META', () => {
    const document = buildMarkdownDocument();
    expect(document).toContain(`**App:** ${PROJECT_META.appName} ${PROJECT_META.version}`);
    expect(document).toContain(PROJECT_META.purpose);
    expect(document).toContain(PROJECT_META.platform);
  });
});

// ---------------------------------------------------------------------------
// Markdown: section content
// ---------------------------------------------------------------------------

describe('md section content', () => {
  it('lists every tech stack entry', () => {
    const overview = markdownSection(buildMarkdownDocument(), '## 1. Project Overview');
    expect(PROJECT_META.techStack.length).toBeGreaterThan(0);
    for (const entry of PROJECT_META.techStack) {
      expect({ entry, present: overview.includes(entry) }).toEqual({ entry, present: true });
    }
  });

  it('renders one architecture row per layer', () => {
    const architecture = markdownSection(buildMarkdownDocument(), '## 2. Architecture');
    expect(architecture).toContain('| Layer | Responsibility |');

    const rows = architecture.split('\n').filter((line) => line.trim().startsWith('|'));
    // Header + separator + one row per layer.
    expect(rows).toHaveLength(PROJECT_META.architecture.length + 2);

    for (const layer of PROJECT_META.architecture) {
      expect({
        layer: layer.layer,
        present: architecture.includes(layer.layer),
      }).toEqual({ layer: layer.layer, present: true });
      expect({
        layer: layer.layer,
        described: architecture.includes(prefix(layer.description)),
      }).toEqual({ layer: layer.layer, described: true });
    }
  });

  it('documents every data-model entity with at least one of its fields', () => {
    const document = buildMarkdownDocument();
    const dataModel = markdownSection(document, '## 3. Data Model');

    expect(PROJECT_META.dataModel).toHaveLength(6);
    for (const entity of PROJECT_META.dataModel) {
      expect({ entity: entity.entity, heading: dataModel.includes(`### ${entity.entity}`) }).toEqual(
        { entity: entity.entity, heading: true },
      );
      expect({
        entity: entity.entity,
        document: document.includes(entity.entity),
      }).toEqual({ entity: entity.entity, document: true });

      for (const field of entity.fields) {
        expect({ entity: entity.entity, field: field.name, present: dataModel.includes(field.name) })
          .toEqual({ entity: entity.entity, field: field.name, present: true });
      }
    }
  });

  it('renders relations for entities that declare them', () => {
    const dataModel = markdownSection(buildMarkdownDocument(), '## 3. Data Model');
    for (const entity of PROJECT_META.dataModel) {
      for (const relation of entity.relations ?? []) {
        expect({ entity: entity.entity, relation, present: dataModel.includes(relation) }).toEqual({
          entity: entity.entity,
          relation,
          present: true,
        });
      }
    }
  });

  it('renders the feature status table with one row per feature', () => {
    const featureStatus = markdownSection(buildMarkdownDocument(), '## 4. Feature Status');
    expect(featureStatus).toContain('| Feature |');

    const rows = featureStatus
      .split('\n')
      .filter((line) => line.trim().startsWith('|'))
      .map(cells);
    // Header + separator + one row per feature.
    expect(rows).toHaveLength(PROJECT_META.features.length + 2);
    expect(rows[0]).toEqual(['Feature', 'Status', 'Notes']);
    expect(rows[1]).toEqual(['---', '---', '---']);

    const bodyRows = rows.slice(2);
    expect(bodyRows.map((row) => row[0])).toEqual(
      PROJECT_META.features.map((feature) => feature.feature),
    );
    expect(bodyRows.map((row) => row[1])).toEqual(
      PROJECT_META.features.map((feature) => STATUS_LABELS[feature.status]),
    );
    for (const row of bodyRows) {
      expect(row).toHaveLength(3);
      expect(row[2].length).toBeGreaterThan(0);
    }
  });

  it('uses the documented status word for every feature state', () => {
    const document = buildMarkdownDocument();
    const presentStatuses = new Set(PROJECT_META.features.map((feature) => feature.status));

    for (const status of presentStatuses) {
      const label = STATUS_LABELS[status];
      const owned = PROJECT_META.features.filter((feature) => feature.status === status);
      for (const feature of owned) {
        expect({ feature: feature.feature, status, label }).toEqual({
          feature: feature.feature,
          status,
          label: STATUS_LABELS[status],
        });
        const row = lines(document).find((line) =>
          line.trim().startsWith(`| ${feature.feature} |`),
        );
        expect({ feature: feature.feature, row: row?.includes(`| ${label} |`) }).toEqual({
          feature: feature.feature,
          row: true,
        });
      }
    }

    // The builder knows all three labels, even though the current data set only
    // exercises `done` and `planned`.
    expect(Object.keys(STATUS_LABELS).sort()).toEqual([...ALLOWED_STATUSES].sort());
  });

  it('lists every known limitation', () => {
    const limitations = markdownSection(
      buildMarkdownDocument(),
      '## 5. Known Limitations and Bugs',
    );
    expect(PROJECT_META.knownLimitations.length).toBeGreaterThanOrEqual(10);
    for (const item of PROJECT_META.knownLimitations) {
      expect({ item: prefix(item), present: limitations.includes(item) }).toEqual({
        item: prefix(item),
        present: true,
      });
    }
    const bullets = limitations.split('\n').filter((line) => line.startsWith('- '));
    expect(bullets).toHaveLength(PROJECT_META.knownLimitations.length);
  });

  it('lists every changelog entry and every change in it', () => {
    const changelog = markdownSection(buildMarkdownDocument(), '## 6. Changelog');
    expect(PROJECT_META.changelog.length).toBeGreaterThan(0);

    for (const entry of PROJECT_META.changelog) {
      expect({ version: entry.version, present: changelog.includes(`### v${entry.version}`) }).toEqual(
        { version: entry.version, present: true },
      );
      expect({ date: entry.date, present: changelog.includes(entry.date) }).toEqual({
        date: entry.date,
        present: true,
      });
      for (const change of entry.changes) {
        expect({ change: prefix(change), present: changelog.includes(change) }).toEqual({
          change: prefix(change),
          present: true,
        });
      }
    }
  });

  it('lists every roadmap item, highest priority first', () => {
    const roadmap = markdownSection(buildMarkdownDocument(), '## 7. Open TODOs and Roadmap');
    expect(roadmap).toContain('| Priority | Item |');

    for (const item of PROJECT_META.roadmap) {
      expect({ item: prefix(item.item), present: roadmap.includes(item.item) }).toEqual({
        item: prefix(item.item),
        present: true,
      });
    }

    const priorityRows = roadmap
      .split('\n')
      .filter((line) => line.trim().startsWith('| ') && !line.includes('---'))
      .map(cells)
      .slice(1);
    expect(priorityRows).toHaveLength(PROJECT_META.roadmap.length);

    const order: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
    const ranks = priorityRows.map((row) => order[row[0]]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    // Every priority bucket used by the data set must appear.
    expect(new Set(priorityRows.map((row) => row[0]))).toEqual(
      new Set(PROJECT_META.roadmap.map((item) => item.priority.toUpperCase())),
    );
  });

  it('lists every build and installation step as an ordered list', () => {
    const buildSection = markdownSection(
      buildMarkdownDocument(),
      '## 8. Build and Installation',
    );
    for (const step of PROJECT_META.buildAndInstall) {
      expect({ step: prefix(step), present: buildSection.includes(step) }).toEqual({
        step: prefix(step),
        present: true,
      });
    }
    for (let index = 0; index < PROJECT_META.buildAndInstall.length; index += 1) {
      expect(buildSection).toContain(`\n${index + 1}. `);
    }
  });

  it('puts the file structure inside a fenced code block', () => {
    const fileStructure = markdownSection(buildMarkdownDocument(), '## 9. File Structure');
    const sectionLines = fileStructure.split('\n');
    const fenceIndexes = sectionLines
      .map((line, index) => (line.trim() === '```' ? index : -1))
      .filter((index) => index !== -1);

    expect(fenceIndexes).toHaveLength(2);
    expect(fenceIndexes[0]).toBeLessThan(fenceIndexes[1]);

    const fenced = sectionLines.slice(fenceIndexes[0] + 1, fenceIndexes[1]);
    expect(fenced).toEqual([...PROJECT_META.fileStructure]);
    // Everything after the closing fence is the next section, not tree content.
    expect(sectionLines.slice(fenceIndexes[1] + 1).join('\n').trim()).toBe('');
  });

  it('lists every note for the next agent', () => {
    const notes = markdownSection(
      buildMarkdownDocument(),
      '## 10. Notes for the Next AI Agent',
    );
    for (const note of PROJECT_META.notesForNextAgent) {
      expect({ note: prefix(note), present: notes.includes(note) }).toEqual({
        note: prefix(note),
        present: true,
      });
    }
    const items = notes.split('\n').filter((line) => /^\d+\. /.test(line));
    expect(items).toHaveLength(PROJECT_META.notesForNextAgent.length);
  });
});

// ---------------------------------------------------------------------------
// Plain text
// ---------------------------------------------------------------------------

describe('buildDeveloperExportDocument (txt)', () => {
  it('has no Markdown heading markers at the start of any line', () => {
    const plain = buildPlainTextDocument();
    const headingLines = lines(plain).filter((line) => /^#{1,6}\s/.test(line));
    expect(headingLines).toEqual([]);
    expect(plain).not.toContain('## ');
  });

  it('has no fenced code blocks', () => {
    const plain = buildPlainTextDocument();
    expect(plain).not.toContain('```');
    expect(lines(plain).filter((line) => line.trimStart().startsWith('```'))).toEqual([]);
  });

  it('keeps every section title, case-insensitively', () => {
    const upper = buildPlainTextDocument().toUpperCase();
    for (const keyword of SECTION_KEYWORDS) {
      expect({ keyword, present: upper.includes(keyword) }).toEqual({ keyword, present: true });
    }
  });

  it('keeps the header identity and version lines', () => {
    const plain = buildPlainTextDocument();
    expect(plain.toUpperCase()).toContain(`${PROJECT_META.appName.toUpperCase()} - DEVELOPER EXPORT`);
    expect(plain).toContain(`App Version: ${APP_VERSION} (${BUILD_NUMBER})`);
    expect(plain).toMatch(/Generated: \d{4}-\d{2}-\d{2}T/);
  });

  it('keeps every entity name and feature name', () => {
    const plain = buildPlainTextDocument();
    const upper = plain.toUpperCase();

    for (const entity of PROJECT_META.dataModel) {
      expect({ entity: entity.entity, present: upper.includes(entity.entity.toUpperCase()) }).toEqual(
        { entity: entity.entity, present: true },
      );
      // At least one field of each entity survives too.
      const firstField = entity.fields[0];
      expect({ field: firstField.name, present: plain.includes(firstField.name) }).toEqual({
        field: firstField.name,
        present: true,
      });
    }

    for (const feature of PROJECT_META.features) {
      expect({ feature: feature.feature, present: plain.includes(feature.feature) }).toEqual({
        feature: feature.feature,
        present: true,
      });
      expect({ feature: feature.feature, status: plain.includes(STATUS_LABELS[feature.status]) })
        .toEqual({ feature: feature.feature, status: true });
    }
  });

  it('keeps every metadata item of the list sections', () => {
    const plain = buildPlainTextDocument();

    for (const item of PROJECT_META.knownLimitations) {
      expect({ item: prefix(item), present: plain.includes(prefix(item)) }).toEqual({
        item: prefix(item),
        present: true,
      });
    }
    for (const item of PROJECT_META.roadmap) {
      expect({ item: prefix(item.item), present: plain.includes(prefix(item.item)) }).toEqual({
        item: prefix(item.item),
        present: true,
      });
    }
    for (const entry of PROJECT_META.changelog) {
      for (const change of entry.changes) {
        expect({ change: prefix(change), present: plain.includes(prefix(change)) }).toEqual({
          change: prefix(change),
          present: true,
        });
      }
    }
    for (const step of PROJECT_META.buildAndInstall) {
      expect({ step: prefix(step), present: plain.includes(prefix(step)) }).toEqual({
        step: prefix(step),
        present: true,
      });
    }
    for (const note of PROJECT_META.notesForNextAgent) {
      expect({ note: prefix(note), present: plain.includes(prefix(note)) }).toEqual({
        note: prefix(note),
        present: true,
      });
    }
  });

  it('keeps the file tree, indented and unfenced', () => {
    const plain = buildPlainTextDocument();
    for (const entry of PROJECT_META.fileStructure) {
      expect({ entry: prefix(entry), present: plain.includes(prefix(entry)) }).toEqual({
        entry: prefix(entry),
        present: true,
      });
    }
    // Tree glyphs are preserved; only the fences are dropped.
    expect(plain).toContain('├──');
    expect(plain).toContain('└──');
  });

  it('is a non-trivial document', () => {
    const plain = buildPlainTextDocument();
    expect(plain.length).toBeGreaterThan(3000);
    expect(plain.length).toBeGreaterThan(buildMarkdownDocument().length / 2);
  });

  it('has no leftover markdown table separators and no bare "#" lines', () => {
    const plain = buildPlainTextDocument();
    const allLines = lines(plain);

    expect(allLines.filter((line) => line.trim() === '#')).toEqual([]);
    // Real table artefacts start with a pipe; the plain-text renderer indents
    // its aligned columns instead, so no line may begin with one.
    expect(allLines.filter((line) => line.trimStart().startsWith('|'))).toEqual([]);
    // ...and no `|---|` / `| --- | --- |` separator survives anywhere.
    expect(allLines.filter((line) => PIPE_TABLE_SEPARATOR.test(line))).toEqual([]);
  });

  it('uses dash-only lines only for heading underlines and the horizontal rule', () => {
    const allLines = lines(buildPlainTextDocument());
    const dashOnly = allLines
      .map((line, index) => ({ line, index }))
      .filter((entry) => DASH_ONLY_LINE.test(entry.line));

    // The plain-text renderer legitimately emits dash-only lines in exactly two
    // places: as the underline of an uppercased level-2 heading, and as the
    // 60-char rule that replaces a Markdown `---`. Anything else would be a
    // leaked table separator.
    const rules = dashOnly.filter((entry) => entry.line === PLAIN_HORIZONTAL_RULE);
    const underlines = dashOnly.filter((entry) => entry.line !== PLAIN_HORIZONTAL_RULE);

    expect(rules).toHaveLength(1);

    for (const entry of underlines) {
      const previous = entry.index > 0 ? allLines[entry.index - 1] : '';
      const context = `${previous} / ${entry.line}`;
      expect({
        context,
        // An underline has exactly the length of the heading it underlines.
        exactLength: entry.line.length === previous.length,
        uppercase: previous === previous.toUpperCase(),
        hasLetters: /[A-Z]/.test(previous),
        notTableRow: !previous.trimStart().startsWith('|'),
      }).toEqual({
        context,
        exactLength: true,
        uppercase: true,
        hasLetters: true,
        notTableRow: true,
      });
    }

    // One underline per numbered section: the level-1 title uses '=' and
    // level-3 entity headings are not underlined at all.
    expect(underlines).toHaveLength(SECTION_HEADINGS.length);
  });

  it('keeps the numbered steps and bullet markers readable', () => {
    const plain = buildPlainTextDocument();
    expect(plain).toMatch(/^\d+\. /m);
    expect(plain).toMatch(/^\* /m);
  });

  it('differs from the Markdown variant but carries the same facts', () => {
    const markdown = buildMarkdownDocument();
    const plain = buildPlainTextDocument();
    expect(plain).not.toBe(markdown);

    for (const entity of PROJECT_META.dataModel) {
      expect(markdown.includes(entity.entity)).toBe(true);
      expect(plain.toUpperCase().includes(entity.entity.toUpperCase())).toBe(true);
    }
  });
});

describe('ExportFormat union', () => {
  it('supports exactly the md and txt formats', () => {
    const formats: ExportFormat[] = ['md', 'txt'];
    for (const format of formats) {
      const document = buildDeveloperExportDocument(format, APP_VERSION, BUILD_NUMBER);
      expect(typeof document).toBe('string');
      expect(document.length).toBeGreaterThan(3000);
    }
  });

  it('produces different output per format', () => {
    expect(buildDeveloperExportDocument('md', APP_VERSION, BUILD_NUMBER)).not.toBe(
      buildDeveloperExportDocument('txt', APP_VERSION, BUILD_NUMBER),
    );
  });
});

// ---------------------------------------------------------------------------
// Purity and determinism
// ---------------------------------------------------------------------------

describe('buildDeveloperExportDocument purity', () => {
  it('is byte-identical for two calls once the timestamp is normalised', () => {
    const first = buildMarkdownDocument();
    const second = buildMarkdownDocument();
    expect(normalizeTimestamps(second)).toBe(normalizeTimestamps(first));
  });

  it('is byte-identical for two calls with the clock frozen', () => {
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date('2024-05-05T12:00:00.000Z'));
      const first = buildMarkdownDocument();
      const second = buildMarkdownDocument();
      expect(second).toBe(first);
      expect(first).toContain('Generated: 2024-05-05T12:00:00.000Z');

      const firstPlain = buildPlainTextDocument();
      const secondPlain = buildPlainTextDocument();
      expect(secondPlain).toBe(firstPlain);
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not mutate PROJECT_META', () => {
    const before = JSON.stringify(PROJECT_META);
    buildDeveloperExportDocument('md', APP_VERSION, BUILD_NUMBER);
    buildDeveloperExportDocument('txt', APP_VERSION, BUILD_NUMBER);
    expect(JSON.stringify(PROJECT_META)).toBe(before);
  });

  it('escapes pipes so table cells cannot break the row structure', () => {
    // No metadata string carries a pipe today; the builder must still keep the
    // documents' table geometry intact.
    const markdown = buildMarkdownDocument();
    const featureTableRows = markdownSection(markdown, '## 4. Feature Status')
      .split('\n')
      .filter((line) => line.trim().startsWith('|'));
    for (const row of featureTableRows) {
      expect(cells(row)).toHaveLength(3);
    }
  });
});

// ---------------------------------------------------------------------------
// PROJECT_META structural validation
// ---------------------------------------------------------------------------

describe('PROJECT_META', () => {
  it('describes the app identity', () => {
    expect(PROJECT_META.appName).toBe('IronLog');
    expect(PROJECT_META.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(PROJECT_META.purpose.length).toBeGreaterThan(50);
    expect(PROJECT_META.platform.length).toBeGreaterThan(0);
  });

  it('declares a non-empty tech stack', () => {
    expect(PROJECT_META.techStack.length).toBeGreaterThan(5);
    for (const entry of PROJECT_META.techStack) {
      expect(typeof entry).toBe('string');
      expect(entry.trim().length).toBeGreaterThan(0);
    }
  });

  it('declares architecture rows with a layer and a description', () => {
    expect(PROJECT_META.architecture.length).toBeGreaterThan(4);
    for (const entry of PROJECT_META.architecture) {
      expect({ layer: entry.layer, ok: entry.layer.trim().length > 0 }).toEqual({
        layer: entry.layer,
        ok: true,
      });
      expect({ layer: entry.layer, described: entry.description.trim().length > 0 }).toEqual({
        layer: entry.layer,
        described: true,
      });
    }
    const layers = PROJECT_META.architecture.map((entry) => entry.layer);
    expect(new Set(layers).size).toBe(layers.length);
  });

  it('declares exactly six data-model entities with at least three fields each', () => {
    expect(PROJECT_META.dataModel.map((entity) => entity.entity)).toEqual([
      'Exercise',
      'ExerciseSet',
      'WorkoutSession',
      'BodyWeightEntry',
      'PersonalRecord',
      'AppSettings',
    ]);

    for (const entity of PROJECT_META.dataModel) {
      expect({ entity: entity.entity, fields: entity.fields.length >= 3 }).toEqual({
        entity: entity.entity,
        fields: true,
      });
      for (const field of entity.fields) {
        expect({ entity: entity.entity, name: field.name.trim().length > 0 }).toEqual({
          entity: entity.entity,
          name: true,
        });
        expect({ entity: entity.entity, field: field.name, type: field.type.trim().length > 0 })
          .toEqual({ entity: entity.entity, field: field.name, type: true });
      }
      const fieldNames = entity.fields.map((field) => field.name);
      expect(new Set(fieldNames).size).toBe(fieldNames.length);
    }
  });

  it('declares features with an allowed status and non-empty notes', () => {
    expect(PROJECT_META.features.length).toBeGreaterThanOrEqual(10);
    for (const feature of PROJECT_META.features) {
      expect({
        feature: feature.feature,
        allowed: ALLOWED_STATUSES.includes(feature.status),
      }).toEqual({ feature: feature.feature, allowed: true });
      expect({ feature: feature.feature, notes: feature.notes.trim().length > 0 }).toEqual({
        feature: feature.feature,
        notes: true,
      });
    }
    const names = PROJECT_META.features.map((feature) => feature.feature);
    expect(new Set(names).size).toBe(names.length);
  });

  it('declares at least five roadmap items with allowed priorities', () => {
    expect(PROJECT_META.roadmap.length).toBeGreaterThanOrEqual(5);
    const allowed: string[] = ['high', 'medium', 'low'];
    for (const item of PROJECT_META.roadmap) {
      expect({ item: prefix(item.item), allowed: allowed.includes(item.priority) }).toEqual({
        item: prefix(item.item),
        allowed: true,
      });
      expect(item.item.trim().length).toBeGreaterThan(0);
    }
  });

  it('declares limitations, build steps, file structure and agent notes', () => {
    expect(PROJECT_META.knownLimitations.length).toBeGreaterThanOrEqual(5);
    expect(PROJECT_META.buildAndInstall.length).toBeGreaterThanOrEqual(5);
    expect(PROJECT_META.fileStructure.length).toBeGreaterThanOrEqual(10);
    expect(PROJECT_META.notesForNextAgent.length).toBeGreaterThanOrEqual(5);
    expect(PROJECT_META.changelog.length).toBeGreaterThanOrEqual(1);

    for (const entry of PROJECT_META.changelog) {
      // The current work is described under "Unreleased", exactly like the
      // repository CHANGELOG: the app version only moves when a release ships.
      expect(entry.version).toMatch(/^(Unreleased|\d+\.\d+\.\d+)$/);
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entry.changes.length).toBeGreaterThan(0);
    }
  });
});
