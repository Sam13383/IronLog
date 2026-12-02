/**
 * Persistence for body weight measurements.
 *
 * There is at most one entry per calendar day: writing twice on the same day
 * updates the existing entry rather than appending a duplicate, so the trend
 * chart stays clean.
 */

import type { BodyWeightEntry } from '@/domain/types';
import { addDays, formatShortDate, parseISODate, toISODate, todayISO } from '@/lib/dates';
import { createId } from '@/lib/id';
import { readJSON, STORAGE_KEYS, writeJSON } from '@/data/storage';

/** One point of the body weight chart. */
export interface BodyWeightPoint {
  x: number;
  y: number;
  label: string;
}

/** Normalizes any date-ish value to a `yyyy-mm-dd` day key. */
function dayKey(date: string): string {
  return toISODate(parseISODate(date));
}

async function readAll(): Promise<BodyWeightEntry[]> {
  const entries = await readJSON<BodyWeightEntry[]>(STORAGE_KEYS.bodyWeights, []);
  return Array.isArray(entries) ? entries : [];
}

async function persist(entries: BodyWeightEntry[]): Promise<void> {
  await writeJSON(STORAGE_KEYS.bodyWeights, entries);
}

export const bodyWeightRepository = {
  /** All entries, oldest first. */
  async list(): Promise<BodyWeightEntry[]> {
    const entries = await readAll();
    return [...entries].sort((a, b) => dayKey(a.date).localeCompare(dayKey(b.date)));
  },

  /** Most recent entry by calendar day. */
  async latest(): Promise<BodyWeightEntry | undefined> {
    const entries = await bodyWeightRepository.list();
    return entries[entries.length - 1];
  },

  /**
   * Creates or replaces the entry for `dateISO`'s calendar day.
   * A stored note is kept when `note` is omitted.
   */
  async upsertForDate(dateISO: string, weightKg: number, note?: string): Promise<BodyWeightEntry> {
    const key = dayKey(dateISO);
    const entries = await readAll();
    const index = entries.findIndex((entry) => dayKey(entry.date) === key);

    if (index !== -1) {
      const existing = entries[index];
      const updated: BodyWeightEntry = {
        ...existing,
        date: key,
        weightKg,
        ...(note === undefined ? {} : { note }),
      };
      const next = [...entries];
      next[index] = updated;
      await persist(next);
      return updated;
    }

    const created: BodyWeightEntry = {
      id: createId(),
      date: key,
      weightKg,
      ...(note === undefined ? {} : { note }),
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
   * Chart-ready points, oldest first. `days` limits the window to the last N
   * calendar days (including today); omit it for the full history. `x` is the
   * point index and `y` the weight in kg.
   */
  async series(days?: number): Promise<BodyWeightPoint[]> {
    const entries = await bodyWeightRepository.list();
    const cutoff =
      days !== undefined && days > 0
        ? toISODate(addDays(parseISODate(todayISO()), -(Math.trunc(days) - 1)))
        : undefined;
    const visible = cutoff === undefined
      ? entries
      : entries.filter((entry) => dayKey(entry.date) >= cutoff);
    return visible.map((entry, index) => ({
      x: index,
      y: entry.weightKg,
      label: formatShortDate(entry.date),
    }));
  },
};
