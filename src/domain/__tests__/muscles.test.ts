/// <reference types="jest" />

import {
  DECORATIVE_SLUGS,
  MUSCLES,
  MUSCLE_GROUP_TO_SLUGS,
  isMuscleSlug,
  musclesForView,
  type BodySlug,
  type MuscleSlug,
} from '@/domain/muscles';
import { MUSCLE_GROUPS, type MuscleGroup } from '@/domain/types';
import { bodyBack } from 'react-native-body-highlighter/dist/assets/bodyBack';
import { bodyFemaleBack } from 'react-native-body-highlighter/dist/assets/bodyFemaleBack';
import { bodyFemaleFront } from 'react-native-body-highlighter/dist/assets/bodyFemaleFront';
import { bodyFront } from 'react-native-body-highlighter/dist/assets/bodyFront';

// ---------------------------------------------------------------------------
// Cross-check helpers: the REAL slugs shipped in the library's SVG assets.
// ---------------------------------------------------------------------------

function slugsOf(parts: readonly { slug?: string }[]): string[] {
  return Array.from(new Set(parts.map((part) => String(part.slug)))).sort();
}

const FRONT_ASSET_SLUGS = slugsOf(bodyFront);
const BACK_ASSET_SLUGS = slugsOf(bodyBack);
const FEMALE_FRONT_ASSET_SLUGS = slugsOf(bodyFemaleFront);
const FEMALE_BACK_ASSET_SLUGS = slugsOf(bodyFemaleBack);
const ALL_ASSET_SLUGS = Array.from(
  new Set([...FRONT_ASSET_SLUGS, ...BACK_ASSET_SLUGS, ...FEMALE_FRONT_ASSET_SLUGS, ...FEMALE_BACK_ASSET_SLUGS]),
).sort();

/** Every muscle slug we declare, as plain strings. */
const DECLARED: string[] = MUSCLES.map((muscle) => muscle.slug);

describe('muscles — taxonomy', () => {
  it('declares exactly 16 muscles', () => {
    expect(MUSCLES).toHaveLength(16);
    expect(DECLARED).toHaveLength(16);
  });

  it('has unique slugs', () => {
    expect(new Set(DECLARED).size).toBe(DECLARED.length);
  });

  it('has a non-empty label and a valid region for every muscle', () => {
    for (const muscle of MUSCLES) {
      expect(muscle.label.trim().length).toBeGreaterThan(0);
      expect(muscle.label).not.toBe(muscle.slug);
      expect(['upper', 'lower', 'core']).toContain(muscle.region);
    }
  });

  it('has at least one rendering side per muscle', () => {
    for (const muscle of MUSCLES) {
      expect(muscle.sides.length).toBeGreaterThan(0);
      for (const side of muscle.sides) {
        expect(['front', 'back']).toContain(side);
      }
    }
    // No duplicates inside one `sides` array.
    for (const muscle of MUSCLES) {
      expect(new Set(muscle.sides).size).toBe(muscle.sides.length);
    }
  });

  it('covers each region', () => {
    const regions = new Set(MUSCLES.map((muscle) => muscle.region));
    expect(regions).toEqual(new Set(['upper', 'lower', 'core']));
  });

  it('labels every slug in a human readable form', () => {
    const byslug = new Map(MUSCLES.map((muscle) => [muscle.slug, muscle.label]));
    expect(byslug.get('abs')).toBe('Abs');
    expect(byslug.get('quadriceps')).toBe('Quadriceps');
    expect(byslug.get('lower-back')).toBe('Lower Back');
    expect(byslug.get('upper-back')).toBe('Upper Back');
  });
});

describe('muscles — decorative slugs', () => {
  it('lists the 7 decorative slugs', () => {
    expect([...DECORATIVE_SLUGS]).toEqual(['head', 'hair', 'neck', 'hands', 'feet', 'ankles', 'knees']);
    expect(DECORATIVE_SLUGS).toHaveLength(7);
  });

  it('never treats a decorative slug as a muscle', () => {
    for (const slug of DECORATIVE_SLUGS) {
      expect(isMuscleSlug(slug)).toBe(false);
      expect(DECLARED).not.toContain(slug);
    }
  });

  it('muscles and decorative slugs partition the 23 shipped slugs', () => {
    expect(new Set([...DECLARED, ...DECORATIVE_SLUGS]).size).toBe(23);
    expect(new Set([...DECLARED, ...DECORATIVE_SLUGS])).toEqual(new Set(ALL_ASSET_SLUGS));
  });
});

describe('muscles — isMuscleSlug', () => {
  it('accepts every declared muscle slug', () => {
    for (const muscle of MUSCLES) {
      expect(isMuscleSlug(muscle.slug)).toBe(true);
    }
  });

  it('rejects decorative slugs, README ghosts and junk', () => {
    expect(isMuscleSlug('head')).toBe(false);
    expect(isMuscleSlug('abductors')).toBe(false); // README-only slug, not shipped
    expect(isMuscleSlug('upperChest')).toBe(false); // no sub-groups in this library
    expect(isMuscleSlug('frontDeltoid')).toBe(false);
    expect(isMuscleSlug('')).toBe(false);
  });

  it('narrows the type so the slug can be used in a Record<MuscleSlug, …>', () => {
    const seen: MuscleSlug[] = [];
    for (const candidate of ['chest', 'head', 'nonsense', 'calves']) {
      if (isMuscleSlug(candidate)) seen.push(candidate);
    }
    expect(seen).toEqual(['chest', 'calves']);
  });
});

describe('muscles — musclesForView', () => {
  it('includes chest on the front view and excludes it on the back view', () => {
    expect(musclesForView('front')).toContain('chest');
    expect(musclesForView('back')).not.toContain('chest');
  });

  it('only ever returns declared muscles', () => {
    for (const slug of [...musclesForView('front'), ...musclesForView('back')]) {
      expect(DECLARED).toContain(slug);
    }
  });

  it('matches the slugs that the shipped assets actually contain', () => {
    // `musclesForView` follows the MUSCLES display order, so compare as sets.
    expect([...musclesForView('front')].sort()).toEqual(
      FRONT_ASSET_SLUGS.filter((slug) => isMuscleSlug(slug)),
    );
    expect([...musclesForView('back')].sort()).toEqual(
      BACK_ASSET_SLUGS.filter((slug) => isMuscleSlug(slug)),
    );
  });

  it('returns the same MUSCLE set for the female assets', () => {
    // The female back silhouette omits the decorative `head` and `ankles`
    // paths, so only the muscle subset is comparable — and it is identical.
    expect(FEMALE_FRONT_ASSET_SLUGS.filter((slug) => isMuscleSlug(slug))).toEqual(
      FRONT_ASSET_SLUGS.filter((slug) => isMuscleSlug(slug)),
    );
    expect(FEMALE_BACK_ASSET_SLUGS.filter((slug) => isMuscleSlug(slug))).toEqual(
      BACK_ASSET_SLUGS.filter((slug) => isMuscleSlug(slug)),
    );
  });

  it('documents that the female back silhouette drops two decorative paths', () => {
    expect(BACK_ASSET_SLUGS).toContain('head');
    expect(BACK_ASSET_SLUGS).toContain('ankles');
    expect(FEMALE_BACK_ASSET_SLUGS).not.toContain('head');
    expect(FEMALE_BACK_ASSET_SLUGS).not.toContain('ankles');
    // Purely decorative: the muscle vocabulary is unaffected.
    expect(DECORATIVE_SLUGS).toContain('head');
    expect(DECORATIVE_SLUGS).toContain('ankles');
  });

  it('is a subset of MUSCLES for both views', () => {
    for (const side of ['front', 'back'] as const) {
      for (const slug of musclesForView(side)) {
        expect(DECLARED).toContain(slug);
      }
    }
  });
});

describe('muscles — cross-check against the real library assets', () => {
  it('documents the real front-view slug list', () => {
    expect(FRONT_ASSET_SLUGS).toEqual([
      'abs',
      'adductors',
      'ankles',
      'biceps',
      'calves',
      'chest',
      'deltoids',
      'feet',
      'forearm',
      'hair',
      'hands',
      'head',
      'knees',
      'neck',
      'obliques',
      'quadriceps',
      'tibialis',
      'trapezius',
      'triceps',
    ]);
  });

  it('documents the real back-view slug list', () => {
    expect(BACK_ASSET_SLUGS).toEqual([
      'adductors',
      'ankles',
      'calves',
      'deltoids',
      'feet',
      'forearm',
      'gluteal',
      'hair',
      'hamstring',
      'hands',
      'head',
      'lower-back',
      'neck',
      'trapezius',
      'triceps',
      'upper-back',
    ]);
  });

  it('(a) every MuscleSlug we define exists in at least one shipped asset', () => {
    const missing = DECLARED.filter((slug) => !ALL_ASSET_SLUGS.includes(slug));
    expect(missing).toEqual([]);
  });

  it('(b) every shipped asset slug is either our muscle or decorative', () => {
    const known = new Set<string>([...DECLARED, ...DECORATIVE_SLUGS]);
    const unknown = ALL_ASSET_SLUGS.filter((slug) => !known.has(slug));
    expect(unknown).toEqual([]);
  });

  it('(c) all four assets together declare exactly 23 slugs', () => {
    expect(ALL_ASSET_SLUGS).toHaveLength(23);
  });

  it('derives `sides` from the assets: each muscle is listed exactly where it renders', () => {
    for (const muscle of MUSCLES) {
      const renderedSides: ('front' | 'back')[] = [];
      if (FRONT_ASSET_SLUGS.includes(muscle.slug)) renderedSides.push('front');
      if (BACK_ASSET_SLUGS.includes(muscle.slug)) renderedSides.push('back');
      expect({ slug: muscle.slug, sides: muscle.sides }).toEqual({
        slug: muscle.slug,
        sides: renderedSides,
      });
    }
  });

  it('pins the front-only and back-only muscles', () => {
    const frontOnly = musclesForView('front').filter((slug) => !musclesForView('back').includes(slug));
    const backOnly = musclesForView('back').filter((slug) => !musclesForView('front').includes(slug));
    expect([...frontOnly]).toEqual(['abs', 'obliques', 'chest', 'biceps', 'quadriceps', 'tibialis']);
    expect([...backOnly]).toEqual(['lower-back', 'upper-back', 'hamstring', 'gluteal']);
  });
});

describe('muscles — MUSCLE_GROUP_TO_SLUGS', () => {
  it('has an entry for every MuscleGroup value and none besides', () => {
    const keys = Object.keys(MUSCLE_GROUP_TO_SLUGS).sort();
    const expected = MUSCLE_GROUPS.map((group) => group.value).sort();
    expect(keys).toEqual(expected);
  });

  it('maps every group to a non-empty list of declared muscles', () => {
    for (const group of MUSCLE_GROUPS) {
      const slugs = MUSCLE_GROUP_TO_SLUGS[group.value];
      expect(slugs.length).toBeGreaterThan(0);
      for (const slug of slugs) {
        expect(DECLARED).toContain(slug);
        expect(isMuscleSlug(slug)).toBe(true);
      }
      // Subset, and no duplicate slugs within one group.
      expect(Array.from(new Set(slugs))).toEqual([...slugs]);
    }
  });

  it('pins the exact mapping table', () => {
    expect(MUSCLE_GROUP_TO_SLUGS).toEqual({
      chest: ['chest'],
      back: ['upper-back', 'lower-back', 'trapezius'],
      legs: ['quadriceps', 'hamstring', 'gluteal', 'calves', 'adductors'],
      shoulders: ['deltoids', 'trapezius'],
      arms: ['biceps', 'triceps', 'forearm'],
      core: ['abs', 'obliques'],
      fullBody: [
        'abs',
        'obliques',
        'lower-back',
        'chest',
        'upper-back',
        'trapezius',
        'deltoids',
        'biceps',
        'triceps',
        'forearm',
        'quadriceps',
        'hamstring',
        'gluteal',
        'adductors',
        'calves',
        'tibialis',
      ],
    });
  });

  it('gives fullBody every one of the 16 muscles exactly once', () => {
    const full = MUSCLE_GROUP_TO_SLUGS.fullBody;
    expect(full).toHaveLength(16);
    expect([...full].sort()).toEqual([...DECLARED].sort());
  });

  it('keeps the mapping many-to-one, never empty and never over-wide', () => {
    for (const group of MUSCLE_GROUPS) {
      const slugs = MUSCLE_GROUP_TO_SLUGS[group.value];
      if (group.value === 'fullBody') {
        expect(slugs).toHaveLength(16);
      } else {
        expect(slugs.length).toBeLessThanOrEqual(5);
      }
    }
  });

  it('is typed as Record<MuscleGroup, …> so a new group cannot be forgotten', () => {
    const group: MuscleGroup = 'legs';
    const slugs: readonly MuscleSlug[] = MUSCLE_GROUP_TO_SLUGS[group];
    expect(slugs).toContain('quadriceps');
  });

  it('every slug in the union of all groups is a valid BodySlug', () => {
    const union = new Set<string>();
    for (const group of MUSCLE_GROUPS) {
      for (const slug of MUSCLE_GROUP_TO_SLUGS[group.value]) union.add(slug);
    }
    const all: BodySlug[] = [...MUSCLES.map((m) => m.slug)];
    for (const slug of union) expect(all).toContain(slug);
  });
});
