/**
 * Structured project metadata.
 *
 * This is the single source of truth for the in-app developer export: the
 * document builder only formats, it never invents content. Keeping it as data
 * (rather than embedded prose) means a future "export as JSON" or "upload to a
 * support agent" flow can reuse exactly the same payload.
 *
 * Everything below describes the app as it actually is. When a feature ships or
 * slips, update this file — the export follows automatically.
 */

/** Implementation state of one feature. */
export interface FeatureStatus {
  feature: string;
  status: 'done' | 'partial' | 'planned';
  notes: string;
}

/** A field of one persisted entity. */
export interface EntityField {
  name: string;
  type: string;
  notes?: string;
}

/** A persisted entity and its fields. */
export interface EntityModel {
  entity: string;
  fields: EntityField[];
  relations?: string[];
}

/** One entry of the changelog. */
export interface ChangelogEntry {
  version: string;
  date: string;
  changes: string[];
}

/** One roadmap item with its priority. */
export interface RoadmapItem {
  priority: 'high' | 'medium' | 'low';
  item: string;
}

/** Everything the developer export needs to know about the project. */
export interface ProjectMeta {
  appName: string;
  version: string;
  generatedAtPlaceholder: string;
  purpose: string;
  platform: string;
  techStack: string[];
  architecture: { layer: string; description: string }[];
  dataModel: EntityModel[];
  features: FeatureStatus[];
  knownLimitations: string[];
  changelog: ChangelogEntry[];
  roadmap: RoadmapItem[];
  buildAndInstall: string[];
  fileStructure: string[];
  notesForNextAgent: string[];
}

/** The IronLog project description used by the developer export. */
export const PROJECT_META: ProjectMeta = {
  appName: 'IronLog',
  version: '1.3.0',
  // Replaced with a real ISO timestamp at build time by the export builder.
  generatedAtPlaceholder: '<generated-at-runtime>',
  purpose:
    'Offline-first strength training log for iOS whose home screen is an ' +
    'anatomical body map. Track exercises and sets without having to start a ' +
    'workout first, see which of 16 muscle groups you have actually trained, read ' +
    'BMI, lean mass and FFMI off your latest weigh-in, check strength against ' +
    'bodyweight standards, training volume, development and tape-measure size as ' +
    'four separate answers, follow progression and personal records, log body ' +
    'weight, and review history and statistics. All data stays on the device; ' +
    'there is no account and no network dependency.',
  platform: 'iOS (React Native), portrait only, dark-first design',

  techStack: [
    'Expo SDK 58 (installed: expo 58.1.1) with Continuous Native Generation — no ios/ or android/ folders in the repo',
    'React Native 0.88.1',
    'React 19.3',
    'TypeScript 6 in strict mode',
    'Expo Router 58.0.34 (file-based routing from app/)',
    '@react-native-async-storage/async-storage for all persistence',
    'react-native-svg for charts, icons and the body map (no chart library, no icon font)',
    'react-native-body-highlighter 3.2.0 (MIT) for the four anatomical silhouettes and the Body component',
    'expo-haptics, expo-blur, expo-linear-gradient, expo-sharing, expo-file-system, expo-clipboard',
    'expo-constants, expo-status-bar, expo-linking, react-native-safe-area-context, react-native-screens',
    'react-dom, react-native-web and @expo/metro-runtime only for a browser preview; the product target is iOS',
    'Jest with jest-expo preset for unit tests (27 suites / 1007 tests)',
    'No state-management library: module-level stores read through useSyncExternalStore',
    'No date library: src/lib/dates.ts implements everything needed',
    'No NativeWind/Tailwind: StyleSheet plus design tokens in src/theme',
    'No health or medical service: BMI, lean mass and FFMI are computed on-device by a pure module from user-supplied height, weight and body-fat inputs, and are labelled as estimates in the UI',
    'Muscle balance adds NO dependency: four pure TypeScript domain modules (trend, strengthStandards, girth, muscleBalance), one repository over the existing AsyncStorage layer, and screens built from the existing UI kit',
  ],

  architecture: [
    {
      layer: 'app/',
      description:
        'Expo Router screens and layouts. Every file here is a route. Screens ' +
        'only compose feature hooks and components; they hold no persistence logic.',
    },
    {
      layer: 'src/features/',
      description:
        'Feature layer: hooks and providers between the repository layer and the ' +
        'screens. Owns the read models (useHistory, useStats, useBodyWeight, ' +
        'useMuscleStatus), the live workout state machine (activeWorkoutStore), ' +
        'settings, and the developer export. Reactivity uses module-level stores ' +
        'plus useSyncExternalStore and a shared data-version signal, never prop ' +
        'drilling.',
    },
    {
      layer: 'src/domain/',
      description:
        'Pure domain model and calculations: types.ts defines the entities, ' +
        'calc.ts derives volume, one-rep-max estimates, PRs, progression and ' +
        'streaks, bodyComposition.ts derives BMI, lean mass and FFMI, and ' +
        'muscles.ts / exerciseMuscles.ts / muscleStatus.ts define the anatomy ' +
        'taxonomy, the derived per-exercise targeting and the 6-level heatmap ' +
        'scoring. No I/O, no mutation of inputs, fully unit tested.',
    },
    {
      layer: 'src/data/',
      description:
        'Persistence: typed AsyncStorage JSON layer (storage.ts) plus one ' +
        'repository per entity, a seeding module for the starter exercise library, ' +
        'and a cascade helper so deleting an exercise cannot orphan sets or records.',
    },
    {
      layer: 'src/components/',
      description:
        'Presentational components: a UI kit (Screen, Card, Button, Chip, Stepper, ' +
        'Sheet, StatTile, SegmentedControl, ProgressRing, ListRow, EmptyState, ' +
        'Divider, FadeIn), SVG chart primitives (BarChart, LineChart), and the ' +
        'body components (BodyMap, CompositionCard, HeatmapLegend, ' +
        'MuscleListFallback, NeglectedList).',
    },
    {
      layer: 'src/theme/',
      description:
        'Design tokens (spacing, radius, type scale, durations, touch targets) and ' +
        'the ThemeProvider that resolves dark/light/system into concrete colours.',
    },
    {
      layer: 'Muscle-body subsystem',
      description:
        'Four layers, one direction: pure scoring in src/domain (muscles.ts, ' +
        'exerciseMuscles.ts, muscleStatus.ts) -> a cached read model in ' +
        'src/features/body/useMuscleStatus.ts keyed on (dataVersion, mode, clock) ' +
        '-> presentational bodies in src/components/body -> the home screen ' +
        '(app/(tabs)/index.tsx) and the muscle detail route ' +
        '(app/muscle/[slug].tsx). BodyMap is the only module that imports ' +
        'react-native-body-highlighter.',
    },
    {
      layer: 'Body-composition subsystem',
      description:
        'Pure maths in src/domain/bodyComposition.ts (BMI, lean mass, FFMI, ' +
        'height-normalised FFMI and their bands) -> persisted inputs on AppSettings ' +
        '(heightCm, bodyFatPercent, bodyGender) edited in the Settings "Body" ' +
        'section -> presentational formatting in ' +
        'src/components/body/CompositionCard.tsx, rendered above the muscle map with ' +
        'the latest weigh-in. Nothing derived is stored and the component never ' +
        'computes its own figures.',
    },
    {
      layer: 'Muscle-balance subsystem',
      description:
        'Four layers, one direction: pure signals in src/domain (trend.ts, ' +
        'strengthStandards.ts, girth.ts) aggregated by src/domain/muscleBalance.ts, ' +
        'which returns 16 rows plus coverage, lift ratios and a separate waist card ' +
        '-> two cached read models in src/features/balance (useMuscleBalance keys its ' +
        'RAW LISTS on the data version alone and its REPORTS on ' +
        '(dataVersion, referenceSex, heightCm, lengthUnit, clock), so a settings ' +
        'change recomputes without re-reading storage; useMeasurements is the ' +
        'tape-measure read model) -> presentational components in ' +
        'src/components/balance (StrengthTierBadge, SignalBar, BalanceRow, FocusCard, ' +
        'HowToMeasureSheet) -> the routes app/muscle-balance.tsx, app/measurements.tsx, ' +
        'the summary card on app/(tabs)/stats.tsx and the Strength / Development / ' +
        'Size cards on app/muscle/[slug].tsx. Nothing derived is stored, and the ' +
        'waist card never feeds a muscle ranking.',
    },
    {
      layer: 'Workout-session lifecycle',
      description:
        'activeWorkoutStore creates sessions implicitly: addExercise and addSet go ' +
        'through ensureStarted, so the first logged thing stamps startedAt. ' +
        'hasContent (at least one exercise block) distinguishes a real draft from the ' +
        'empty one the workout screen creates on mount, and discardIfEmpty drops that ' +
        'empty draft on unmount. Every other action stays a no-op on an idle store.',
    },
    {
      layer: 'Dependency rule',
      description:
        'features may import from domain, data, lib, components and theme. The ' +
        'reverse never happens: domain, data and components know nothing about ' +
        'features, so the dependency graph stays acyclic.',
    },
  ],

  dataModel: [
    {
      entity: 'Exercise',
      fields: [
        { name: 'id', type: 'string', notes: 'Locally generated, offline-unique' },
        { name: 'name', type: 'string', notes: 'Display name, alphabetically sorted' },
        {
          name: 'muscleGroup',
          type: 'MuscleGroup',
          notes: 'chest | back | legs | shoulders | arms | core | fullBody',
        },
        {
          name: 'equipment',
          type: 'Equipment',
          notes: 'barbell | dumbbell | machine | cable | bodyweight | other',
        },
        { name: 'notes', type: 'string (optional)', notes: 'Cues and setup reminders' },
        { name: 'isCustom', type: 'boolean', notes: 'False for the 40 seeded movements' },
        { name: 'createdAt', type: 'string', notes: 'ISO timestamp' },
      ],
      relations: [
        'Referenced by ExerciseSet.exerciseId inside WorkoutSession',
        'Referenced by PersonalRecord.exerciseId',
        'Its fine-grained muscle targets are DERIVED at read time by resolveMuscleTargets (src/domain/exerciseMuscles.ts) from the exercise name, then its muscleGroup as a fallback — nothing is stored on the entity, so no migration was needed',
      ],
    },
    {
      entity: 'ExerciseSet',
      fields: [
        { name: 'id', type: 'string' },
        { name: 'exerciseId', type: 'string', notes: 'FK to Exercise' },
        { name: 'setNumber', type: 'number', notes: 'Position within its exercise in the session' },
        { name: 'reps', type: 'number' },
        { name: 'weightKg', type: 'number', notes: 'Always kilograms; converted only for display' },
        { name: 'rpe', type: 'number (optional)', notes: 'Rate of perceived exertion, 1-10' },
        { name: 'isWarmup', type: 'boolean', notes: 'Warmup sets are excluded from volume, PRs and the muscle map' },
        { name: 'isDone', type: 'boolean', notes: 'False when the set was planned but skipped' },
        { name: 'restSeconds', type: 'number (optional)', notes: 'Rest taken after the set' },
        { name: 'completedAt', type: 'string (optional)', notes: 'ISO timestamp' },
        { name: 'notes', type: 'string (optional)' },
      ],
      relations: ['Embedded inside WorkoutSession.sets (never stored on its own)'],
    },
    {
      entity: 'WorkoutSession',
      fields: [
        { name: 'id', type: 'string' },
        { name: 'date', type: 'string', notes: 'yyyy-mm-dd, the day the session started' },
        { name: 'title', type: 'string (optional)', notes: 'e.g. "Push Day"' },
        { name: 'durationSeconds', type: 'number' },
        { name: 'bodyWeightKg', type: 'number (optional)', notes: 'Body weight recorded with the session' },
        { name: 'notes', type: 'string (optional)' },
        { name: 'sets', type: 'ExerciseSet[]', notes: 'Embedded array, stored atomically' },
        { name: 'startedAt', type: 'string', notes: 'ISO timestamp' },
        { name: 'finishedAt', type: 'string (optional)', notes: 'ISO timestamp' },
      ],
      relations: [
        'Contains many ExerciseSet (embedded)',
        'Referenced by PersonalRecord.sessionId',
        'Its per-session muscle rollup is computed on screen, never stored',
        'startedAt is stamped when the session is created — which happens implicitly when the first exercise or set is logged — and is never rewritten on save; durationSeconds is derived from it at finish time, and date is the day it started, so a session crossing midnight stays on the training day',
      ],
    },
    {
      entity: 'BodyWeightEntry',
      fields: [
        { name: 'id', type: 'string' },
        { name: 'date', type: 'string', notes: 'yyyy-mm-dd, at most one entry per day' },
        { name: 'weightKg', type: 'number', notes: 'Kilograms, one decimal' },
        { name: 'note', type: 'string (optional)' },
      ],
      relations: [
        'Unique per calendar day: a second write updates the existing entry',
        'Its sibling collection is the tape measurements: BodyMeasurementEntry[] under ironlog.v1.measurements through measurementRepository, one entry per calendar day, all values in centimetres',
        'The three measurement types live in src/domain/types.ts: GirthSite (nine sites - neck, shoulders, chest, waist, hips, upperArm, forearm, thigh, calf), GirthReading ({ site, cm? } for the five midline sites, { site, leftCm?, rightCm? } for the four paired ones - the site decides which fields are legal) and BodyMeasurementEntry ({ id, date, readings, note? })',
        'A measurement entry is sanitised on read AND on write: a known site, a finite number in 10-250 cm (midline) or 10-120 cm (paired), rounded to 0.1 cm, one reading per site (last wins), and an invalid reading dropped individually rather than discarding the entry. upsertForDate REPLACES that day\'s readings wholesale rather than merging them',
        'The girth trend, the left/right asymmetry and the waist assessment built from those entries are all DERIVED and never stored. The measurement collection is documented here, and in the Muscle-balance subsystem row above, rather than as a seventh data-model entity because this table is pinned to its six original entities by the export test',
      ],
    },
    {
      entity: 'PersonalRecord',
      fields: [
        { name: 'id', type: 'string' },
        { name: 'exerciseId', type: 'string', notes: 'FK to Exercise' },
        {
          name: 'type',
          type: 'PRType',
          notes: 'maxWeight | maxReps | estimated1RM | maxVolume',
        },
        { name: 'value', type: 'number', notes: 'Kg for weight/volume, reps for maxReps' },
        { name: 'achievedAt', type: 'string', notes: 'ISO timestamp' },
        { name: 'sourceSetId', type: 'string (optional)', notes: 'The set that produced the record' },
        { name: 'sessionId', type: 'string (optional)', notes: 'Session that produced the record' },
      ],
      relations: ['One record per (exerciseId, type) pair; highest value wins'],
    },
    {
      entity: 'AppSettings',
      fields: [
        { name: 'weightUnit', type: "'kg' | 'lbs'", notes: 'Display only; storage is always kg' },
        { name: 'themeMode', type: "'dark' | 'light' | 'system'" },
        { name: 'healthKitEnabled', type: 'boolean', notes: 'Reserved: HealthKit sync is not implemented' },
        { name: 'onboardingCompleted', type: 'boolean' },
        { name: 'defaultRestSeconds', type: 'number', notes: 'Default 90' },
        { name: 'bodyGender', type: "'male' | 'female'", notes: 'Silhouette the body map draws, and the band set used for the FFMI interpretation' },
        { name: 'muscleColorMode', type: "'volume' | 'recency'", notes: 'Which question the body map colours answer' },
        {
          name: 'heightCm',
          type: 'number (optional)',
          notes: 'Body height in centimetres, 100-250; undefined until the user sets it, and cleared when out of range',
        },
        {
          name: 'bodyFatPercent',
          type: 'number (optional)',
          notes: 'Approximate body-fat percentage, 3-60; undefined until the user sets it, and cleared when out of range',
        },
        {
          name: 'referenceSex',
          type: "'male' | 'female' (optional)",
          notes:
            'Selects the strength-standard table. Deliberately NOT derived from bodyGender, which only picks the silhouette and the FFMI band set; asked once, may be cleared (which hides every strength tier), and never inferred',
        },
        {
          name: 'lengthUnit',
          type: "'cm' | 'in' (optional)",
          notes: 'Display unit for tape measurements. Storage is always centimetres, converted at the screen edge by src/lib/units.ts',
        },
      ],
      relations: [
        'Stored as a single object under one AsyncStorage key, merged over DEFAULT_SETTINGS by settingsRepository.withDefaults()',
        'Four fields are OPTIONAL ON PURPOSE (heightCm, bodyFatPercent, referenceSex, lengthUnit): undefined is a legal, meaningful value ("the user has not provided this"), never 0 and never a sentinel',
        'DERIVED vs PERSISTED: heightCm, bodyFatPercent, referenceSex and lengthUnit are PERSISTED user inputs; BMI, FFMI, lean mass, per-exercise muscle targets, strength tiers, balance flags, balance statuses, development trends, girth trends, asymmetry and the waist assessment are all DERIVED and never stored',
        'CRITICAL TRAP for the next agent: withDefaults() rebuilds the object field by field with `?? DEFAULT_SETTINGS.<key>`, so a field added to AppSettings but forgotten there is silently DROPPED on read — add the field to AppSettings, DEFAULT_SETTINGS and withDefaults() together, plus the commit() comparison in useSettings so a change re-renders',
        'The two body-map preferences (bodyGender, muscleColorMode) also live here; the separate ironlog.settings.gender / .muscleColorMode keys of the 1.1 build are gone, and a reset to defaults now clears them',
      ],
    },
  ],

  features: [
    {
      feature: 'Muscle balance',
      status: 'done',
      notes:
        'Route /muscle-balance answers four separate questions per muscle instead of one ' +
        'score: strength against bodyweight standards, volume over a rolling four-week ' +
        'window, development as a within-user strength trend, and (optionally) tape-measure ' +
        'size. Sections: a coverage strip, a reference-sex prompt, a focus card for the ' +
        'muscles carrying an action flag, the full 16-row table sortable by attention or ' +
        'name, strength versus intermediate per anchor lift, three coaching-heuristic lift ' +
        'ratios, development, size and symmetry, and a separate waist/health card. There is ' +
        'deliberately no 0-100 balance score and no absolute circumference norm; ' +
        'docs/MUSCLE_BALANCE.md is the normative definition and its section 11 records the ' +
        'ambiguities the implementation resolved.',
    },
    {
      feature: 'Strength tiers vs bodyweight standards',
      status: 'done',
      notes:
        'Five anchor lifts (Barbell Bench Press, Barbell Back Squat, Deadlift, Overhead Press, ' +
        'Barbell Row) rated Beginner/Novice/Intermediate/Advanced/Elite against male and ' +
        'female bodyweight-ratio tables in src/domain/strengthStandards.ts - the single source ' +
        'of every strength threshold, versioned by STANDARDS_VERSION. The current value is the ' +
        'best estimated 1RM of the last 90 days over the nearest weigh-in on or before the set ' +
        'date (at most 180 days old), and ratings reach muscles through primary targets only. ' +
        '7 of the 16 muscles have a standard; the other nine report "no strength standard" ' +
        'with the no-standard flag, which means no statement is possible, never "weak".',
    },
    {
      feature: 'Tape measurements with symmetry',
      status: 'done',
      notes:
        'Nine girth sites - five midline (neck, shoulders, chest, waist, hips) and four ' +
        'paired (upper arm, forearm, thigh, calf) - logged at /measurements, one entry per ' +
        'calendar day and stored in centimetres regardless of the display unit. The ' +
        'left/right difference is flagged at 1.0 cm and reported as information from 0.5 cm, ' +
        'and every delta is compared with the ISAK technical error (0.5 cm for the compact ' +
        'sites, 1.0 cm for the long-span ones) so a change smaller than the tape can resolve ' +
        'is labelled noise. The measurement protocol lives in HowToMeasureSheet.',
    },
    {
      feature: 'Waist and hip health reference',
      status: 'done',
      notes:
        'Waist-to-hip, waist-to-height and the WHO waist bands appear on their own card, ' +
        'never in a muscle ranking and never as a diagnosis: a waist circumference is fat ' +
        'plus visceral mass plus skeletal frame plus gut air, not a muscle measurement. ' +
        'Ratios are reported to three decimals so waist-to-height reads 0.467 rather than 0.47.',
    },
    {
      feature: 'Reference sex and measurement unit settings',
      status: 'done',
      notes:
        'Two optional settings in the Settings Training section. referenceSex (male/female) ' +
        'selects the strength-standard table and is deliberately independent of the body-map ' +
        'figure: it is asked once, may be cleared (which hides every tier), and is never ' +
        'inferred from bodyGender. lengthUnit (cm/in) is display only - storage is always ' +
        'centimetres.',
    },
    {
      feature: 'Muscle body home screen',
      status: 'done',
      notes:
        'The anatomy map owns the first viewport: front/back silhouettes, male or ' +
        'female figure, the 6-level heatmap and its legend, a start/continue-workout ' +
        'action, the neglected-muscles list and the accessible list of all 16 muscles. ' +
        'Above it sit the body-composition band and an always-available weight input; ' +
        'the active-workout banner, last workout, records, body weight and quick ' +
        'actions sit underneath, with the colour-mode and figure controls at the foot.',
    },
    {
      feature: 'Log a set without starting a workout',
      status: 'done',
      notes:
        'Logging the first exercise or set creates the session implicitly, stamped ' +
        'with a real startedAt at the moment it was logged. There is no start button ' +
        'to find: the workout screen creates a draft on mount, discards it again on ' +
        'unmount when nothing was logged, and the home banner reports only a draft ' +
        'that actually holds an exercise.',
    },
    {
      feature: 'Body-composition readout (BMI / FFMI / lean mass)',
      status: 'done',
      notes:
        'One band above the muscle map shows BMI, the height-normalised FFMI and lean ' +
        'mass, each with its category label, plus a "BMI and FFMI are estimates, not ' +
        'medical advice" footnote. Derived on device by src/domain/bodyComposition.ts ' +
        'from the latest weigh-in plus the height and body-fat settings; every column ' +
        'degrades on its own and the card links to Settings for the missing input. The ' +
        'FFMI bands are a fitness interpretation, not a medical classification.',
    },
    {
      feature: 'Height and body-fat settings',
      status: 'done',
      notes:
        'Two optional numeric fields in the Settings "Body" section: heightCm ' +
        '(100-250 cm) and bodyFatPercent (3-60 %). The store validates them, rounds to ' +
        'one decimal and CLEARS an out-of-range or non-finite value instead of storing ' +
        'it, reporting the rejection inline. undefined means "not provided".',
    },
    {
      feature: 'Muscle heatmap and scoring',
      status: 'done',
      notes:
        '16 muscles scored as weighted working sets (primary 1, secondary 0.5, ' +
        'warmups excluded) over a rolling 7-day window, reduced to 6 discrete levels ' +
        'over a fixed grey/red/orange/yellow/yellow-green/green palette.',
    },
    {
      feature: 'Volume and Recency colour modes',
      status: 'done',
      notes:
        'The same six colours answer either "how much volume this week" or "how long ' +
        'since this muscle was trained"; the choice is persisted and switching back ' +
        'to a mode already computed is instant.',
    },
    {
      feature: 'Muscle detail screen',
      status: 'done',
      notes:
        'Route /muscle/[slug]: level badge, region and last-trained line, three stat ' +
        'tiles, a 7-day weighted-set chart, the exercises that train the muscle ' +
        '(primary movers first with 30-day set counts), recent sessions, and a pinned ' +
        '"Train this muscle" action that appends to or replaces the current draft.',
    },
    {
      feature: 'Neglected muscles',
      status: 'done',
      notes:
        'The up-to-three least recently trained muscle groups, surfaced on the home ' +
        'screen with a positive empty state when every group was hit in the last week.',
    },
    {
      feature: 'Per-exercise muscle targeting',
      status: 'done',
      notes:
        'Curated primary/secondary targets for all 40 seeded movements. DERIVED at ' +
        'read time from the exercise name, with the coarse muscle group as a fallback ' +
        'for custom exercises, so nothing is persisted and no storage migration was needed.',
    },
    {
      feature: 'Per-set muscle feedback',
      status: 'done',
      notes:
        'In the live workout: a "trained so far" summary under the top bar, the ' +
        'muscles each exercise targets under its name, and a short banner naming the ' +
        'primary muscles a completed set just hit.',
    },
    {
      feature: 'Per-session muscle summary',
      status: 'done',
      notes:
        'The session report shows a body map built from that session sets only, ' +
        'per-muscle set and volume rows, and a per-muscle delta against the previous ' +
        'session.',
    },
    {
      feature: 'Accessible muscle list',
      status: 'done',
      notes:
        'All 16 muscles as plain rows with a colour dot, name and recency. Always ' +
        'rendered, and the colour-blind and VoiceOver path through the map; every ' +
        'legend swatch spells out its level and colour word too.',
    },
    {
      feature: 'Exercise library',
      status: 'done',
      notes:
        '40 seeded movements, create/edit/delete custom exercises with muscle group ' +
        'and equipment, case-insensitive name search, filtering by muscle group.',
    },
    {
      feature: 'Live workout and set tracking',
      status: 'done',
      notes:
        'Add exercises and sets, edit reps/weight/RPE, mark sets done, warmup flag, ' +
        'duplicate and delete sets. New sets inherit reps and weight from the previous ' +
        'set. No explicit start step: the draft is created on arrival or by the first ' +
        'logged exercise/set, and an empty draft is discarded when the screen closes.',
    },
    {
      feature: 'Rest timer',
      status: 'done',
      notes:
        'Starts automatically when a work set is completed, uses the configured ' +
        'default rest duration, can be skipped or extended, survives navigation, ' +
        'and is derived from an absolute end timestamp so it cannot drift.',
    },
    {
      feature: 'Workout sessions and summary',
      status: 'done',
      notes:
        'Sessions persist on finish with duration, volume, working sets and total ' +
        'reps; the summary screen compares each exercise with the previous session.',
    },
    {
      feature: 'Body weight tracking',
      status: 'done',
      notes:
        'One entry per day, 7/30/90/all-time windows, line chart, latest weight, ' +
        'average and trend.',
    },
    {
      feature: 'Progression and personal records',
      status: 'done',
      notes:
        'Detects max weight, max reps, estimated 1RM and max set volume records; ' +
        'recalculated when a session is finished.',
    },
    {
      feature: 'History and calendar',
      status: 'done',
      notes: 'Sessions grouped by day, month calendar view, session deletion.',
    },
    {
      feature: 'Statistics',
      status: 'done',
      notes:
        'Volume by muscle group, 12-week volume trend, training frequency, weekly ' +
        'streak, lifetime totals, top personal records.',
    },
    {
      feature: 'Developer export',
      status: 'done',
      notes:
        'Generates a complete project brief (architecture, data model, feature ' +
        'status, limitations, changelog, roadmap, build steps, file tree) as ' +
        'Markdown or plain text, shareable as a file or copyable to the clipboard.',
    },
    {
      feature: 'Settings',
      status: 'done',
      notes:
        'Weight unit (kg/lbs), theme mode (dark/light/system), body map figure and ' +
        'colour mode, a Body section with the optional height and body-fat inputs, a ' +
        'Training section with the default rest duration, the reference sex for strength ' +
        'standards (clearable) and the measurement unit (cm/in, display only), the ' +
        'onboarding flag, and reset to defaults.',
    },
    {
      feature: 'Backup, restore and CSV export',
      status: 'done',
      notes:
        'Settings -> Data -> Backup & restore writes a versioned JSON document ' +
        '(format "ironlog-backup", version 1) holding exercises, sessions with every ' +
        'set, body weight, personal records and settings. It is shared through the ' +
        'system share sheet, copied to the clipboard where no share sheet exists, and ' +
        'available as RFC-4180 CSV for sessions and sets. Restore validates the ' +
        'format, sanitizes each row, previews counts, and replaces all local data ' +
        'only after confirmation.',
    },
    {
      feature: 'Interrupted-workout recovery',
      status: 'done',
      notes:
        'The active draft is written to ironlog.v1.activeWorkout on a 400 ms ' +
        'debounce, flushed on AppState background, and restored by AppBootstrap, so ' +
        'an app kill no longer loses a session. Stored sets and blocks are sanitized ' +
        'on read; an expired rest timer and an unreadable payload are dropped.',
    },
    {
      feature: 'HealthKit sync',
      status: 'planned',
      notes:
        'Not implemented. The settings flag exists as a placeholder only; no ' +
        'HealthKit entitlements or native code are present.',
    },
    {
      feature: 'Apple Watch app',
      status: 'planned',
      notes: 'Not started. Would require a separate watchOS target and a native bridge.',
    },
    {
      feature: 'Cloud sync',
      status: 'planned',
      notes:
        'Not planned for v1. Would need a backend, accounts and conflict resolution; ' +
        'the current design is deliberately offline-only.',
    },
  ],

  knownLimitations: [
    'Offline-only: there is no cloud copy, no automatic backup and no sync. A JSON backup can be written to a file and restored by hand, but deleting the app without one deletes all training data.',
    'HealthKit is not integrated; the Apple Health ring data is never read or written, and AppSettings.healthKitEnabled only records intent.',
    'Backup and restore are manual and replace rather than merge: restoring a file replaces the local database, and two devices cannot be kept in sync.',
    'There is no cloud sync, no account and no multi-device restore; the design is deliberately offline-only.',
    'There is no Apple Watch app; it would need a separate watchOS target and a native bridge.',
    'Body composition is a snapshot, not a history: BMI, lean mass and FFMI are derived from the latest weigh-in plus the current height and body-fat settings, nothing derived is stored, and there is no BMI/FFMI trend over time.',
    'The two body-composition inputs are optional and are cleared rather than clamped when they fall outside 100-250 cm / 3-60 %, so a mistyped height returns the home card to its "Add your height" state.',
    'Only 7 of the 16 muscles have a strength standard: the five anchor lifts cover chest, upper back, deltoids, lower back, gluteal, hamstring and quadriceps, so arms, core, trapezius, adductors, calves and tibialis report "no strength standard" - a coverage limit, not a finding about the user, and never "weak".',
    'The strength standards are community percentile tables from logged lifts, not clinical norms; there is no age correction, and bodyweight ratios systematically under-rank heavier lifters.',
    'Tape measurements include muscle, fat, bone and water, so a larger limb is not automatically a larger muscle and a waist reading is not a body-fat measurement.',
    'Girth measurement error is 0.5-1.0 cm, so changes smaller than a site\'s threshold are noise rather than progress; the app labels them that way instead of showing a percentage.',
    'No per-set side is recorded, so no strength asymmetry can be computed: girth asymmetry (flagged at 1.0 cm) is the only symmetry signal in the app.',
    'No waist-based diagnosis: the waist and hip card reproduces WHO population thresholds as a screening prompt and identifies no condition.',
    'No composite muscle-balance score and no absolute circumference norm anywhere: the four signals are reported separately on purpose, because no published weighting of them exists and no validated general-population circumference norms exist.',
    'BMI and the FFMI bands are estimates and a fitness interpretation, not a medical classification or advice; the app never reads a real body-composition measurement (no scale or DEXA integration).',
    'Weight is stored in kilograms with limited precision; entering in lbs converts and rounds, so repeated unit switches can drift by a few hundredths of a pound.',
    'The active workout is persisted on a 400 ms debounce and restored at startup, but recovery is best-effort: a hard kill inside the debounce window can lose the last edit, and no local notification fires when a rest timer ends while the app is suspended.',
    'The rest timer is JS-side; while the app is suspended iOS pauses JS timers, so the countdown jumps when the app returns (the underlying end timestamp stays correct, but no local notification is scheduled).',
    'No local notifications for rest completion or workout reminders.',
    'Exercise deletion cascades to its sets and personal records with no undo.',
    'Charts are custom react-native-svg components without zoom, pan or value tooltips.',
    'The body map cannot animate per path: react-native-body-highlighter owns its SVG paths, so the only transition available is a whole-figure opacity cross-fade.',
    'Data storage is a single AsyncStorage JSON blob per entity; fine for thousands of sessions, not designed for millions.',
    'English only: all UI copy is hardcoded English strings, with no i18n layer, no translation files and no locale-aware formatting.',
    'iOS only in practice: the project is configured for iOS and Android, but the UI and safe-area work were tuned on iOS.',
    'The web target is a preview only: react-dom, react-native-web and @expo/metro-runtime are declared so the bundle can be opened in a browser, but no browser product is supported, nothing is tested in a browser, and the share sheet, file system and haptics degrade there.',
    'No accessibility audit against VoiceOver has been performed yet, although every interactive element sets an accessibility role and label.',
  ],

  changelog: [
    {
      version: '1.3.0',
      date: '2026-12-02',
      changes: [
        'Muscle balance: a new /muscle-balance screen reports four independent signals per muscle - strength against bodyweight standards, volume over a rolling four weeks, a within-user development trend and optional tape-measure size - with a focus card for what needs attention, a 16-row table, three lift ratios and a separate waist/health card.',
        'Strength tiers: five anchor lifts rated Beginner to Elite against male and female bodyweight-ratio tables from the best estimated 1RM of the last 90 days over the nearest weigh-in. Seven of the sixteen muscles have a standard; the rest report "no strength standard" rather than "weak".',
        'Four new pure domain modules: src/domain/trend.ts, strengthStandards.ts, girth.ts and muscleBalance.ts.',
        'Tape measurements: GirthSite, GirthReading and BodyMeasurementEntry in src/domain/types.ts, a new ironlog.v1.measurements key and measurementRepository, one entry per calendar day, with left/right symmetry flagged at 1.0 cm and every delta compared against the 0.5-1.0 cm technical error. The /measurements route logs them and HowToMeasureSheet documents the protocol.',
        'Two new optional settings, referenceSex (selects the strength-standard table, never derived from bodyGender) and lengthUnit (display only; storage stays in centimetres), plus cm/in helpers in src/lib/units.ts.',
        'Two new cached read models in src/features/balance: useMuscleBalance caches the raw lists on the data version alone and the report on (dataVersion, referenceSex, heightCm, lengthUnit, clock), so a settings change recomputes without re-reading storage; useMeasurements is the tape-measure read model.',
        'Five new presentational components in src/components/balance: StrengthTierBadge, SignalBar, BalanceRow, FocusCard and HowToMeasureSheet.',
        'New Strength, Development and Size cards on the muscle detail screen, and a muscle-balance summary card on Stats that links into /muscle-balance.',
        'Backup format version 2 adds the measurements collection; a version 1 file still restores with no measurements.',
        'Four contradictions in docs/MUSCLE_BALANCE.md resolved and recorded in its new section 11: a watch flag blocks a strong verdict, under-trained requires a non-zero average, waist ratios round to three decimals, and the girth trend uses an eight-week minimum span over the full history.',
        'No new dependencies: the release added no runtime or dev package at all.',
        'Test suite grew from 19 suites / 757 tests to 27 suites / 1007 tests.',
      ],
    },
    {
      version: 'Unreleased',
      date: '2026-12-02',
      changes: [
        'Interrupted-workout recovery: the draft is persisted under ironlog.v1.activeWorkout on a 400 ms debounce, flushed when the app backgrounds and restored by AppBootstrap; stored sets are sanitized and an expired rest timer is dropped.',
        'Backup and restore: Settings -> Data -> Backup & restore shares or copies a versioned JSON document of exercises, sessions, body weight, records and settings, and restores one through the system file picker after a count preview and explicit confirmation.',
        'CSV export of sessions and sets (RFC 4180, UTF-8 BOM) for spreadsheets.',
        'New src/data/repositories/backupRepository.ts for the bulk read/replace that restore needs, keeping AsyncStorage access inside src/data.',
        'Test suite grew from 16 suites / 724 tests to 19 suites / 757 tests.',
      ],
    },
    {
      version: '1.2.0',
      date: '2026-12-02',
      changes: [
        'Log anywhere: the first exercise or set now creates the session implicitly with a real startedAt, and the workout screen no longer gates on an explicit start; an untouched draft is discarded on the way out.',
        'Body-weight input on the home screen, always available, with comma-or-dot decimals, unit conversion and inline "Saved" feedback.',
        'New pure domain module src/domain/bodyComposition.ts (BMI, lean mass, FFMI, height-normalised FFMI and their bands).',
        'New CompositionCard above the muscle map showing BMI, normalised FFMI and lean mass with category labels and a "not medical advice" footnote.',
        'Two optional settings, heightCm (100-250 cm) and bodyFatPercent (3-60 %), editable in a new Settings "Body" section and cleared when out of range.',
        'The body-map figure and colour-mode preferences moved into AppSettings, so all preferences live in one object and reset to defaults clears them.',
        'Fixed: addSet for an exercise absent from the draft was silently dropped; it now creates the exercise block.',
        'Expo SDK 58 patch bumps: expo 58.1.1, expo-file-system 58.0.16, @expo/metro-runtime 58.0.18, expo-router 58.0.34.',
        'Test suite grew from 15 suites / 658 tests to 16 suites / 724 tests.',
      ],
    },
    {
      version: '1.1.0',
      date: '2026-12-02',
      changes: [
        'The anatomical muscle body became the home screen: front/back silhouettes, male and female figures, a 6-level heatmap and a Volume/Recency colour toggle.',
        'New muscle detail route with a 7-day chart, primary-first exercise drill-down and a "Train this muscle" action; a neglected-muscles list and an always-visible accessible muscle list.',
        'Per-exercise primary/secondary muscle targeting, derived at read time so no storage migration was needed.',
        'Per-set muscle feedback in the live workout and a per-session muscle rollup on the session report.',
        'Added react-native-body-highlighter 3.2.0 (MIT) for the anatomy assets, and react-dom / react-native-web / @expo/metro-runtime for a browser preview only.',
        'Test suite grew from 9 suites / 462 tests to 15 suites / 658 tests.',
      ],
    },
    {
      version: '1.0.0',
      date: '2025-01-01',
      changes: [
        'Initial release: exercise library, live workout logging, sessions, body weight tracking.',
        'Progression comparison and personal record detection across four metrics.',
        'History calendar, statistics screen with volume and frequency charts.',
        'Settings with kg/lbs, theme mode and default rest duration.',
        'Developer export as Markdown or plain text, via share sheet or clipboard.',
      ],
    },
  ],

  roadmap: [
    {
      priority: 'high',
      item: 'HealthKit write access for workouts and body weight (finish the placeholder setting).',
    },
    {
      priority: 'medium',
      item: 'Local notifications for rest timer completion and workout reminders.',
    },
    {
      priority: 'medium',
      item: 'Reusable workout templates ("Push A") to start a session from a plan.',
    },
    {
      priority: 'medium',
      item: 'Per-set side tracking (left/right per set), which is what strength asymmetry needs: the app records no side today, so only girth asymmetry is computable.',
    },
    {
      priority: 'medium',
      item: 'RPE-weighted volume for muscle balance (phase 2): discount a set by its proximity to failure once enough sets carry an RPE, instead of counting every completed non-warmup set as a full hard set.',
    },
    {
      priority: 'medium',
      item: 'Localisation scaffolding, so the UI is no longer English-only.',
    },
    {
      priority: 'medium',
      item: 'Body-composition history: store the derived BMI/FFMI values over time so the band becomes a trend chart instead of a snapshot of the latest weigh-in.',
    },
    {
      priority: 'low',
      item: 'ANSUR-II population percentiles for girth, which would answer "how do I compare to a population" - deliberately excluded from v1 because it introduces an absolute size ranking.',
    },
    {
      priority: 'low',
      item: 'Navy body-fat from girth measurements. Deliberately not in v1: a circumference equation stacked on a 0.5-1.0 cm measurement error produces false precision that starts to look like a diagnosis.',
    },
    {
      priority: 'low',
      item: 'Apple Watch companion app for set logging without the phone.',
    },
    {
      priority: 'low',
      item: 'Cloud sync and multi-device restore (requires a backend and accounts).',
    },
    {
      priority: 'low',
      item: 'Plate calculator and warmup-set generator.',
    },
  ],

  buildAndInstall: [
    'Prerequisites: Node.js 20+, npm, and an Expo account. No Mac is required, because EAS Build runs on Expo-managed macOS runners.',
    'Install dependencies: npm install',
    'Typecheck and test locally: npx tsc --noEmit && npx jest --ci',
    'Log in to Expo: npx eas-cli@latest login',
    'Production build for the App Store or TestFlight: npx eas-cli@latest build -p ios --profile production',
    'Internal distribution build (ad hoc, for testers): npx eas-cli@latest build -p ios --profile preview',
    'Development build with the dev client: npx eas-cli@latest build -p ios --profile development',
    'TestFlight / App Store upload: npx eas-cli@latest submit -p ios --profile production',
    'Sideloading a build on Windows: download the .ipa produced by the internal-distribution build and install it with Sideloadly or AltStore (an Apple ID is required; free accounts must re-sign every 7 days).',
    'Local device run (requires a Mac with Xcode): npx expo run:ios --device',
    'There is no unsigned .ipa: iOS always requires signing. "Unsigned" in this document means ad-hoc/development signing through Sideloadly or AltStore rather than App Store distribution.',
  ],

  fileStructure: [
    'app/',
    '├── _layout.tsx            Root layout: SafeAreaProvider, Stack, StatusBar',
    '├── index.tsx              Entry gate (onboarding vs the tab shell)',
    '├── (tabs)/index.tsx       Muscle body home screen: composition band, weight input, map',
    '├── (tabs)/settings.tsx    Units, appearance, body map, Body (height + body fat), training (rest + reference sex + measurement unit)',
    '├── (tabs)/stats.tsx       Statistics, including the muscle-balance summary card',
    '├── muscle/[slug].tsx      Muscle detail: level, 7-day chart, Strength / Development / Size, train action',
    '├── muscle-balance.tsx     Muscle balance: coverage, focus, 16 rows, lift ratios, development, size, waist',
    '├── measurements.tsx       Tape measurements: nine sites, one entry per day, left/right',
    '├── workout.tsx            Live workout, per-set muscle feedback, rest timer, implicit start',
    '├── exercise-picker.tsx    Multi-select picker writing straight into the draft',
    '├── session/[id].tsx       Session report + per-session muscle rollup',
    '├── exercise/[id].tsx      Per-exercise detail and records',
    '└── bodyweight.tsx         Body-weight entry and trend',
    'src/',
    '├── components/',
    '│   ├── balance/           StrengthTierBadge, SignalBar, BalanceRow, FocusCard,',
    '│   │                      HowToMeasureSheet + barrel index',
    '│   ├── body/              BodyMap, CompositionCard, HeatmapLegend, MuscleListFallback,',
    '│   │                      NeglectedList',
    '│   ├── charts/            BarChart, LineChart, barrel index',
    '│   ├── dev/               ComponentGallery (design QA, not shipped in navigation)',
    '│   ├── icons/             44 inline SVG icons + IconBase, types, defaults',
    '│   └── ui/                Screen, Card, Button, SectionHeader, StatTile, Chip,',
    '│                          EmptyState, Stepper, ProgressRing, ListRow,',
    '│                          SegmentedControl, Divider, FadeIn, Sheet + barrel index',
    '├── data/',
    '│   ├── repositories/      exercise, session, bodyWeight, measurement, personalRecord,',
    '│   │   │                  settings, backup (bulk read/replace), draft (in-progress draft)',
    '│   │   └── internal/      cascade.ts (delete cleanup across entities)',
    '│   ├── seed/              exercises.ts (40 built-in movements)',
    '│   └── storage.ts         Typed AsyncStorage JSON layer with a write queue',
    '├── domain/',
    '│   ├── types.ts           Entities, enums, DEFAULT_SETTINGS, the in-progress draft types',
    '│   │                      and the three measurement types (GirthSite, GirthReading,',
    '│   │                      BodyMeasurementEntry)',
    '│   ├── calc.ts            Pure calculations: volume, 1RM, PRs, progression, streaks',
    '│   ├── bodyComposition.ts BMI, lean mass, FFMI, normalised FFMI, BMI/FFMI bands',
    '│   ├── muscles.ts         The 23-slug taxonomy, the 16 scored muscles, group mapping',
    '│   ├── exerciseMuscles.ts Per-exercise primary/secondary targets (DERIVED, not stored)',
    '│   ├── muscleStatus.ts    6-level scoring: volume + recency thresholds, LEVEL_COLORS',
    '│   ├── trend.ts           median, mean, percentChange, round, isNoise, splitWindow, medianHalfChange',
    '│   ├── strengthStandards.ts  The five anchor lifts, their male/female ratio tables and STANDARDS_VERSION',
    '│   ├── girth.ts           GIRTH_SITES, girthTrend, asymmetry, waistBands',
    '│   └── muscleBalance.ts   computeMuscleBalance: 16 rows + coverage + lift ratios + waist',
    '├── features/',
    '│   ├── app/               AppBootstrap (settings + seeding gate + draft restore)',
    '│   ├── backup/            backup.ts (build/parse/restore/CSV), useBackup, BackupSheet',
    '│   ├── balance/           useMuscleBalance (report cache on version + settings + clock),',
    '│   │                      useMeasurements',
    '│   ├── body/              useMuscleStatus (snapshot cache keyed on dataVersion+mode+clock)',
    '│   ├── bodyweight/        useBodyWeight',
    '│   ├── exercises/         useExercises, useExercise, ExerciseFormSheet',
    '│   ├── export/            projectMeta, developerExport, useDeveloperExport',
    '│   ├── history/           useHistory',
    '│   ├── internal/          store.ts, dataVersion.ts (shared plumbing)',
    '│   ├── settings/          useSettings (incl. setHeightCm / setBodyFatPercent validation,',
    '│   │                      setReferenceSex / setLengthUnit)',
    '│   ├── stats/             useStats',
    '│   ├── workout/           activeWorkoutStore (implicit-session lifecycle + draft',
    '│   │                      persistence), useRestTimer, useWorkoutSummary',
    '│   └── index.ts           Public barrel for the feature layer',
    '├── lib/',
    '│   ├── dates.ts           Date maths and formatting, no dependencies',
    '│   ├── id.ts              Offline id generation',
    '│   └── units.ts           kg/lbs and cm/in conversion (storage is always kg / cm)',
    '└── theme/',
    '    ├── tokens.ts          Spacing, radius, type scale, colour roles',
    '    ├── ThemeProvider.tsx  Dark/light/system resolution',
    '    └── index.ts           Barrel',
  ],

  notesForNextAgent: [
    'Read src/domain/types.ts and src/domain/calc.ts first: every number on screen comes from there, and the UI must never recompute derived values locally.',
    'docs/MUSCLE_BALANCE.md is the normative definition of the balance feature, and its section 11 records the four contradictions the implementation resolved and the two facts a successor must not "fix". Read 11 before correcting section 3 or 4. The §7 acceptance fixture is transcribed verbatim in src/domain/__tests__/muscleBalance.test.ts, which is the project\'s reference example of a table-driven domain test.',
    'Every strength threshold lives in exactly one place: src/domain/strengthStandards.ts (LIFT_STANDARDS, five anchor lifts, male and female, five tiers each). Bump STANDARDS_VERSION whenever a threshold changes. Never add a "standard" for a muscle that has no validated one - nine of the sixteen muscles legitimately report no-standard, which means no statement is possible, never "weak".',
    'referenceSex is NOT bodyGender. bodyGender picks the silhouette and the FFMI band set; referenceSex selects the strength-standard table. They are separate fields on purpose, referenceSex is asked once, it may be cleared (which hides every tier), and inferring it from bodyGender would silently re-rate every strength score when the figure changed.',
    'useMuscleBalance has TWO caches and the split is load-bearing: listsCache holds the raw (sessions, exercises, bodyWeights, measurements) tuple keyed on dataVersion ALONE, and reports holds the computed results keyed on (dataVersion, referenceSex, heightCm, lengthUnit, clock). A settings change must recompute without a storage round trip; collapsing the two keys into one would turn a toggle into four reads. Reports are deep-frozen, and emptyMuscleBalanceReport() is a frozen singleton.',
    'Tape measurements live under ironlog.v1.measurements through measurementRepository (never bodyMeasurementRepository). One entry per calendar day and upsertForDate REPLACES that day\'s readings wholesale; every value is sanitised on read AND write (known site, 10-250 cm midline / 10-120 cm paired, 0.1 cm rounding, one reading per site, an invalid reading dropped individually). A paired site\'s lastCm is the MEAN of the two sides, and a girth-basis development.changePct is a CENTIMETRE delta, not a percentage - the UI must label by basis.',
    'A watch flag blocks a strong verdict but never causes lagging, and under-trained requires avg > 0 (zero sets is absence of data, not a finding). Both are resolved contradictions recorded in docs/MUSCLE_BALANCE.md section 11; do not "correct" them back to the older prose.',
    'The waist/hip card is not a muscle signal: waistBands reproduces the WHO bands and the two ratios to three decimals, and it never contributes to a muscle\'s flag or status. There is no 0-100 balance score and no absolute circumference norm anywhere in the app, and adding one is a product change, not a feature.',
    'AppSettings has four OPTIONAL fields, heightCm, bodyFatPercent, referenceSex and lengthUnit. undefined means "the user has not provided this" and is a legal stored value. settingsRepository.withDefaults() rebuilds the settings object field by field with `?? DEFAULT_SETTINGS[key]`, so a field added to AppSettings but forgotten there is silently dropped on read; add the field to AppSettings, DEFAULT_SETTINGS, withDefaults() and the commit() comparison in useSettings together. The settings suite has an upgrade test that catches exactly this.',
    'Sessions are created implicitly. addExercise and addSet go through ensureStarted, so the first logged thing stamps a real startedAt; nothing rewrites that timestamp at save time. hasContent (at least one exercise block) is not the same as workout !== null: opening the workout screen creates an empty draft, and discardIfEmpty() drops it on unmount. Every other action stays a no-op on an idle store — only adding content may start a session.',
    'Draft persistence is a side effect of commit(): every store action mutates through commit(), which updates the snapshot and schedules a 400 ms debounced write to ironlog.v1.activeWorkout through draftRepository. Do not call store.set() from an action; use commit(). initActiveWorkout() is the only caller allowed to set the snapshot from storage, and it deliberately returns early when a draft already exists, because the user may have started one while the restore was in flight.',
    'Backup and restore live in src/features/backup. Restore does not write the four collections from the feature layer: it calls backupRepository.replaceAll(), which also sets meta.seeded = true, then settingsRepository.update(), discards the active draft and bumps the data version. Keep it that way; nothing outside src/data may touch AsyncStorage.',
    'Body composition lives in src/domain/bodyComposition.ts and is pure: BMI = weightKg / heightM^2, lean mass = weightKg * (1 - bodyFatPercent / 100), FFMI = leanMass / heightM^2, normalised FFMI = ffmi + 6.1 * (1.8 - heightM), each rounded to one decimal once at the end. FFMI bands: male <18 / <20 / <22 / <24 / <26, female <15 / <17 / <19 / <21 / <23, else exceptional. They are a fitness interpretation, not a medical classification — never present them as diagnosis.',
    'BMI/FFMI inputs are validated twice on purpose: the domain accepts a wide window ((0, 300] cm, [0, 100) percent) because it also serves imported values, while setHeightCm / setBodyFatPercent accept 100-250 cm and 3-60 % and CLEAR anything else rather than clamping it.',
    'The muscle subsystem is four layers and one direction: src/domain/muscles.ts + exerciseMuscles.ts + muscleStatus.ts (pure) -> src/features/body/useMuscleStatus.ts (cached) -> src/components/body (presentational: BodyMap, CompositionCard, HeatmapLegend, MuscleListFallback, NeglectedList) -> app/(tabs)/index.tsx and app/muscle/[slug].tsx. Do not move a scoring rule out of the domain layer.',
    'Per-exercise muscle targeting is DERIVED, never persisted: resolveMuscleTargets(exercise) looks the movement up by name and falls back to its coarse muscleGroup. Exercise and WorkoutSession are unchanged from v1.0.0, so there is no migration. Do not add a targets field.',
    'BodyMap (src/components/body/BodyMap.tsx) is the ONLY importer of react-native-body-highlighter. Its header comment and the bodyHighlighter.probe suite document the library contract: defaultFill only reaches slugs present in data, a slug absent from a view is silently ignored, there are no sub-groups, the wrapper hardcodes a 200x400 box so all sizing goes through scale, and per-path colour animation is impossible.',
    'The muscle snapshot cache key is "<dataVersion>:<mode>:<clock>". Preserve it: it is what makes toggling Volume/Recency instant while keeping an injected test clock reproducible.',
    'Never write to AsyncStorage directly outside src/data. Add a repository method instead, and go through storage.ts so the write queue keeps writes ordered.',
    'Reactivity is hand-rolled: module-level stores (src/features/internal/store.ts) read with useSyncExternalStore, plus a data-version counter (src/features/internal/dataVersion.ts) that read-only hooks depend on. Call bumpDataVersion() after every successful write.',
    'Snapshot identity matters. Never build a new object inside a getSnapshot function; return the stored reference and replace it only when a value changed, or React will loop.',
    'Weights are stored in kilograms. Convert for display only, with src/lib/units.ts. Every preference — unit, theme, rest duration, figure, colour mode, height, body fat — is a field of AppSettings under one key.',
    'All dates are ISO strings; use src/lib/dates.ts, never a date library (none is installed).',
    'Forbidden dependencies in this project: react-native-reanimated, react-native-gesture-handler, zustand, redux, jotai, react-query/tanstack-query, any date library, any chart library, NativeWind. Do not add them. The one allowed third-party drawing library is react-native-body-highlighter, already wrapped once.',
    'Animation is limited to the core Animated API and the FadeIn component. The body map cross-fades the whole figure because per-path interpolation is not possible.',
    'react-dom, react-native-web and @expo/metro-runtime exist for a browser PREVIEW only (and react-dom also serves as the test renderer in the body suites). The product and test target is iOS: nothing is verified in a browser, and no browser product is supported.',
    'Do not create or edit ios/ or android/ by hand: the project uses Continuous Native Generation. Configure native behaviour in app.config.ts.',
    'Do not edit app/_layout.tsx or app/index.tsx when adding a screen; add a new route file and let routing own it.',
    'Run npx tsc --noEmit, npx eslint src and npx jest --ci before declaring any change done.',
  ],
};
