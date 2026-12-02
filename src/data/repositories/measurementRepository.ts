/**
 * Persistence for tape-measure (girth) sessions.
 *
 * There is at most one entry per calendar day, mirroring
 * `bodyWeightRepository`: writing twice on the same day replaces that day's
 * readings rather than appending a duplicate, so the measurement trend stays
 * clean.
 *
 * Every read and every write goes through {@link sanitizeMeasurementEntry} /
 * {@link sanitizeReadings}. Storage is user-editable in a backup file and can
 * be left behind by a future build, so a value is only ever trusted after it
 * has passed the acceptance windows below. Centimetres are the storage unit;
 * the display unit is a settings concern (`@/lib/units`).
 */

import type { BodyMeasurementEntry, GirthReading, GirthSite } from '@/domain/types';
import { addDays, formatShortDate, parseISODate, toISODate, todayISO } from '@/lib/dates';
import { createId } from '@/lib/id';
import { readJSON, STORAGE_KEYS, writeJSON } from '@/data/storage';

/** One point of a girth trend chart. */
export interface GirthPoint {
  x: number;
  y: number;
  label: string;
}

/** Sites measured once, across the body's midline. */
const MIDLINE_SITES: readonly GirthSite[] = ['neck', 'shoulders', 'chest', 'waist', 'hips'];

/** Sites measured on both limbs. */
const PAIRED_SITES: readonly GirthSite[] = ['upperArm', 'forearm', 'thigh', 'calf'];

/**
 * Every known site, in the order the tape-measure form lists them. Sanitized
 * entries come back in this order, so a stored file cannot reorder the form.
 */
const GIRTH_SITES: readonly GirthSite[] = [...MIDLINE_SITES, ...PAIRED_SITES];

/** Lower bound of a plausible reading, for every site. */
const MIN_GIRTH_CM = 10;

/**
 * Upper bound of a plausible midline reading. The waist and chest carry more
 * range than a limb, so they get their own ceiling.
 */
const MAX_MIDLINE_CM = 250;

/** Upper bound of a plausible limb reading. */
const MAX_PAIRED_CM = 120;

/** True when `site` is measured on both limbs. */
function isPairedSite(site: GirthSite): boolean {
  return PAIRED_SITES.includes(site);
}

/** Narrows an untrusted value to a known {@link GirthSite}. */
function toGirthSite(value: unknown): GirthSite | undefined {
  if (typeof value !== 'string') return undefined;
  return GIRTH_SITES.find((site) => site === value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Normalizes any date-ish value to a `yyyy-mm-dd` day key. */
function dayKey(date: string): string {
  return toISODate(parseISODate(date));
}

/** Parses `value` into a day key, or `undefined` when it is not a real date. */
function toDayKey(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  const parsed = parseISODate(value);
  if (!Number.isFinite(parsed.getTime())) return undefined;
  return toISODate(parsed);
}

/** Rounds to the 0.1 cm a tape measure is read at. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Accepts one raw measurement value.
 *
 * Returns `undefined` for anything that is not a finite number inside
 * `MIN_GIRTH_CM..max`. Kept values are rounded to 0.1 cm.
 */
function sanitizeCm(value: unknown, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  if (value < MIN_GIRTH_CM || value > max) return undefined;
  return round1(value);
}

/** Trims a note to `undefined` when there is nothing to store. */
function cleanNote(note: string | undefined): string | undefined {
  if (note === undefined) return undefined;
  return note.trim() === '' ? undefined : note;
}

/**
 * Accepts one raw reading.
 *
 * The site decides which fields are legal: a midline reading keeps `cm` and
 * drops `leftCm`/`rightCm`, a paired reading keeps `leftCm`/`rightCm` and drops
 * `cm`. A reading left with no surviving value is dropped.
 */
function sanitizeReading(value: unknown): GirthReading | undefined {
  if (!isRecord(value)) return undefined;

  const site = toGirthSite(value.site);
  if (site === undefined) return undefined;

  if (isPairedSite(site)) {
    const leftCm = sanitizeCm(value.leftCm, MAX_PAIRED_CM);
    const rightCm = sanitizeCm(value.rightCm, MAX_PAIRED_CM);
    if (leftCm === undefined && rightCm === undefined) return undefined;
    return {
      site,
      ...(leftCm === undefined ? {} : { leftCm }),
      ...(rightCm === undefined ? {} : { rightCm }),
    };
  }

  const cm = sanitizeCm(value.cm, MAX_MIDLINE_CM);
  if (cm === undefined) return undefined;
  return { site, cm };
}

/**
 * Sanitizes a list of readings.
 *
 * One reading per site: a later duplicate replaces an earlier one, so a
 * hand-edited file cannot make the form show two waist fields. The result is
 * ordered by {@link GIRTH_SITES}.
 */
export function sanitizeReadings(value: unknown): GirthReading[] {
  if (!Array.isArray(value)) return [];

  const bySite = new Map<GirthSite, GirthReading>();
  for (const raw of value) {
    const reading = sanitizeReading(raw);
    if (reading !== undefined) bySite.set(reading.site, reading);
  }

  const readings: GirthReading[] = [];
  for (const site of GIRTH_SITES) {
    const reading = bySite.get(site);
    if (reading !== undefined) readings.push(reading);
  }
  return readings;
}

/**
 * Sanitizes one stored entry.
 *
 * Dropped entirely when the id or date is missing/unparseable, or when no
 * reading survives. The date is normalized to its `yyyy-mm-dd` day key.
 */
export function sanitizeMeasurementEntry(value: unknown): BodyMeasurementEntry | undefined {
  if (!isRecord(value)) return undefined;

  const id = typeof value.id === 'string' && value.id.trim() !== '' ? value.id : undefined;
  if (id === undefined) return undefined;

  const date = toDayKey(value.date);
  if (date === undefined) return undefined;

  const readings = sanitizeReadings(value.readings);
  if (readings.length === 0) return undefined;

  const note = cleanNote(typeof value.note === 'string' ? value.note : undefined);
  return { id, date, readings, ...(note === undefined ? {} : { note }) };
}

/**
 * Sanitizes a whole stored array.
 *
 * Deduplicates by day — the last entry in storage order wins — so a corrupt or
 * hand-merged file cannot produce two entries for one date. Sorted oldest first.
 */
function sanitizeEntries(value: unknown): BodyMeasurementEntry[] {
  if (!Array.isArray(value)) return [];

  const byDay = new Map<string, BodyMeasurementEntry>();
  for (const raw of value) {
    const entry = sanitizeMeasurementEntry(raw);
    if (entry !== undefined) byDay.set(entry.date, entry);
  }

  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

async function readAll(): Promise<BodyMeasurementEntry[]> {
  const stored = await readJSON<unknown>(STORAGE_KEYS.measurements, []);
  return sanitizeEntries(stored);
}

async function persist(entries: BodyMeasurementEntry[]): Promise<void> {
  await writeJSON(STORAGE_KEYS.measurements, entries);
}

/** The value of `site` inside `entry`, for the requested limb. */
function valueForSite(
  entry: BodyMeasurementEntry,
  site: GirthSite,
  side: 'left' | 'right',
): number | undefined {
  const reading = entry.readings.find((candidate) => candidate.site === site);
  if (reading === undefined) return undefined;
  if (!isPairedSite(site)) return reading.cm;
  return side === 'right' ? reading.rightCm : reading.leftCm;
}

export const measurementRepository = {
  /** All entries, oldest first. */
  async list(): Promise<BodyMeasurementEntry[]> {
    return readAll();
  },

  /** Most recent entry by calendar day. */
  async latest(): Promise<BodyMeasurementEntry | undefined> {
    const entries = await readAll();
    return entries[entries.length - 1];
  },

  /**
   * Creates or replaces the entry for `dateISO`'s calendar day.
   *
   * The day's readings are REPLACED wholesale, not merged: the form submits the
   * whole session, so a site cleared there must disappear here too. A stored
   * note is kept when `note` is omitted. Readings are sanitized before they are
   * written, so nothing invalid ever reaches storage.
   */
  async upsertForDate(
    dateISO: string,
    readings: GirthReading[],
    note?: string,
  ): Promise<BodyMeasurementEntry> {
    const key = dayKey(dateISO);
    const entries = await readAll();
    const clean = sanitizeReadings(readings);
    const index = entries.findIndex((entry) => entry.date === key);

    if (index !== -1) {
      const existing = entries[index];
      const nextNote = note === undefined ? existing.note : cleanNote(note);
      const updated: BodyMeasurementEntry = {
        id: existing.id,
        date: key,
        readings: clean,
        ...(nextNote === undefined ? {} : { note: nextNote }),
      };
      const next = [...entries];
      next[index] = updated;
      await persist(next);
      return updated;
    }

    const storedNote = cleanNote(note);
    const created: BodyMeasurementEntry = {
      id: createId(),
      date: key,
      readings: clean,
      ...(storedNote === undefined ? {} : { note: storedNote }),
    };
    await persist([...entries, created]);
    return created;
  },

  /** Removes one entry by id. */
  async remove(id: string): Promise<void> {
    const entries = await readAll();
    const next = entries.filter((entry) => entry.id !== id);
    if (next.length !== entries.length) {
      await persist(next);
    }
  },

  /**
   * Chart-ready points for one site, oldest first.
   *
   * `y` is the site's value in centimetres. Midline sites read `cm` and ignore
   * `side`; paired sites read `leftCm`/`rightCm` and default to the left limb.
   * Entries that do not carry the site are skipped. `days` limits the window to
   * the last N calendar days (including today); omit it for the full history.
   */
  async seriesForSite(
    site: GirthSite,
    side: 'left' | 'right' = 'left',
    days?: number,
  ): Promise<GirthPoint[]> {
    const entries = await readAll();
    const cutoff =
      days !== undefined && days > 0
        ? toISODate(addDays(parseISODate(todayISO()), -(Math.trunc(days) - 1)))
        : undefined;
    const visible =
      cutoff === undefined ? entries : entries.filter((entry) => entry.date >= cutoff);

    const points: GirthPoint[] = [];
    for (const entry of visible) {
      const y = valueForSite(entry, site, side);
      if (y === undefined) continue;
      points.push({ x: points.length, y, label: formatShortDate(entry.date) });
    }
    return points;
  },
};
