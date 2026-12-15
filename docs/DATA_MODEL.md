# Deskercise — Data model

> **Status: validated design (2026-12-15).**
>
> Zod schemas in `src/core/schemas/` are the single source of truth. TypeScript types are inferred
> with `z.infer`, Dexie rows reuse them, and the public JSON Schema files in `/schemas` are
> generated from them. The sketches below are simplified Zod. Entities with instants are built
> twice from one definition: `ExerciseSchema` (epoch ms, database) and `ExerciseWire` (ISO
> strings, exchange files), and so on for every entity. `src/core/schemas/zod.ts` configures Zod
> without JIT (`jitless`), as extension pages forbid `eval`.

## 1. Conventions

- **Identity**: every top-level entity has a UUID (the app generates **v7**, so ids sort by
  creation time) plus `createdAt` / `updatedAt`. Child rows use deterministic composite keys
  derived from their parent (for example `exerciseLogs.id = "<sessionId>:<index>"`), so writing
  them twice is harmless.
- **Time**: `Instant` = epoch milliseconds in the database (compact and fast to index); ISO 8601
  UTC strings in exchange files. A Zod codec converts between them.
- **Local calendar**: `LocalDate` = `YYYY-MM-DD` in the user's time zone _at the time of the
  event_, stored on every history row together with `tz`.
- **Soft delete**: user-deletable entities (exercises, programs, time off, challenges) get
  `deletedAt` and a bumped `updatedAt`, so deletions travel in incremental backups and history keeps
  showing the names of deleted exercises.
- **Devices**: each install has a `deviceId`. History rows and daily summaries carry it, which
  makes merging backups from several devices exact (see STORAGE §5 and §8).
- **Text only**: every text field is a `PlainText(max)`: NFC-normalised, trimmed, no control
  characters (except `\n` in multi-line fields), no bidi override characters, no `data:` URIs.

## 2. Primitives

```ts
const Uuid = z.uuid(); // v7 generated; any RFC 9562 version accepted on import
const Instant = z.number().int().nonnegative(); // DB; files use isoInstant (codec)
const LocalDate = z.iso.date(); // "2026-12-15"
const TimeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/); // "09:30"
const Locale = z.string().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/); // "fr", "pt-BR"
const Tag = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  .max(30);
const ContentId = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  .max(60); // badges, quests, cosmetics, milestones
const Hostname = z.string().regex(/^(?=.{1,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/i); // Mastodon instance
const BodyZone = z.enum([
  'neck',
  'shoulders',
  'upper-back',
  'lower-back',
  'chest',
  'arms',
  'wrists-hands',
  'core',
  'hips',
  'legs',
  'ankles-feet',
  'eyes',
  'full-body',
]);
const Difficulty = z.union([z.literal(1), z.literal(2), z.literal(3)]); // easy, medium, hard
const Equipment = z.enum(['chair', 'desk', 'wall']); // office furniture only in v1; [] = none
const Measure = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('duration'), seconds: z.int().min(5).max(600) }),
  z.object({
    kind: z.literal('reps'),
    reps: z.int().min(1).max(100),
    secondsPerRep: z.int().min(1).max(20).default(3),
  }),
]);
```

## 3. Library entities

```ts
const Translation = z.object({
  name: PlainText(80).optional(),
  instructions: PlainText(1000, { multiline: true }).optional(),
  description: PlainText(500).optional(),
  safetyNote: PlainText(200).optional(),
});

const Exercise = z.object({
  id: Uuid,
  createdAt: Instant,
  updatedAt: Instant,
  deletedAt: Instant.optional(),
  name: PlainText(80),
  instructions: PlainText(1000, { multiline: true }), // step-by-step text, no media
  measure: Measure,
  perSide: z.boolean().default(false), // done on both sides → time × 2
  difficulty: Difficulty,
  bodyZone: BodyZone,
  secondaryZones: z.array(BodyZone).max(3).default([]),
  discreet: z.boolean(), // doable in an open space without standing out
  position: z.enum(['seated', 'standing', 'either']),
  equipment: z.array(Equipment).max(3).default([]),
  tags: z.array(Tag).max(10).default([]), // e.g. "squat", "stretch" (used by badges & quests)
  safetyNote: PlainText(200).optional(),
  translations: z.record(Locale, Translation).optional(), // ≤ 20 locales
});

const ProgramStep = z.object({ exerciseId: Uuid, measure: Measure.optional() /* override */ });

const Program = z.object({
  id: Uuid,
  createdAt: Instant,
  updatedAt: Instant,
  deletedAt: Instant.optional(),
  name: PlainText(80),
  description: PlainText(500).optional(),
  steps: z.array(ProgramStep).min(1).max(30),
  restSeconds: z.int().min(0).max(60).default(5),
  tags: z.array(Tag).max(10).default([]),
  accent: z.enum(['green', 'blue', 'violet', 'amber', 'rose', 'slate']).default('green'), // UI token, not an image
  translations: z.record(Locale, Translation).optional(),
});
```

Local-only metadata (never exported): `origin: "builtin" | "user" | "imported"`,
`userModified: boolean` (a built-in edited by the user is no longer updated by app releases) and,
for imports, `importedAt`.

## 4. Settings (singleton)

Settings are split into sections. Each section has its own `updatedAt`, so browser sync and backup
merges resolve conflicts per section (last writer wins) instead of overwriting everything.

```ts
const Settings = z.object({
  general: z.object({
    language: z.union([z.literal('auto'), Locale]), // unknown languages fall back to English
    theme: z.enum(['system', 'light', 'dark']),
    motion: z.enum(['system', 'reduced', 'full']),
    sounds: z.boolean(),
    updatedAt: Instant,
  }),
  workday: z.object({
    days: z.array(z.int().min(1).max(7)).min(1), // ISO weekdays, default Mon–Fri
    start: TimeOfDay,
    end: TimeOfDay, // default 09:00–18:00
    lunch: z.object({ start: TimeOfDay, end: TimeOfDay }).nullable(), // default 12:30–13:30
    updatedAt: Instant,
  }),
  reminders: z.object({
    intervalMinutes: z.int().min(15).max(240), // default 45
    maxPerDay: z.int().min(1).max(24), // default 10
    snoozeMinutes: z.int().min(5).max(60), // default 10
    skipWhenIdle: z.boolean(),
    idleThresholdMinutes: z.int().min(1).max(60),
    openIn: z.enum(['window', 'tab']),
    requireInteraction: z.boolean(),
    endOfDayRecap: z.boolean(), // default false
    updatedAt: Instant,
  }),
  programs: z.object({
    activeIds: z.array(Uuid).min(1).max(10), // one id today: the program chosen on Home (D31)
    rotation: z.enum(['sequential', 'random', 'balanced']),
    updatedAt: Instant,
  }),
  goal: z.object({ dailyBreaks: z.int().min(1).max(16), updatedAt: Instant }), // default 6
  share: z.object({
    nickname: PlainText(40).optional(),
    showNickname: z.boolean(),
    mastodonInstance: Hostname.optional(),
    defaultFormat: z.enum(['square', 'story', 'landscape']),
    updatedAt: Instant,
  }),
  cosmetics: z.object({
    pot: z.string(),
    accessory: z.string().nullable(),
    cardTheme: z.string(),
    confetti: z.string(),
    soundSet: z.string(),
    updatedAt: Instant,
  }),
  backup: z.object({
    auto: z.boolean(),
    everyDays: z.int().min(1).max(30),
    keep: z.int().min(1).max(20),
    compress: z.boolean(),
    updatedAt: Instant,
  }),
  sync: z.object({ enabled: z.boolean(), updatedAt: Instant }), // default false
  retention: z.object({ detailMonths: z.union([z.int().min(3).max(120), z.literal('forever')]), updatedAt: Instant }),
});
```

Volatile runtime state (paused until, discreet-mode until, vacation flag, next due reminder,
last reminder, `lastSeenNow`) lives in `storage.local` under `runtime`, not in Settings.

`TimeOff` (vacation, holiday, sick day, rest day) is a table because the streak engine needs its
history:

```ts
const TimeOff = z.object({
  id: Uuid,
  from: LocalDate,
  to: LocalDate,
  kind: z.enum(['vacation', 'holiday', 'sick', 'rest']),
  note: PlainText(80).optional(),
  createdAt: Instant,
  updatedAt: Instant,
  deletedAt: Instant.optional(),
});
```

## 5. History

### Sessions (one row per break or reminder outcome)

A reminder creates a `pending` session; the user's answer moves it to its final state. Manual
breaks start directly as `in-progress`. Idle-skipped reminders create no row.

```
pending ──start──► in-progress ──complete──► completed | partial
   │  └─snooze─► pending (snoozeCount+1)      └─close/timeout─► abandoned
   ├──skip──► skipped
   └──next reminder or end of day──► missed
```

```ts
const Session = z.object({
  id: Uuid, // idempotency key for every session command
  deviceId: Uuid,
  programId: Uuid.nullable(),
  trigger: z.enum(['reminder', 'manual', 'quest']),
  status: z.enum(['pending', 'in-progress', 'completed', 'partial', 'skipped', 'missed', 'abandoned']),
  remindedAt: Instant.optional(),
  snoozeCount: z.int().default(0),
  startedAt: Instant.optional(),
  endedAt: Instant.optional(),
  localDate: LocalDate,
  tz: z.string(),
  startMinute: z.int().min(0).max(1439).optional(),
  stepsTotal: z.int(),
  stepsDone: z.int(),
  activeSeconds: z.int(),
  counted: z.boolean(), // completed, or partial with ≥ 50 % of steps → counts for goal/streak/combo
  xp: z
    .object({
      exercises: z.int(),
      completion: z.int(),
      reflex: z.int(),
      combo: z.int(),
      paceFactor: z.number(),
      total: z.int(),
    })
    .nullable(),
  comboIndex: z.int().optional(),
  createdAt: Instant,
  updatedAt: Instant,
});

const ExerciseLog = z.object({
  id: z.string(), // "<sessionId>:<index>"
  sessionId: Uuid,
  deviceId: Uuid,
  localDate: LocalDate,
  exerciseId: Uuid,
  index: z.int(),
  status: z.enum(['done', 'skipped']),
  measure: Measure,
  activeSeconds: z.int(),
  xp: z.int(),
  zone: BodyZone,
  tags: z.array(Tag),
  discreet: z.boolean(), // snapshot at completion time
});
```

### Bonus XP events (fact-keyed)

Bonuses that describe a _user-level fact_ are keyed by the fact, not by the device, so they count
once even if two devices both record them:

```ts
const XpEvent = z.object({
  id: z.string(), // "goal:2026-12-15" | "perfect:2026-12-15" | "quest:<questId>" | "badge:<badgeId>"
  kind: z.enum(['goal', 'perfect-day', 'quest', 'badge', 'challenge', 'event']),
  amount: z.int().min(0).max(1000),
  localDate: LocalDate,
  deviceId: Uuid,
  at: Instant,
});
```

### Progress

```ts
const AchievementUnlock = z.object({
  id: z.string() /* badge id */,
  unlockedAt: Instant,
  localDate: LocalDate,
  deviceId: Uuid,
});
const Milestone = z.object({
  // Known ids: first-share, first-export, first-import, first-backup, program-shared,
  // friend-program-imported, auto-backup-enabled. Stored as an open kebab-case id so backups
  // from newer versions still import.
  id: ContentId,
  at: Instant,
});
const QuestInstance = z.object({
  id: z.string(), // "daily:<defId>:2026-12-15" | "weekly:<defId>:2026-W51" | "challenge:<uuid>" | "event:<eventId>:<defId>"
  kind: z.enum(['daily', 'weekly', 'challenge', 'event']),
  defId: z.string(),
  from: LocalDate,
  to: LocalDate,
  target: z.int(),
  progress: z.int(),
  status: z.enum(['active', 'completed', 'expired']),
  completedAt: Instant.optional(),
  rewardXp: z.int(),
});
const Challenge = z.object({
  // imported from a "challenge" file
  id: Uuid,
  name: PlainText(80),
  description: PlainText(500).optional(),
  programId: Uuid,
  goal: ChallengeGoal,
  startsOn: LocalDate.optional(),
  endsOn: LocalDate.optional(),
  authorNickname: PlainText(40).optional(),
  createdAt: Instant,
  updatedAt: Instant,
  deletedAt: Instant.optional(),
});
```

## 6. Aggregates

### Daily summaries — one row per `(localDate, deviceId)`

The durable, merge-safe aggregate. Built incrementally at each write; recomputable from the
detailed rows while they exist; authoritative once those rows are rolled up.

```ts
const ZoneStat = z.object({ count: z.int(), seconds: z.int() });
const ExerciseStat = z.object({ count: z.int(), reps: z.int(), seconds: z.int(), bestRepsInSession: z.int() });
const DailySummary = z.object({
  localDate: LocalDate,
  deviceId: Uuid,
  reminders: z.int(),
  completed: z.int(),
  partial: z.int(),
  skipped: z.int(),
  missed: z.int(),
  manual: z.int(),
  counted: z.int(), // breaks that count for goal / streak
  exercisesDone: z.int(),
  activeSeconds: z.int(),
  sessionXp: z.int(), // bonuses live in xpEvents (fact-keyed)
  quickReflexes: z.int(),
  maxCombo: z.int(),
  discreetBreaks: z.int(),
  firstStartMinute: z.int().optional(),
  lastStartMinute: z.int().optional(),
  byZone: z.partialRecord(BodyZone, ZoneStat), // Zod 4: z.record with an enum key requires every key
  byExercise: z.record(Uuid, ExerciseStat),
  byProgram: z.record(Uuid, z.int()),
  byTag: z.record(Tag, z.object({ count: z.int(), reps: z.int() })),
  goalSnapshot: z.int(),
  workdaySnapshot: z.boolean(),
  detail: z.enum(['live', 'rolled-up']),
  revision: z.int(),
  updatedAt: Instant,
});
```

### Aggregate cache — `aggregates` table, keyed by string

A derived cache, updated in the same transaction as each write and fully rebuildable from
`dailySummaries` + `xpEvents` + `achievements` (a rebuild runs after imports and merges).

| Key                                                            | Content                                                                                                                                                 |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `totals`                                                       | breaks, counted breaks, exercises, active seconds, session XP, bonus XP, total XP, perfect days, goal days, quick reflexes, discreet breaks             |
| `exercise:<id>` · `zone:<zone>` · `program:<id>` · `tag:<tag>` | count, reps, seconds, last done date                                                                                                                    |
| `records`                                                      | most breaks in a day, most active minutes in a day, most XP in a day, longest combo, longest streak, best reps per exercise in one session (with dates) |
| `days`                                                         | counts of days matching named predicates (early bird, afternoon slump, night owl, all zones covered…) used by badges                                    |
| `streak`                                                       | `{ evaluatedThrough, current, best, freezes, earnProgress, lastActiveDate, frozenDates[] }`                                                             |
| `carryOver`                                                    | per-device XP and totals restored from the mirror/sync when the detailed history is missing                                                             |
| `restoredActivity`                                             | active days restored from the mirror's 120-day bitmap (their summaries are gone)                                                                        |

`totals` is stored per device (`{ devices: { [deviceId]: { breaks, countedBreaks, exercises,
activeSeconds, sessionXp, bonusXp } } }`), so the grow-only counters can be derived:
`totalXp = Σ_device max(localSessionXp[d] + localBonusXp[d], carryOver[d])` — see STORAGE §8.
Aggregate rows are validated on read; a damaged row is treated as missing and rebuilt.

Library rows add local-only fields that are never exported: `origin` (`builtin`, `user`,
`imported`), `userModified` (a built-in the user edited or deleted: app updates leave it alone)
and `importedAt`.

## 7. Technical tables

```ts
const Meta = z.object({ key: z.string(), value: z.unknown() });
// keys: deviceId, previousDeviceIds (older epochs), installedAt, writeSeq, lastBackupAt,
//       recentOps (ring of 200 { opId, result }), restoredFromMirrorAt, recoveryNotice
//       ({ kind: 'evicted' | 'partial-loss', at }, until dismissed), seedVersion
//       ("<count>:<latest updatedAt>" of the shipped content)
const Job = z.object({
  id: z.string(),
  kind: z.enum(['rollup', 'migration', 'import', 'recompute']),
  state: z.enum(['pending', 'running', 'done', 'failed', 'cancelled']),
  cursor: z.unknown(),
  progress: z.object({ done: z.int(), total: z.int() }),
  startedAt: Instant,
  updatedAt: Instant,
  error: z.string().optional(),
});
```

## 8. Dexie schema (version 1)

```ts
db.version(1).stores({
  meta: 'key',
  settings: 'id', // single row "settings"
  exercises: 'id, updatedAt, bodyZone, *tags',
  programs: 'id, updatedAt',
  timeOff: 'id, from, to, updatedAt',
  sessions: 'id, localDate, [status+localDate], programId, updatedAt',
  exerciseLogs: 'id, sessionId, localDate, [exerciseId+localDate]',
  dailySummaries: '[localDate+deviceId], localDate, updatedAt',
  aggregates: 'key',
  xpEvents: 'id, localDate',
  achievements: 'id, unlockedAt',
  milestones: 'id',
  quests: 'id, status, [kind+from]',
  challenges: 'id, updatedAt',
  jobs: 'id, state',
});
```

Every queried field is indexed: history pages use `sessions.localDate` (keyset pagination),
heatmaps use `dailySummaries.localDate`, per-exercise drill-downs use
`[exerciseId+localDate]`, incremental backups use `updatedAt`.

## 9. Critical-state mirror (`storage.local` → key `critical`)

A few KB that let the app restore the essentials if IndexedDB is evicted (see STORAGE §7).

```ts
const CriticalState = z.object({
  v: z.literal(1),
  deviceId: Uuid,
  writeSeq: z.int(),
  updatedAt: Instant,
  progress: z.object({
    // G-counters: one entry per device, max 16 devices
    xp: z.record(Uuid, z.int()),
    breaks: z.record(Uuid, z.int()),
    activeSeconds: z.record(Uuid, z.int()),
  }),
  streak: z.object({
    evaluatedThrough: LocalDate,
    current: z.int(),
    best: z.int(),
    freezes: z.int(),
    lastActiveDate: LocalDate.optional(),
  }),
  recentActivity: z.object({ anchor: LocalDate, bits: z.string() }), // last 120 days, 1 bit per day (hex)
  badges: z.array(z.string()), // unlocked ids (G-set)
  milestones: z.array(z.string()),
  settings: Settings,
  lastBackupAt: Instant.optional(),
});
```

Typical size: ~4 KB. In `storage.sync` it is split into items (`c.progress`, `c.streak`,
`c.badges`, `c.settings.*`, `c.meta`) that each stay well under the 8 KB per-item quota.

## 10. Content files (`data/`)

| File                                    | Schema                                 | Notes                                                      |
| --------------------------------------- | -------------------------------------- | ---------------------------------------------------------- |
| `data/exercises/*.json`                 | `exercise` envelope                    | Fixed UUIDv7 ids committed once (`pnpm data:new exercise`) |
| `data/programs/*.json`                  | `program` envelope without `exercises` | Steps reference built-in exercise ids                      |
| `data/achievements/*.json`              | `AchievementDef[]`                     | Declarative conditions over named metrics                  |
| `data/quests/daily.json`, `weekly.json` | `QuestDef[]`                           | Same condition language, scoped to a period                |
| `data/events/*.json`                    | `SeasonalEvent`                        | Date range + quests + badges + cosmetics                   |
| `data/levels.json`                      | `LevelTitle[]`                         | Title every 5 levels, translated                           |
| `data/cosmetics.json`                   | `Cosmetic[]`                           | Unlock by level or badge                                   |
| `data/rules/*.json`                     | `GamificationRules`, `SchedulerRules`  | Every tunable number                                       |

`pnpm check:data` (CI) checks, beyond schema validation: unknown fields, unique ids across files,
file names matching the English name, complete translations in the six interface languages, every
program step references an existing exercise, every metric id referenced by an achievement or quest exists, every cosmetic
unlock references an existing badge, every translation key exists in `en`, and no locale has
placeholders that differ from `en`.
