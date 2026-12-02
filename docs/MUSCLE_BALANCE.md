# Muscle Balance

What the feature measures, what evidence sits behind each number, exactly how
every value is computed, and what it deliberately refuses to say. Four questions
are answered separately — strength, volume, development, and (optionally) size —
because they have different evidence, different confidence and different
consequences when they are wrong.

This is the evidence record and the normative definition for the feature. It is
documentation only. Constants that already exist in the repository are named so
they can be checked (`SCORE_CONFIG.saturatingSets`, `estimateOneRepMax`,
`resolveMuscleTargets`); everything else is the definition the implementation
follows, and a divergence between this document and the code is a bug in one of
the two.

---

## 1. What this feature answers — and what it deliberately does not

Four separate questions, each with its own input data, its own thresholds and its
own confidence:

1. **How strong is a muscle relative to realistic strength standards?** Asked only
   where an anchor lift exists. Seven of the sixteen muscles have one; the other
   nine return "no statement possible", not a low score.
2. **Is a muscle getting too little or too much training volume?** Answered for
   all sixteen muscles from logged sets over a rolling four-week window.
3. **Is a muscle developing faster or slower than the others?** A within-user
   ranking of estimated-strength trend. It is a trend, not a size measurement.
4. **(Optional) How is size behaving?** Girth trend, left/right difference, and a
   separate waist/hip card that is a health screen rather than a muscle ranking.

Four things are **excluded on purpose**, and the exclusion is a design decision
rather than a gap waiting to be filled:

- **No invented 0–100 "overall muscle balance score".** Any single number would
  have to weight strength against volume against symmetry, and no published
  weighting exists. An arbitrary weighting presented to one decimal place is a
  worse answer than four honest ones.
- **No absolute size norms.** No "your biceps should be 38 cm". There are no
  validated circumference norms for a general population, so a target in
  centimetres would be fiction with a progress bar attached.
- **No diagnosis.** Nothing here identifies a pathology, a hormonal state, an
  injury or a training error. Flags describe the log, not the person.
- **No prediction.** The feature reports what the log shows. It does not tell the
  user what to train next week.

**Position.** Every output of this feature is an **estimation and a reference
point** — not medical advice. The strength standards are community percentile
tables, not clinical norms (§2.1, §8). The volume bands are a meta-regression's
central finding, not a prescription. The waist card reproduces WHO population
thresholds and is a screening prompt ("mention this to a clinician"), not an
assessment. Where the data cannot support a statement, the interface says so with
an explicit "—" and a reason (`insufficient-data`, `no-standard`) instead of
degrading to a confident-looking guess.

---

## 2. Evidence basis

Each body of evidence below carries one of three tags, so a reader can see which
part of a number is evidence and which part is a deliberate choice. Where a rule
in §3 rests on one of these inputs, it says which one:

| Tag | Means |
| --- | --- |
| **Evidence** | A meta-analysis, a standard (ISAK, WHO) or a widely replicated finding. The direction of the effect is not in dispute. |
| **Heuristic** | Coaching consensus or community data. Useful, widely used, and not validated. Report it with the label attached. |
| **Not established** | No reliable data exists. Do not invent a number; say "no standard". |

### 2.1 Strength standards

**Heuristic** — community percentile tables compiled from logged lifts, not a
peer-reviewed normative dataset. The table is the ratio of a single-rep maximum
to bodyweight, in five tiers.

| Lift | Sex | Beginner | Novice | Intermediate | Advanced | Elite |
|---|---|---|---|---|---|---|
| Bench Press | M | 0.50× | 0.75× | 1.00× | 1.50× | 2.00× |
| Back Squat | M | 0.75× | 1.25× | 1.50× | 2.25× | 2.75× |
| Deadlift | M | 1.00× | 1.50× | 2.00× | 2.50× | 3.00× |
| Overhead Press | M | 0.35× | 0.55× | 0.80× | 1.10× | 1.40× |
| Barbell Row | M | 0.50× | 0.75× | 1.00× | 1.50× | 1.75× |
| Bench Press | F | 0.30× | 0.50× | 0.75× | 1.00× | 1.50× |
| Back Squat | F | 0.50× | 0.75× | 1.25× | 1.50× | 2.00× |
| Deadlift | F | 0.75× | 1.00× | 1.50× | 1.75× | 2.50× |
| Overhead Press | F | 0.20× | 0.35× | 0.50× | 0.75× | 1.00× |
| Barbell Row | F | 0.30× | 0.45× | 0.65× | 0.90× | 1.20× |

Three caveats are part of the table, not footnotes to it:

- **(a) "Intermediate" is the median of people who log their lifts**, not the
  average human. Anyone using a strength-tracking app is already a selected
  population, so the middle tier describes the middle of that population and
  overstates the middle of the general one.
- **(b) There is no age correction**, and heavier lifters are systematically
  under-ranked by bodyweight ratios: strength scales with body mass more slowly
  than bodyweight does, so a 110 kg lifter needs a larger absolute total to reach
  the same ratio as a 70 kg lifter. The table also says nothing about body
  composition, limb length or training age beyond the tier name.
- **(c) The published sources disagree slightly** — bench press "intermediate" is
  1.0× on one table and 1.25× on another. The disagreement cannot be resolved from
  the sources, so the table lives in **one file** with a source comment and a
  `STANDARDS_VERSION` constant. Two screens must never read two copies, and a
  change to a threshold must bump the version so an old rating can be recognised
  as old rather than silently re-derived.

### 2.2 Training volume

**Evidence** for the dose–response direction; **Heuristic** for the exact band
edges.

Schoenfeld et al. 2017 (meta-regression, 15 studies, 34 groups) found that more
weekly sets per muscle produce more hypertrophy, with the largest step at
**≥ 10 hard sets per week**. Above roughly **20 sets** the added benefit flattens
while the recovery cost keeps rising. That shape — a rising benefit, a plateau, a
growing cost — is what the bands below encode.

| Average sets/week per muscle | Rating | Meaning |
|---|---|---|
| 0 | no data | — |
| >0–3.9 | minimal | below the minimum effective dose (heuristic) |
| 4–9.9 | low | growth-capable but suboptimal for most |
| 10–20 | productive | the evidence band |
| >20 | high | diminishing returns, watch recovery |

A **hard set** means a set taken near muscular failure, **RPE ≈ 8–10**. That is
the unit the meta-regression is expressed in, and it is the reason the thresholds
mean anything: ten sets stopped five reps short are not ten hard sets.

**v1 counts every completed non-warmup set**, whatever its RPE, because RPE is
optional in the logger and a set without an RPE would otherwise have to be
discarded or guessed. **RPE weighting is phase 2**: once enough sets carry an RPE,
a set can be discounted by proximity to failure instead of counted as a full hard
set. Until then the volume rating is an upper bound on hard-set volume, and the
bands are read with that in mind.

The top of the productive band matches the existing body-map constant:
`SCORE_CONFIG.saturatingSets = 20` in `src/domain/muscleStatus.ts`. The heatmap
saturates where the volume evidence plateaus. The two features therefore cannot
disagree about what "a lot of weekly work" means, and changing one without the
other is a visible inconsistency rather than a hidden one.

### 2.3 Realistic growth rates

**Heuristic** for whole-body rates; **Not established** for anything
muscle-specific.

The Aragon model, given here for context only — it is a whole-body rate, never a
per-muscle rate:

| Experience | Muscle mass per month |
|---|---|
| Beginner (0–2 y) | 1–1.5 % bodyweight |
| Intermediate (2–4 y) | 0.5–1 % |
| Advanced (4+ y) | 0.25–0.5 % |

**There are no reliable muscle-specific growth rates.** "Biceps +0.4 cm/month" is
fiction: it cannot be measured at the precision it is quoted at (see §2.4), it
depends on training history, genetics, measurement site and body-fat change, and
no study has produced a per-muscle monthly rate worth shipping. The table above
therefore appears only in the methodology sheet, as a **realism check** on a
user's expectations — "a beginner gaining 1 kg of muscle a month is plausible; an
advanced lifter gaining 1 kg a month is not". It never multiplies a per-muscle
number, and it never produces a per-muscle target.

### 2.4 Measuring girth

**Evidence** — the ISAK restricted profile is the standard for landmark-based
anthropometry, and its technical measurement error is **0.5–1.0 cm**. That number
governs the whole size card: any change smaller than it is noise.

| Site | Landmark | Paired |
|---|---|---|
| Neck | below the larynx, perpendicular | no |
| Shoulders | biacromial/bideltoid, widest point | no |
| Chest | mesosternal, relaxed exhalation | no |
| Waist | narrowest point between ribs and iliac crest | no |
| Hips | widest gluteal point | no |
| Upper arm | mid acromiale–radiale (relaxed) / maximum (flexed) | **yes** |
| Forearm | maximum, elbow extended | **yes** |
| Thigh | mid trochanterion–tibiale | **yes** |
| Calf | maximum | **yes** |

The protocol the UI asks the user to follow, because a number taken carelessly is
worse than no number:

1. Same time of day each time (morning, before eating, is the usual choice).
2. No training immediately before the measurement.
3. Tape perpendicular to the limb or torso, flat against the skin, not pulled.
4. Take two or three readings and average them.
5. Same side every time for paired sites.
6. Mark the site so the next measurement lands in the same place.
7. No clothing under the tape.

**Repeat: technical error is 0.5–1.0 cm.** A 0.3 cm change over a month is not
growth, and the app labels it as noise rather than progress. This is why the trend
card reports Δ with one decimal and compares it against the noise threshold rather
than showing a percentage.

### 2.5 Waist and health (separate card, not a muscle ranking)

**Evidence** for the WHO thresholds; **Heuristic** for the waist-to-height
screening flag.

| Measure | Reference |
|---|---|
| Waist-to-hip ratio | WHO: ≥0.90 (M) / ≥0.85 (F) = substantially increased risk |
| Waist circumference | >94 cm (M) / >80 cm (F) = increased; >102 / >88 = substantially increased |
| Waist-to-height | ≥0.5 = screening flag (heuristic) |

Waist circumference is **fat plus visceral mass plus skeletal frame plus the air
in the gut** — it is not "a weak core", not a muscle measurement, and it does not
belong in a per-muscle ranking. These three ratios therefore live in **their own
card**, with no muscle attached, and they never contribute to a muscle's flag or
status. The card's job is to say "this number is in a range a clinician would want
to discuss" and to stop there.

### 2.6 Asymmetry

**Girth — Heuristic, anchored to measurement error:**

- |left − right| **≥ 1.0 cm** = notable (`side-imbalance`, an action flag).
- **0.5–0.9 cm** = information only, presented without a flag.
- **< 0.5 cm** = within measurement error; not reported as a difference.

**Strength — Not established.** A 10–15 % limb symmetry index is often quoted in
return-to-sport literature, but the evidence is inconsistent and the threshold is
partly arbitrary; different studies use different tests, different reference limbs
and different populations, and a strength difference in a healthy lifter has no
established meaning.

The app **does not record a side per set**, so a per-side strength comparison
cannot even be computed. **v1 has girth asymmetry only**, and the strength
asymmetry threshold is documented here so it is not invented later by accident.

### 2.7 What the evidence does not support

- **No validated muscle-circumference norms.** Nothing to rank a 38 cm arm
  against, which is why the size card reports trend and symmetry and no absolute
  standing.
- **No universal "muscle balance score".** Any weighting of strength, volume,
  trend and symmetry would be arbitrary, and a single number would hide which of
  the four inputs produced it.
- **No precise muscle-specific growth rates.** Whole-body rates exist (§2.3);
  per-muscle monthly rates do not.
- **No diagnosis.** None of these signals, alone or together, identifies a
  medical condition.

---

## 3. The four signals (exact definitions)

### 3.1 Strength (absolute, standards-based)

Anchor lifts in v1, matched by exercise **name**:

`Barbell Bench Press`, `Barbell Back Squat`, `Deadlift`, `Overhead Press`,
`Barbell Row`.

Each anchor lift maps to the corresponding row of the §2.1 table (same lift, same
reference sex). The pipeline, in order:

1. **Collect working sets:** `isDone && !isWarmup && weightKg > 0 && 1 ≤ reps ≤ 12`.
   Warmups, incomplete sets, bodyweight-only sets and high-rep sets are excluded,
   the last because the Epley estimate degrades past twelve reps.
2. **`e1RM = weightKg × (1 + reps/30)`** — Epley, the existing
   `estimateOneRepMax` in `src/domain/calc.ts`. No second implementation.
3. **`ratio = e1RM / bodyweightAt(date)`** — the bodyweight is the nearest
   weigh-in **on or before** the set date, at most **180 days** old. If no weigh-in
   qualifies, fall back to `session.bodyWeightKg` for that session. If neither
   exists, the set produces **no strength rating** — a ratio without a bodyweight
   is not an estimate, it is a number with a missing denominator.
4. **`tier = clamp(count(thresholds ≤ ratio), 1, 5)`**, where `thresholds` is the
   five-value row for that lift and sex. `0 = no data`.
5. **`percentOfIntermediate = ratio / thresholds[2] × 100`**, capped at **250 %**.
   The cap exists so that a mis-entered weight cannot produce a five-digit
   percentage; the value is used for **display and ranking only**, never as an
   input to a threshold.
6. **Current value:** the best e1RM of the **last 90 days**; otherwise the best
   historical value, shown with an **"older PR"** badge. A three-year-old PR is
   never presented as a current strength level.
7. **Distribution to muscles:** **primary targets only** — `weight === 1` from
   `resolveMuscleTargets` (`src/domain/exerciseMuscles.ts`). The deadlift credits
   lower back, gluteal and hamstring; the bench press credits **chest only**, not
   triceps and not the delts. Secondary involvement is real training stimulus but
   it is not a strength measurement, and crediting it would inflate a muscle's
   tier using a lift it barely drives.
8. **Per muscle:** the **highest `percentOfIntermediate`** among its anchor lifts,
   and the lift that produced it is named in the UI ("strongest on: Deadlift").
   Weakest-lift scoring was rejected: a muscle's capability is best evidenced by
   the best evidence available, and the lowest ratio usually just means the user
   does not train that movement.
9. **Confidence:** **high** (≤ 5 reps, set within 30 days), **medium** (≤ 8 reps or
   within 90 days), **low** (9–12 reps, older than 90 days, or an older PR). The
   estimate is an extrapolation from a submaximal set, and the extrapolation error
   grows with rep count and with time since the set.

**Coverage:** chest, upper back, delts, lower back, gluteal, hamstring,
quadriceps — **7 of the 16 scored muscles**. Arms, core, calves, tibialis,
adductors and trapezius have **no anchor lift**, and their strength cell reads
**"no strength standard"** with the `no-standard` flag. It does **not** read
"weak": the app has no way to know, and a blank with a reason is the honest
output.

### 3.2 Volume

The same weighting the existing body map uses (`computeMuscleStatus`): **primary
targets 1.0, secondary targets 0.5**, a duplicated slug taking the maximum so no
single set can be worth more than 1.0. Warmup sets and incomplete sets are
excluded. All 16 muscles are rated, and **future-dated sessions are ignored** so a
clock skew or a typo cannot create volume.

- **Average sets/week per muscle** = the sum of weighted sets over the **last 28
  days** divided by **4**.
- The **current 7-day** weighted-set value is shown alongside it, because a user
  who changed programme two weeks ago is better described by the short window.
- Ratings come from the §2.2 bands, edges exactly as tabulated (`0` = no data,
  `>0–3.9` minimal, `4–9.9` low, `10–20` productive, `>20` high). **The `0` row is
  load-bearing for flags: see §11.2** — `under-trained` requires a non-zero average,
  so a muscle with no volume at all reports `no-data`, not an action flag.

### 3.3 Development

**Strength trend, per exercise.** For each session, take that session's best
e1RM (reps 1–12, done, non-warmup). The window is the **last 12 weeks**, split
into the **first 6** and the **last 6** weeks. Both halves must contain at least
one session and the two halves' representative points must be **≥ 28 days apart**;
otherwise the exercise yields no trend.

```
changePct = (median(last 6 weeks) − median(first 6 weeks)) / median(first 6 weeks) × 100
```

Medians rather than means, so one anomalous session cannot define a half.

**Per muscle,** the value is the **MEDIAN of `changePct` across the exercises where
that muscle is primary**. The median is the load-bearing choice: a muscle trained
by a high-set exercise and a low-set accessory would otherwise be dominated by
whichever produced the larger percentage, and a muscle would "develop fast" purely
because one of its exercises moved.

**Status bands:**

| `changePct` | Status |
| --- | --- |
| ≤ −5 % | declining |
| −5 % … +5 % | stable |
| +5 % … +15 % | steady |
| > +15 % | fast |

**Ranking is within the user only.** "Fast development" means fast relative to
this user's other muscles in the same window, never relative to other people. The
whole point of the signal is that "my calves lag my chest" is answerable from one
log and "my chest is slow" is not.

**A strength trend is not hypertrophy.** Technique, neural adaptation, a change of
equipment (a different bar, a machine with a different pulley ratio), rest
intervals, bodyweight change, fatigue and set length all move an e1RM without any
change in muscle size. The development signal is therefore labelled as a strength
trend wherever it appears, and it is never described as growth.

**Girth trend, per site.** First versus last reading over a window of **≥ 8
weeks**; the output is **Δ cm**. The change is compared against a **noise
threshold of 0.5 cm** for arms, forearm, calf and neck, and **1.0 cm** for thigh,
chest, hips and waist. Below the threshold the card shows the delta and says it is
within measurement error (§2.4).

### 3.4 Girth (optional)

The size card is optional and independent of the three signals above. It shows:

- the **latest value** per site;
- **Δ over 12 weeks** with the noise threshold applied — **but see §11.4**: the
  implementation uses a minimum span of **8 weeks** (following §3.3's own girth rule)
  and reports the delta over the full history, not over a fixed 12-week window;
- the **left/right delta** for paired sites, per §2.6;
- the **ratio to height** (display only, no band).

Waist, hip and height ratios are on **their own card** per §2.5 and never appear in
a muscle ranking. There is **no absolute size ranking** anywhere in the feature: no
percentile, no "above average", no target centimetre value.

One interaction is allowed, and it is labelled as information rather than
judgement: an **info chip** reading **"strong but not growing"** or **"growing but
not stronger"**, shown **only when both signals exist** for that muscle (a strength
tier from an anchor lift and a girth trend from a paired site). It states which
pair of measurements produced it and carries no flag, no colour, and no
recommendation. It is not a verdict — measurement error alone can produce it.

---

## 4. Flags and status

| Flag | Rule | Severity | Meaning |
|---|---|---|---|
| `under-trained` | avg < 4 sets/week | **action** | too little stimulus |
| `weak-and-low-volume` | tier ≤ 2 and avg < 10 | **action** | weak and undertrained |
| `strength-lag` | tier ≤ 2 and avg ≥ 10 | watch | trained but strength lags (technique/programme/leverage) |
| `low-volume` | avg 4–7.9 | watch | room to grow |
| `high-volume` | avg > 20 | watch | check returns and recovery |
| `side-imbalance` | girth Δ ≥ 1.0 cm | **action** | side difference |
| `regressing` | strength trend ≤ −5 % | **action** | going backwards |
| `strong` | tier ≥ 4 | info | above average |
| `fast-development` | trend > +15 % | info | fast development |
| `no-standard` | no anchor lift | info | no statement possible |
| `insufficient-data` | too little history | info | honest "—" |

Severity drives presentation and nothing else: **action** flags are surfaced first
and are what a user is expected to act on; watch flags are shown with their
reason; info flags are statements of fact. No flag is a diagnosis, and no flag
changes the training log.

**Status per muscle**, first match wins:

1. `lagging` if the muscle carries any **action** flag;
2. else `strong` if tier ≥ 4, or (tier ≥ 3 **and** trend ≥ +5 % **and** volume ≤ 20);
3. else `on-track`;
4. else `no-data`.

**Step 2 is conditional on there being no `watch` flag** — see **§11.1**, which
records why: §7 requires a tier-4 hamstring carrying `low-volume` to read
`on-track`, so a `watch` flag blocks the `strong` headline (and never causes
`lagging`). §7 is the acceptance contract wherever this list and the fixture
disagree.

**Lift-ratio card.** Shown **only when both lifts in a pair were logged in the last
90 days**, and labelled as a **coaching heuristic** — the reference bands are
conventions, not measurements:

| Ratio | Reference band | If below |
|---|---|---|
| OHP / Bench | 0.60–0.70 | delts/triceps may be relatively behind |
| Row / Bench | 0.70–0.80 | upper back may be relatively behind |
| Deadlift / Squat | 1.10–1.25 | posterior chain may be relatively behind |

Above the band the card says the opposite in the same register ("relatively strong
upper back"), as information. "May be" is deliberate: a ratio outside the band is a
reason to look at the programme, not a finding.

---

## 5. Data model

Two supporting types and one new entity. All lengths are centimetres in storage.

```ts
type GirthSite =
  | 'neck' | 'shoulders' | 'chest' | 'waist' | 'hips'   // midline
  | 'upperArm' | 'forearm' | 'thigh' | 'calf';          // paired, left + right

interface GirthReading {
  /** Which site this reading belongs to. Determines the legal numeric fields. */
  site: GirthSite;
  /** Midline sites: the value. Paired sites: undefined. */
  cm?: number;
  /** Paired sites: left and right. Midline sites: undefined. */
  leftCm?: number;
  rightCm?: number;
}

interface BodyMeasurementEntry {
  id: string;
  date: string;               // 'yyyy-mm-dd', exactly one entry per calendar day
  readings: Partial<Record<GirthSite, GirthReading>>;
  note?: string;
  createdAt: string;
}
```

`BodyMeasurementEntry` follows `BodyWeightEntry` in shape and behaviour: **one entry
per calendar day**, a second write for the same date replaces that day's entry.
`upsertForDate` is therefore an upsert, not an append.

**Storage key:** `ironlog.v1.measurements` — one more key in `STORAGE_KEYS` in
`src/data/storage.ts`, alongside `.exercises`, `.sessions`, `.bodyWeights`, `.prs`,
`.settings`, `.meta` and `.activeWorkout`.

**Repository surface** (`measurementRepository` in
`src/data/repositories/measurementRepository.ts` — one repository per entity, no
React, no computation). This document used to call it `bodyMeasurementRepository`;
the code exports `measurementRepository`, and the code is right:

| Method | Behaviour |
| --- | --- |
| `list()` | Every entry, newest first. |
| `latest()` | The most recent entry, or `null`. |
| `upsertForDate(date, readings, note?)` | Creates or replaces that date's entry; sanitisers below apply. |
| `remove(id)` | Deletes one entry. |
| `seriesForSite(site, days?)` | `{ x, y, label }` chart points for one site; for paired sites the series is per side. |

**Sanitisation rules**, applied on read and on write, per value and never per
entry:

- the **date parses** (a `yyyy-mm-dd` string that round-trips);
- the **site is known** (the `GirthSite` union above);
- every value is **finite**;
- **midline sites accept 10–250 cm**, **paired sites accept 10–120 cm**;
- values are **rounded to 0.1 cm** once, at the point of storage;
- an **invalid reading is dropped individually** — it never discards the rest of
  the entry, because losing a valid thigh measurement because a neck value was
  typed as 300 is a data-loss bug wearing a validation costume;
- **one value per site, last wins** within an entry;
- **midline sites use `cm`**, **paired sites use `leftCm` and `rightCm`** — the
  three are never mixed on one reading, so a site's shape is determined by the
  site, not by which field the writer happened to fill in.

**Settings.** Two fields on `AppSettings`, both new, both optional-safe under the
existing merge-over-`DEFAULT_SETTINGS` rule:

| Setting | Values | Notes |
| --- | --- | --- |
| `referenceSex` | `'male' \| 'female'` | Selects the §2.1 table. **Not derived from `bodyGender`.** |
| `lengthUnit` | `'cm' \| 'in'` | Display only. **Storage is always cm.** |

**`referenceSex` is NOT derived from `bodyGender`.** They mean different things:
`bodyGender` drives the body-map figure and the FFMI bands, while `referenceSex`
selects a strength-standard table, and a user may legitimately want the male
figure and the female table, or neither. Silently reusing `bodyGender` would also
retroactively change every strength rating the moment a user changed figure, with
no visible cause. **The app asks once, on first opening the balance screen**, and
stores the answer.

`lengthUnit` mirrors the existing `weightUnit` pattern: centimetres are the only
stored representation, and inches are a display conversion. The cm/in toggle may
exist in settings before inch display is finished; a half-converted screen is a
worse outcome than a stored centimetre shown as centimetres.

---

## 6. Versioning and backup

`BACKUP_VERSION = 2`.

| Case | Behaviour |
| --- | --- |
| **v1 payload** (the shipped format) | Parses. `measurements` resolves to `[]`. An old backup restores cleanly and loses nothing it ever contained. |
| **v2 payload** | Adds `measurements: BodyMeasurementEntry[]`, sanitised row by row with a skipped-count, like every other collection. |
| **version > 2** | **Rejected**, with the existing "this file was written by a newer version" error. The app never guesses at a forward format. |

Restore replaces every collection, so a file without measurements **removes the
local measurements**. That is correct — restore means "make this device match the
file" — but it is destructive in a way a user does not expect, so **restore shows
an explicit warning when the file removes local measurements**, naming the count.
The two-step `pendingRestore` → `confirmRestore()` flow already exists; the
measurement warning is added to that preview rather than a new confirmation step.

---

## 7. Acceptance fixture

One fixed input, one fixed expected output. Male, `80 kg`, `180 cm`,
`referenceSex = male`, clock frozen. Every anchor lift is logged once.

| Lift | Set | e1RM | Ratio | Tier | % of Intermediate |
|---|---|---|---|---|---|
| Bench | 110 × 3 | 121.0 | 1.513 | 4 (Advanced) | 151 % |
| Squat | 180 × 5 | 210.0 | 2.625 | 4 | 175 % |
| Deadlift | 220 × 2 | 234.7 | 2.933 | 4 | 147 % |
| OHP | 70 × 3 | 77.0 | 0.963 | 3 (Intermediate) | 120 % |
| Row | 95 × 6 | 114.0 | 1.425 | 3 | 143 % |

**Expected flags and status:**

- **Calves** at 3.0 sets/week → `under-trained` (**action**) → status `lagging`.
- **Hamstrings** at 6.0 sets/week with deadlift tier 4 → `low-volume` (watch) →
  status `on-track`. A watch flag alone does not make a muscle lagging.
- **Arms** girth L 38.0 / R 36.5 → `side-imbalance` 1.5 cm (**action**) → status
  `lagging` for **biceps and triceps**. Note that arms have no anchor lift, so the
  only flag available to them is the girth one; `no-standard` sits alongside the
  action flag as information.
- **Bench trend** 110 → 121 over 12 weeks = **+10 %** → `steady`.
- **Squat trend** 190 → 210 = **+10.5 %** → `steady`.
- **OHP / Bench** = 0.636 → inside the 0.60–0.70 band, **no flag**.
- **Row / Bench** = 0.942 → above the band → "relatively strong upper back"
  (**info**, no flag).
- **Deadlift / Squat** = 1.117 → inside the 1.10–1.25 band, **no flag**.
- **Waist** 84, **hips** 100, **height** 180 → **WHR 0.84** (male: low, below the
  0.90 threshold), **WHtR 0.467** (low, below 0.5).

The fixture is the regression net for the whole pipeline: if the Epley constant,
the tier clamp, the weigh-in lookup, the primary-only distribution, the median
trend or a band edge moves, at least one line above changes.

---

## 8. Limits and risks

| Limit | Consequence |
| --- | --- |
| Standards are **community percentiles**, not clinical norms | A tier is a position within a self-selected population of lifters. It is not a health statement. |
| Bodyweight ratio **disadvantages heavy lifters**, and there is **no age correction** | Heavier and older users are systematically under-ranked. The caveat belongs on screen, not only here. |
| Only **7 of 16 muscles** have a standard | Arms, core, calves, tibialis, adductors and trapezius cannot be rated for strength. That is a coverage limit, not a finding about the user. |
| **Girth = muscle + fat + bone + water** | A larger arm is not automatically a larger biceps, and a waist reading is not a body-fat measurement. |
| **Measurement error 0.5–1 cm** | Changes below the threshold are noise. A user chasing 0.3 cm/month is chasing the tape. |
| **e1RM is unreliable above 12 reps** | Sets beyond 12 reps are excluded, which means very light, very high-rep work produces no strength signal at all. |
| **No per-set side** | No strength asymmetry in v1; only girth asymmetry is computable. |
| **Restore can delete measurements** | A v1 file, or any file without measurements, removes local ones. Mitigated by the explicit warning in §6, not eliminated. |
| **`referenceSex` vs `bodyGender`** | Two settings that look similar and mean different things. Confusing them silently re-rates a user's strength; the explicit prompt exists to prevent exactly that. |
| **Performance: one storage read per `dataVersion`** | The read model follows `useMuscleStatus`'s pattern, so the measurements key must be read through the same cached, version-keyed path. A second independent read per screen would double the storage round trips on a screen that already reads sessions and exercises. |

**Explicit non-goals for v1**, so no future reader mistakes them for oversights:

- **Cloud sync** — no backend, no accounts (see `ARCHITECTURE.md` §5).
- **ANSUR-II population percentiles** — a real normative dataset, but a different
  product: it answers "how do I compare to a population", which §1 excludes.
- **Navy body-fat from girth** — a circumference-based body-fat equation stacked on
  a measurement with 0.5–1 cm error produces a number with false precision, and it
  would start to look like a diagnosis.
- **Strength asymmetry** — requires a side per set, which requires a schema change
  and a logging flow the user will not reliably follow.
- **Automatic periodisation** — the feature reports; it does not prescribe
  training.

---

## 9. Sources

Research date: **2026-12-02**. Sources are listed as consulted; where they
disagree, §2 says so rather than picking a winner.

**Strength standards and percentiles**

- [Strength standards — Forma Build](https://formabuild.net/calculators/strength-standards)
- [Strength standards — Denstar Fitness](https://denstarfitness.com/strength-standards)
- [Strength calculator — GymStreak](https://www.gymstreak.com/tools/strength-calculator)

**Lift ratios**

- [Strength level calculator — Diet Planner](https://dietplanner.io/strength-level-calculator)
- [Strength standards — TrainNode](https://trainnode.com/strength-standards)

**Training volume**

- Schoenfeld, B. J., Ogborn, D., Krieger, J. W. (2017). Dose–response relationship
  between weekly resistance training volume and increases in muscle mass: a
  systematic review and meta-analysis. *Journal of Sports Sciences*.
- [Schoenfeld 2017 volume dose–response — Nutrient Metrics](https://nutrient-metrics.com/en/evidence/schoenfeld-2017-volume-dose-response)
- [Sets per muscle group — Cora Health](https://www.corahealth.app/blog/sets-per-muscle-group)

**Growth rates**

- [Alan Aragon formula — Genetic FFMI](https://geneticffmi.com/resources/formulas/alan-aragon-formula)
- [Muscle gain calculator — Legion Athletics](https://legionathletics.com/muscle-gain-calculator)

**Girth measurement and ISAK**

- [Mid-thigh girth test — Topend Sports](https://topendsports.com/testing/tests/girth-thigh-mid.htm)
- [ISAK restricted profile — Paul Stokes](https://paulstokes.com.au/isak-restricted-profile)

**Waist, hip and health**

- WHO Expert Consultation on waist circumference and waist–hip ratio (2008,
  published 2011).
- [Waist-to-hip ratio — ECG Waves](https://ecgwaves.com/tools/waist-to-hip-ratio)

**Asymmetry**

- [Inter-limb asymmetry — ASPETAR Sports Medicine Journal](https://www.aspetar.com/journal/viewarticle.aspx?id=491)
- [Inter-limb asymmetry and strength imbalance — Zelos Strength](https://www.zelosstrength.com/post/inter-limb-asymmetry-strength-imbalance)

---

## 10. Open decisions and chosen defaults

Each of these was genuinely open — a reasonable product could go either way — so
the chosen default and the reason are recorded together.

1. **Reference sex.** **Default: an explicit prompt on first open**, rather than
   silently reusing `bodyGender`. The two settings mean different things, and a
   silent reuse would re-rate every strength score the moment a user changed their
   body-map figure.
2. **Units.** **Default: cm only.** The cm/in toggle exists in settings, but inch
   display is a v1.0 nicety: storage is centimetres, the standards and the ISAK
   landmarks are defined in centimetres, and a part-converted screen is worse than
   a consistent one.
3. **Strength coverage.** **Default: 5 anchor lifts, strictly evidence-based.** The
   alternative — inventing standards for arms, core or calves so every muscle has a
   number — was rejected: those numbers would be fabricated, and a fabricated
   standard is indistinguishable from a real one once it is on screen.
4. **Girth.** **Default: trend, symmetry and ratios only**, no ANSUR-II
   percentiles. Percentiles would introduce an absolute size ranking, which §1
   excludes, and would make the card look normative while resting on a dataset
   collected for a different purpose.

---

## 11. Implementation notes and resolved ambiguities

This document was written before the code, and in four places it said two different
things. The implementation had to pick one, so each is recorded here as the
**normative** reading. Where a section above would otherwise mislead, it now carries
a cross-reference back to this list; the tables themselves are unchanged, because
they are the evidence record and this section is the resolution.

**Read this section before "correcting" §3 or §4 to match the code.** In every case
below the code is doing what this section says, the §7 fixture pins it, and a change
here is a change to the product.

### 11.1 §4 vs §7 — `strong` versus `on-track`

- **What the document said.** §4 defines the status ladder as: `lagging` on any
  action flag, else `strong` if tier ≥ 4 (or tier ≥ 3 with trend ≥ +5 % and volume
  ≤ 20), else `on-track`. §7's fixture says a hamstring at 6.0 sets/week with
  deadlift tier 4 is **`on-track`** — it carries `low-volume`, a `watch` flag.
- **Resolution: a `watch` flag BLOCKS a `strong` verdict.** It never causes
  `lagging`. So step 2 of the ladder is read as "tier ≥ 4 … **and no watch flag**",
  and a tier-4 muscle with `low-volume`, `high-volume` or `strength-lag` reports
  `on-track` until the watch item clears.
- **Why this reading.** §7 is the **acceptance contract** — a fixed input with a
  fixed expected output — while §4's ladder is prose. Two of them cannot both hold,
  and the fixture is the one a test can enforce. It is also the more honest output:
  "strong, but there is something to watch" is precisely `on-track`, not a headline
  verdict that hides the watch item.
- **Where.** `statusFor()` in `src/domain/muscleBalance.ts` computes
  `hasWatch = flags.some(f => f.severity === 'watch')` and requires `!hasWatch`
  before returning `strong`. Pinned by `muscleBalance.test.ts` →
  "rates hamstrings at 6.0 sets/week as low-volume but on-track".

### 11.2 `under-trained` at zero sets per week

- **What the document said.** §4 lists `under-trained` as "avg < 4 sets/week",
  which literally includes 0. §2.2 rates 0 sets/week as **"no data"** — not
  "minimal".
- **Resolution: `under-trained` requires `avg > 0`.** A muscle with zero volume
  reports `no-data` and no `under-trained` flag.
- **Why.** Zero sets is an **absence of measurement**, not a finding. Flagging it as
  an `action` item would open a fresh install on sixteen red rows telling the user to
  train muscles they have simply never logged — and `lagging` on a brand-new account
  is a false accusation, not coaching.
- **Where.** `flagsFor()` in `src/domain/muscleBalance.ts` guards with
  `avg > 0 && avg < VOLUME_BAND_EDGES.minimalMax`. Pinned by "never raises
  under-trained for a muscle nobody has logged".

### 11.3 Ratio rounding — three decimals, not two

- **What the document said.** Nothing explicit; the §2.5 ratios and the §7 fixture
  both quote numbers, and the convention elsewhere in the app is two decimals.
- **Resolution: `waistBands` rounds ratios to THREE decimals.** §7 pins
  waist-to-height at **0.467** (84 / 180); two decimals would report **0.47**, and
  the fixture would be wrong.
- **Why.** A ratio used against a threshold must be reported at a precision that
  preserves the comparison. 84/180 = 0.4666…, which sits **below** the 0.5 screening
  flag; 0.47 still sits below it, but the number no longer matches the documented
  expectation, and a user reading "0.47" beside a 0.467 fixture is looking at a
  rounding bug.
- **Scope.** Ratios only. **Circumferences are unrounded** (they are stored at
  0.1 cm) and **`percentOfIntermediate` keeps its one decimal** with its 250 % cap.
- **Where.** `round(waistCm / hipsCm, 3)` and `round(waistCm / heightCm, 3)` in
  `src/domain/girth.ts` (`waistBands`). Pinned by
  "reports the waist card as WHR 0.84, WHtR 0.467, band low".

### 11.4 The girth development window — eight weeks, full history

- **What the document said.** §3.3 (development) requires a window of **at least 8
  weeks** for a girth trend and compares first versus last reading; §3.4 (the size
  card) says "Δ over **12 weeks**".
- **Resolution: the aggregator uses `GIRTH_TREND_MIN_WEEKS = 8`** — §3.3's own girth
  rule — and reports the delta over the **full history handed in**, not over a fixed
  trailing 12-week window.
- **Why.** Two different minima for one measurement would mean the size card and the
  development cell could disagree about whether a trend exists at all. Eight weeks is
  the stricter, evidence-linked number (the ISAK protocol, §2.4, plus the noise
  band); the full history is the honest denominator for "how has this site changed",
  and it is what makes a four-month gap between measurements still produce a delta.
- **Where.** `girthTrend(points, minWeeks, noiseCm, now)` in `src/domain/girth.ts`,
  called from `collectGirth()` with `GIRTH_TREND_MIN_WEEKS`. Pinned by "omits the
  delta when the history is shorter than eight weeks".

### 11.5 Two implementation facts a successor must not "fix"

1. **A paired site's `lastCm` is the MEAN of the two sides.** `MuscleGirth.lastCm`
   is the number the trend and the row display, so a paired site needs exactly one
   of them; the two sides are reported separately as `leftCm` / `rightCm` (and
   `seriesForSite` still plots them individually). Reporting *one* side as
   `lastCm` — for instance the left, because it happened to be measured first —
   would make the trend depend on which side the user happened to record, and a
   user who measured only the right arm would see the site jump. The mean is used
   when both exist, and the single present side when only one does (`meanOfPresent`
   in `src/domain/muscleBalance.ts`). Pinned by "reports a paired site average as
   the latest value" (38 / 36.5 → 37.3).

2. **Girth-basis `development.changePct` is a CENTIMETRE DELTA, not a percentage.**
   `MuscleDevelopment` carries `basis: 'strength' | 'girth'` precisely because the
   two numbers are different quantities: a strength trend is a percentage change in
   estimated 1RM, a girth trend is a delta in centimetres. The §3.3 status bands are
   applied to the girth value **mechanically**, which means a 1 cm change reads
   `stable` — that is intentional and visibly odd on purpose, because inventing a
   separate girth-specific band table would be a second set of thresholds with no
   evidence behind it. **The UI must label the cell by `basis`** and never print a
   size trend as a percentage: `BalanceRow` switches to `formatLengthWithUnit` for
   `basis: 'girth'`, and its suite asserts that a `-0.5` girth change is spoken as
   "down 0.5 cm" and never as a percent. Renaming the field to `changePct` and then
   formatting it as a percentage is the one mistake this design invites.

### 11.6 Vocabulary fixed by the implementation

Two names in this document were wrong and are corrected above rather than being
carried forward as aliases:

- the repository is **`measurementRepository`** (`src/data/repositories/measurementRepository.ts`),
  not `bodyMeasurementRepository`;
- `GirthReading` carries a **`site`** field — the site, not the writer, decides
  whether `cm` or `leftCm`/`rightCm` is legal.
