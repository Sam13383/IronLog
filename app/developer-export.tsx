/**
 * Developer export screen.
 *
 * The document itself is produced by `useDeveloperExport()`, which wraps the
 * pure builder in `src/features/export/developerExport.ts`; the content comes
 * entirely from `src/features/export/projectMeta.ts`. This screen only selects
 * the format, previews the result and hands it to the share sheet or the
 * clipboard — it never composes prose of its own.
 *
 * The "What's included" list is derived from the generated document rather than
 * hand-maintained: the section headings are parsed out of the preview, so
 * adding a section to the builder makes it appear here automatically. Only the
 * one-line descriptions are static copy.
 *
 * Nothing leaves the device unless the user opens the share sheet; the document
 * is assembled from local metadata and written to the cache directory first.
 */

import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  BackIcon,
  CopyIcon,
  DocumentIcon,
  ShareIcon,
} from '@/components/icons';
import {
  Button,
  Card,
  FadeIn,
  Screen,
  SectionHeader,
  SegmentedControl,
} from '@/components/ui';
import { useDeveloperExport, type ExportFormat } from '@/features';
import {
  fontFamily,
  fontSizes,
  fontWeights,
  layout,
  lineHeights,
  minTouchTarget,
  radius,
  spacing,
  tabularNums,
  useTheme,
} from '@/theme';

/** Delay between staggered section entrances. */
const STAGGER_MS = 60;
/** Fixed height of the document preview viewport, in points. */
const PREVIEW_MAX_HEIGHT = 420;
/** How long the copy button keeps reading "Copied", in milliseconds. */
const COPIED_VISIBLE_MS = 2000;
/** Bytes in a kilobyte, used for the approximate size caption. */
const BYTES_PER_KB = 1024;

/** Format choices, in display order. */
const FORMAT_OPTIONS = [
  { label: 'Markdown (.md)', value: 'md' },
  { label: 'Plain text (.txt)', value: 'txt' },
] as const;

/**
 * Canonical title plus one-line description for each section the builder emits.
 *
 * `match` is the heading with its leading number and trailing punctuation
 * removed, lowercased. Looking the title up here (rather than echoing the
 * document's own heading) keeps the list identically cased in both formats: the
 * plain-text converter uppercases every heading, Markdown does not.
 */
interface KnownSection {
  match: string;
  title: string;
  description: string;
}

const KNOWN_SECTIONS: KnownSection[] = [
  {
    match: 'project overview',
    title: 'Project overview',
    description: 'What the app is, its purpose, platform and the full tech stack.',
  },
  {
    match: 'architecture',
    title: 'Architecture',
    description:
      'Layer-by-layer responsibilities and the dependency rule that keeps them acyclic.',
  },
  {
    match: 'data model',
    title: 'Data model',
    description: 'Every persisted entity with its fields, types and relations.',
  },
  {
    match: 'feature status',
    title: 'Feature status',
    description: 'What is done, what is partial and what is still planned, with notes.',
  },
  {
    match: 'known limitations and bugs',
    title: 'Known limitations and bugs',
    description: 'An honest list of the gaps and rough edges in this build.',
  },
  {
    match: 'changelog',
    title: 'Changelog',
    description: 'Released versions and the changes that shipped in each.',
  },
  {
    match: 'open todos and roadmap',
    title: 'Open TODOs and roadmap',
    description: 'Prioritised next steps, highest priority first.',
  },
  {
    match: 'build and installation',
    title: 'Build and installation',
    description: 'Local checks, EAS build commands and side-loading notes.',
  },
  {
    match: 'file structure',
    title: 'File structure',
    description:
      'An annotated tree of app/ and src/ so a new agent can orient itself.',
  },
  {
    match: 'notes for the next ai agent',
    title: 'Notes for the next AI agent',
    description: 'Project rules, forbidden dependencies and the traps to avoid.',
  },
];

/** Generic description for a section this screen does not know yet. */
const FALLBACK_DESCRIPTION = 'Part of the generated project briefing.';

/**
 * The privacy line under the intro paragraph. Kept as a constant so the
 * apostrophe stays out of JSX text, where the lint rule would demand an entity.
 */
const LOCAL_ONLY_NOTE =
  "Generated on device from the app's own metadata. Nothing leaves your phone unless you share it.";

/** Narrows a segmented-control value back to an export format. */
function toFormat(value: string): ExportFormat {
  return value === 'txt' ? 'txt' : 'md';
}

/**
 * UTF-8 byte length of a string.
 *
 * `TextEncoder` is not part of the Hermes runtime, so the length is counted by
 * code point the way a UTF-8 encoder would.
 */
function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code <= 0xffff) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}

/** Strips a leading list number and trailing punctuation from a heading. */
function normalizeSectionTitle(title: string): string {
  return title
    .replace(/^\d+\.\s*/, '')
    .replace(/[:.]+$/, '')
    .trim()
    .toLowerCase();
}

/** Strips the leading number so the row draws its own counter. */
function displaySectionTitle(title: string): string {
  return title.replace(/^\d+\.\s*/, '').trim();
}

/**
 * Extracts the top-level section headings from a generated document.
 *
 * Markdown headings are `## Title`. The plain-text format renders the same
 * headings as an uppercase label underlined with `-`, so a line directly
 * followed by a run of dashes of the same length counts as a heading too.
 * Three things are deliberately not headings:
 * - the `=` underlines, which only mark the document title (a `#` heading);
 * - table rules, which are indented and interleaved with spaces;
 * - the `---` horizontal rule, which is preceded by a blank line.
 */
function extractSectionTitles(document: string): string[] {
  const lines = document.split('\n');
  const titles: string[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line || line.trim().length === 0) continue;

    const markdownHeading = /^##\s+(.+)$/.exec(line);
    if (markdownHeading && markdownHeading[1]) {
      titles.push(markdownHeading[1].trim());
      continue;
    }

    const next = lines[index + 1];
    if (!next || next.length !== line.length) continue;
    if (!/^-+$/.test(next)) continue;
    titles.push(line.trim());
  }

  return titles;
}

/**
 * The developer export: format choice, live preview, share and copy.
 *
 * Far more information than the document's length lives here, but nothing the
 * builder does not produce: the section list and the size caption are both read
 * back out of the rendered document.
 */
export default function DeveloperExportScreen() {
  const theme = useTheme();
  const { colors } = theme;
  const { format, setFormat, document, regenerating, share, copy } =
    useDeveloperExport();

  const [error, setError] = useState<string | null>(null);
  const [copiedAt, setCopiedAt] = useState<number | null>(null);

  // ---- Derived ------------------------------------------------------------
  const byteLength = useMemo(() => utf8ByteLength(document), [document]);
  const sizeLabel = useMemo(() => {
    const kilobytes = byteLength / BYTES_PER_KB;
    return `${document.length.toLocaleString('en-US')} characters · ~${kilobytes.toFixed(1)} KB`;
  }, [byteLength, document.length]);

  const sections = useMemo(() => {
    const titles = extractSectionTitles(document);
    return titles.map((title, index) => {
      const key = normalizeSectionTitle(title);
      const known = KNOWN_SECTIONS.find((entry) => entry.match === key);
      return {
        key: `${index}-${key}`,
        position: index + 1,
        // The generated heading is the fallback, so a section added to the
        // builder shows up here even before this list knows about it.
        title: known ? known.title : displaySectionTitle(title),
        description: known ? known.description : FALLBACK_DESCRIPTION,
      };
    });
  }, [document]);

  const copied = copiedAt !== null;

  // Clear the "Copied" confirmation. The timer lives in an effect so a second
  // copy restarts it instead of racing the previous timeout.
  useEffect(() => {
    if (copiedAt === null) return;
    const timer = setTimeout(() => {
      setCopiedAt(null);
    }, COPIED_VISIBLE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [copiedAt]);

  // ---- Handlers -----------------------------------------------------------
  const goBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    // Deep-linking straight to this screen leaves no history to pop.
    router.replace('/(tabs)/settings');
  }, []);

  const handleFormatChange = useCallback(
    (value: string) => {
      // Any pending confirmation belongs to the previous document.
      setCopiedAt(null);
      setError(null);
      setFormat(toFormat(value));
    },
    [setFormat],
  );

  const handleShare = useCallback(async () => {
    setError(null);
    try {
      await share();
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {
        /* ignore — haptics unavailable (simulator, web, low power mode) */
      });
    } catch (shareError: unknown) {
      // The hook wraps failures in an `Error` with a readable message; anything
      // else is reported generically rather than thrown at the screen.
      setError(
        shareError instanceof Error
          ? shareError.message
          : 'Could not share the export.',
      );
    }
  }, [share]);

  const handleCopy = useCallback(async () => {
    setError(null);
    try {
      await copy();
      setCopiedAt(Date.now());
      Haptics.selectionAsync().catch(() => {
        /* ignore — haptics unavailable (simulator, web, low power mode) */
      });
    } catch (copyError: unknown) {
      setError(
        copyError instanceof Error
          ? copyError.message
          : 'Could not copy the export.',
      );
    }
  }, [copy]);

  return (
    <Screen scroll edges={['top', 'bottom']}>
      {/* Header ----------------------------------------------------------- */}
      <FadeIn>
        <View style={styles.headerRow}>
          <Pressable
            accessibilityLabel="Go back"
            accessibilityRole="button"
            hitSlop={spacing.sm}
            onPress={goBack}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <BackIcon size={22} color={colors.text} />
          </Pressable>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={[styles.headerTitle, { color: colors.text }]}
          >
            Developer export
          </Text>
          <Pressable
            accessibilityLabel="Share document"
            accessibilityRole="button"
            hitSlop={spacing.sm}
            onPress={() => {
              void handleShare();
            }}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <ShareIcon size={22} color={colors.accent} />
          </Pressable>
        </View>
      </FadeIn>

      {/* Intro ------------------------------------------------------------ */}
      <FadeIn delay={STAGGER_MS}>
        <Card style={styles.introCard}>
          <View style={styles.introHeader}>
            <DocumentIcon size={18} color={colors.accent} />
            <Text style={[styles.introTitle, { color: colors.text }]}>
              Agent-ready handoff
            </Text>
          </View>
          <Text style={[styles.body, { color: colors.textSecondary }]}>
            A single document describing this app: its purpose, architecture,
            data model, feature status, known limitations, changelog and the open
            roadmap — written so another agent can pick the project up cold.
          </Text>
          <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
            {LOCAL_ONLY_NOTE}
          </Text>
        </Card>
      </FadeIn>

      {/* Format ----------------------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 2}>
        <View style={styles.section}>
          <SectionHeader title="Format" />
          <SegmentedControl
            options={FORMAT_OPTIONS.map((option) => ({
              label: option.label,
              value: option.value,
            }))}
            value={format}
            onChange={handleFormatChange}
          />
        </View>
      </FadeIn>

      {/* Preview --------------------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 3}>
        <View style={styles.section}>
          <Card>
            <View style={styles.previewHeader}>
              <SectionHeader title="Preview" style={styles.previewHeaderText} />
              {regenerating ? (
                <ActivityIndicator
                  accessibilityLabel="Regenerating preview"
                  color={colors.textMuted}
                  size="small"
                  style={styles.previewSpinner}
                />
              ) : null}
              <Text
                accessibilityLabel={`${document.length} characters, about ${(
                  byteLength / BYTES_PER_KB
                ).toFixed(1)} kilobytes`}
                style={[styles.previewMeta, { color: colors.textMuted }]}
              >
                {sizeLabel}
              </Text>
            </View>

            <View
              style={[
                styles.previewFrame,
                {
                  backgroundColor: colors.surfaceSunken,
                  borderColor: colors.border,
                },
              ]}
            >
              <ScrollView
                accessibilityLabel="Generated document preview"
                nestedScrollEnabled
                showsVerticalScrollIndicator
                style={styles.previewScroll}
                contentContainerStyle={styles.previewContent}
              >
                <Text
                  selectable
                  style={[styles.previewText, { color: colors.textSecondary }]}
                >
                  {document}
                </Text>
              </ScrollView>
            </View>
          </Card>
        </View>
      </FadeIn>

      {/* Actions --------------------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 4}>
        <View style={styles.section}>
          <Button
            fullWidth
            icon={<ShareIcon size={18} color={colors.onAccent} />}
            label="Share document"
            onPress={() => {
              void handleShare();
            }}
            size="lg"
            variant="primary"
          />
          <Button
            fullWidth
            icon={<CopyIcon size={18} color={colors.text} />}
            label={copied ? 'Copied' : 'Copy to clipboard'}
            onPress={() => {
              void handleCopy();
            }}
            size="lg"
            style={styles.secondaryAction}
            variant="secondary"
          />
          {error !== null ? (
            <Text
              accessibilityLiveRegion="polite"
              accessibilityRole="alert"
              style={[styles.errorText, { color: colors.danger }]}
            >
              {error}
            </Text>
          ) : null}
        </View>
      </FadeIn>

      {/* What's included ------------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 5}>
        <View style={styles.section}>
          <SectionHeader
            title="What's included"
            subtitle={`${sections.length} sections in the generated document`}
          />
          <Card padded={false}>
            {sections.map((section, index) => (
              <View
                key={section.key}
                accessible
                accessibilityLabel={`Section ${section.position}, ${section.title}. ${section.description}`}
                style={[
                  styles.sectionRow,
                  index > 0 && {
                    borderTopColor: colors.border,
                    borderTopWidth: StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <Text style={[styles.sectionNumber, { color: colors.accent }]}>
                  {section.position}
                </Text>
                <View style={styles.sectionText}>
                  <Text
                    numberOfLines={1}
                    style={[styles.sectionTitle, { color: colors.text }]}
                  >
                    {section.title}
                  </Text>
                  <Text
                    style={[styles.sectionDescription, { color: colors.textMuted }]}
                  >
                    {section.description}
                  </Text>
                </View>
              </View>
            ))}
          </Card>
        </View>
      </FadeIn>

      <View style={styles.bottomSpacer} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: layout.sectionGap,
    // The back arrow hangs a little left so its glyph aligns with the text.
    marginLeft: -spacing.sm,
  },
  iconButton: {
    minWidth: minTouchTarget,
    minHeight: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  headerTitle: {
    flex: 1,
    fontSize: fontSizes.title3,
    fontWeight: fontWeights.semibold,
  },
  pressed: {
    opacity: 0.6,
  },
  introCard: {
    marginBottom: layout.sectionGap,
  },
  introHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  introTitle: {
    flex: 1,
    fontSize: fontSizes.headline,
    fontWeight: fontWeights.semibold,
  },
  body: {
    marginTop: spacing.sm,
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
  mutedNote: {
    marginTop: spacing.md,
    fontSize: fontSizes.caption,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  section: {
    marginBottom: layout.sectionGap,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  previewHeaderText: {
    flexShrink: 1,
    marginBottom: 0,
  },
  previewSpinner: {
    marginLeft: spacing.sm,
  },
  previewMeta: {
    flex: 1,
    marginLeft: spacing.sm,
    textAlign: 'right',
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.medium,
    ...tabularNums,
  },
  previewFrame: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  previewScroll: {
    maxHeight: PREVIEW_MAX_HEIGHT,
  },
  previewContent: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  previewText: {
    fontFamily: fontFamily.mono,
    fontSize: fontSizes.caption,
    lineHeight: 18,
    fontWeight: fontWeights.regular,
  },
  secondaryAction: {
    marginTop: spacing.md,
  },
  errorText: {
    marginTop: spacing.md,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.medium,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  sectionNumber: {
    minWidth: 20,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  sectionText: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
  },
  sectionDescription: {
    marginTop: spacing.xxs,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  bottomSpacer: {
    height: spacing.xxxl,
  },
});
