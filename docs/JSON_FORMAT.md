# Deskercise JSON format — specification v1

> **Status: validated design (2026-12-15).** Once released, `schemaVersion: 1` is frozen and
> supported forever.

Every exchange — sharing exercises, programs and challenges, and moving data between devices
through backups — uses one documented, versioned, **text-only** JSON format. Anyone can create,
edit or generate Deskercise files with other tools using the public JSON Schemas (§10).

## 1. Envelope

```json
{
  "$schema": "https://bastdus.github.io/Deskercise/schemas/v1/program.schema.json",
  "format": "deskercise",
  "schemaVersion": 1,
  "type": "program",
  "exportedAt": "2026-12-15T16:42:07.000Z",
  "appVersion": "1.0.0",
  "author": { "nickname": "Camille" },
  "data": {}
}
```

| Field             | Type                                                                       | Rules                                                       |
| ----------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `$schema`         | string (URL)                                                               | Optional, informational. The importer **never fetches it**. |
| `format`          | `"deskercise"`                                                             | Required, exact.                                            |
| `schemaVersion`   | integer ≥ 1                                                                | Required. Bumped only for breaking changes (§9).            |
| `type`            | `exercise` · `exercises` · `program` · `programs` · `challenge` · `backup` | Required.                                                   |
| `exportedAt`      | ISO 8601 UTC                                                               | Required.                                                   |
| `appVersion`      | semver                                                                     | Required (`"0.0.0"` for files made by other tools).         |
| `author.nickname` | string ≤ 40                                                                | Optional; omitted unless the user opts in.                  |
| `data`            | object                                                                     | Shape depends on `type` (§2).                               |

All instants are ISO 8601 UTC strings with milliseconds (`2026-12-15T16:42:07.000Z`); local
dates are `YYYY-MM-DD`.

## 2. File types

| `type`      | `data`                                                  | Purpose                                                           |
| ----------- | ------------------------------------------------------- | ----------------------------------------------------------------- |
| `exercise`  | `{ exercise }`                                          | Share one exercise                                                |
| `exercises` | `{ exercises: Exercise[] }` (1–200)                     | Share several exercises                                           |
| `program`   | `{ program, exercises: Exercise[] }`                    | Share one program, **self-contained**                             |
| `programs`  | `{ programs: Program[] (1–50), exercises: Exercise[] }` | Share several programs                                            |
| `challenge` | `{ challenge, program, exercises: Exercise[] }`         | A program + a goal; becomes a quest when imported                 |
| `backup`    | see §5                                                  | Full or incremental copy of everything; device-to-device transfer |

**Self-contained programs**: `exercises` contains **every** exercise referenced by the steps,
built-in ones included. Importing deduplicates by id, so built-ins don't duplicate, and the file
still works on an older install that lacks a newer built-in exercise. Every `steps[].exerciseId`
must resolve to an entry of `exercises`, otherwise the file is invalid.

Entity fields are defined in [DATA_MODEL](DATA_MODEL.md) §3 (Exercise, Program) and below for
challenges. Local-only fields (`origin`, `userModified`, `importedAt`) are never exported.

The import screen currently accepts `exercise`, `exercises`, `program` and `programs` files.
`challenge` and `backup` files are recognised and refused with a clear message until their
increments ship (D30), so nothing is ever half-imported.

## 3. Examples

### `exercise`

```json
{
  "$schema": "https://bastdus.github.io/Deskercise/schemas/v1/exercise.schema.json",
  "format": "deskercise",
  "schemaVersion": 1,
  "type": "exercise",
  "exportedAt": "2026-12-15T16:42:07.000Z",
  "appVersion": "1.0.0",
  "author": {},
  "data": {
    "exercise": {
      "id": "0199a8e0-0000-7000-8000-000000000022",
      "createdAt": "2026-12-15T00:00:00.000Z",
      "updatedAt": "2026-12-15T00:00:00.000Z",
      "name": "Chair squats",
      "instructions": "Stand in front of your chair with your feet hip-width apart. If it has wheels, push it against the desk or a wall first.\nSit back slowly until you lightly touch the seat, then stand up.\nKeep your knees in line with your toes. Stop if it hurts.",
      "measure": { "kind": "reps", "reps": 10, "secondsPerRep": 3 },
      "perSide": false,
      "difficulty": 2,
      "bodyZone": "legs",
      "secondaryZones": ["hips", "core"],
      "discreet": false,
      "position": "standing",
      "equipment": ["chair"],
      "tags": ["squat", "strength"],
      "translations": {
        "fr": {
          "name": "Squats sur chaise",
          "instructions": "Debout devant votre chaise, pieds écartés à la largeur des hanches. Si elle a des roulettes, calez-la d'abord contre le bureau ou un mur.\nAsseyez-vous lentement jusqu'à effleurer l'assise, puis relevez-vous.\nGardez les genoux dans l'axe des pieds. Arrêtez si ça fait mal."
        }
      }
    }
  }
}
```

### `program` (abridged: the first exercise is the built-in one above)

```json
{
  "$schema": "https://bastdus.github.io/Deskercise/schemas/v1/program.schema.json",
  "format": "deskercise",
  "schemaVersion": 1,
  "type": "program",
  "exportedAt": "2026-12-15T16:42:07.000Z",
  "appVersion": "1.0.0",
  "author": { "nickname": "Camille" },
  "data": {
    "program": {
      "id": "019b2183-5a3e-7c41-9d2f-3b8e6a0c1d22",
      "createdAt": "2026-12-01T09:12:44.000Z",
      "updatedAt": "2026-12-15T16:40:00.000Z",
      "name": "Leg Burner",
      "description": "Five minutes to wake up your legs after a long meeting.",
      "steps": [
        { "exerciseId": "0199a8e0-0000-7000-8000-000000000022" },
        {
          "exerciseId": "019b2180-77aa-7b10-a9c3-5d1e2f3a4b5c",
          "measure": { "kind": "duration", "seconds": 30 }
        }
      ],
      "restSeconds": 5,
      "tags": ["legs", "energy"],
      "accent": "amber"
    },
    "exercises": [
      { "id": "0199a8e0-0000-7000-8000-000000000022", "…": "full exercise as above" },
      {
        "id": "019b2180-77aa-7b10-a9c3-5d1e2f3a4b5c",
        "createdAt": "2026-12-01T09:10:02.000Z",
        "updatedAt": "2026-12-01T09:10:02.000Z",
        "name": "Desk wall sit",
        "instructions": "Lean your back against a wall and slide down until your knees are bent at a comfortable angle.\nHold, breathing calmly. Come up slowly.",
        "measure": { "kind": "duration", "seconds": 20 },
        "perSide": false,
        "difficulty": 3,
        "bodyZone": "legs",
        "secondaryZones": [],
        "discreet": false,
        "position": "standing",
        "equipment": ["wall"],
        "tags": ["strength"]
      }
    ]
  }
}
```

### `challenge`

```json
{
  "format": "deskercise",
  "schemaVersion": 1,
  "type": "challenge",
  "exportedAt": "2026-12-15T16:42:07.000Z",
  "appVersion": "1.0.0",
  "author": { "nickname": "Camille" },
  "data": {
    "challenge": {
      "id": "019b2190-1c2d-7e3f-8a4b-5c6d7e8f9a0b",
      "createdAt": "2026-12-15T16:41:00.000Z",
      "updatedAt": "2026-12-15T16:41:00.000Z",
      "name": "Leg Week",
      "description": "Leg Burner on 5 workdays in a row. Who's in?",
      "programId": "019b2183-5a3e-7c41-9d2f-3b8e6a0c1d22",
      "goal": { "kind": "program-days", "count": 5, "consecutiveWorkdays": true },
      "endsOn": "2027-01-31"
    },
    "program": { "id": "019b2183-5a3e-7c41-9d2f-3b8e6a0c1d22", "…": "as above" },
    "exercises": ["…"]
  }
}
```

Challenge goals (v1):

| `goal.kind`        | Fields                                      | Meaning                                                                                                           |
| ------------------ | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `program-days`     | `count` 1–30, `consecutiveWorkdays` boolean | Complete the program on `count` distinct days (consecutive workdays if set; weekends and time off never break it) |
| `program-sessions` | `count` 1–50, `withinDays` 1–60             | Complete the program `count` times within `withinDays` days of accepting                                          |

The **XP reward is never read from the file**: the app computes it from the goal
(see GAMIFICATION §7), so a shared file can't inflate anyone's progress.

## 4. Identity and conflicts

- Ids are UUIDs (the app generates v7). `createdAt`/`updatedAt` let the importer tell a duplicate
  from a newer version.
- Per item, the import plan computes:

| Situation                           | Status          | Default action  | Other choices      |
| ----------------------------------- | --------------- | --------------- | ------------------ |
| Id unknown locally                  | new             | add             | skip               |
| Same id, identical content          | same            | skip (silently) | —                  |
| Same id, incoming `updatedAt` newer | update          | replace         | skip, keep both    |
| Same id, incoming older             | older           | skip            | replace, keep both |
| Same id, local copy deleted         | deleted locally | skip            | restore            |

An exercise that an imported program needs is always written when it is missing or deleted
locally (added or restored), whatever was chosen for it, so a program never points to nothing.

"Keep both" clones the incoming item with a new UUIDv7 and a suffix (`Leg Burner (2)`), and
re-points the program steps that use it. Imported items keep their original ids so that importing
a newer version of the same program later updates it.

## 5. Backups

```json
{
  "format": "deskercise",
  "schemaVersion": 1,
  "type": "backup",
  "exportedAt": "2026-12-15T16:42:07.000Z",
  "appVersion": "1.0.0",
  "author": {},
  "data": {
    "kind": "full",
    "since": null,
    "until": "2026-12-15T16:42:07.000Z",
    "device": { "deviceId": "019a0b1c-2d3e-7f40-8152-637485960a1b" },
    "settings": { "…": "all sections, each with updatedAt" },
    "library": { "exercises": [], "programs": [], "timeOff": [], "challenges": [] },
    "history": { "sessions": [], "exerciseLogs": [], "dailySummaries": [], "xpEvents": [] },
    "progress": { "achievements": [], "milestones": [], "quests": [], "carryOver": {} }
  }
}
```

- **Full**: everything. **Incremental**: `kind: "incremental"`, `since` required; contains only
  rows with `updatedAt > since` (deletions travel as soft-deleted rows). Rollup deletions are not
  included and never delete anything on the receiving side.
- Saved as a file only, never to the clipboard. Gzip by default
  (`deskercise-backup-2026-12-15.deskercise.json.gz`), plain `.json` as an option. Backups are
  written compactly (not pretty-printed) to keep them small.
- Import modes:
  - **Merge** (default): by id, newest `updatedAt` wins; summaries, events and progress follow the
    CRDT rules in [STORAGE](STORAGE.md) §5.
  - **Replace everything** (full backups and rescue files only): a button, then a checkbox and a
    destructive button; a full safety backup of the current data is downloaded
    (`deskercise-safety-backup-….deskercise.json.gz`) and nothing is emptied if that fails.
    `import.begin` with `mode: "replace"` then empties the user's data in the same write unit,
    back to a fresh install that keeps the device id and install date (so every settings section
    gives way to the backup), and the batches are merged into it. Cancel is possible until then;
    after that there is no Stop button. A replacement that does not finish is marked as such
    (`jobs.state: "failed"`, `error: "interrupted"`) and the restore panel says so until the same
    file, or the safety backup, has been imported again.
- Large imports: a Web Worker of the options page (`ui/backup/import.worker.ts`) reads the file
  within the caps (gzip detected by its first bytes, decompressed size counted while streaming),
  parses and validates it (`core/backup/read.ts`), shows a preview, then hands out batches
  (`core/backup/batches.ts`): settings, time off and the library first, then the history in
  ranges of whole days, ≤ 5,000 rows (about 2 MB) per message; a single very busy day may go
  over. The page sends each batch to the background (`import.batch`), which validates every row
  again and merges it in one write unit (`background/backup-import.ts`). A `jobs` row tracks
  progress for the progress bar.
- Each batch leaves the data consistent: the days it touches are rebuilt from their rows (or
  keep the summary with the higher revision when neither side has the rows), totals move with
  them, bonus XP is added once per fact. Finishing (`import.commit`, `import.cancel`, or an
  import abandoned for 30 minutes, closed by the `maintenance` alarm) folds the streak again over
  the whole history; the best streak never decreases. Stopping keeps what was merged, and
  merging the same file again changes nothing, so an interrupted import is resumed by importing
  the file again. Achievements and quests are re-evaluated once they exist (phase 2).
- What merging does in detail:
  - Settings: per section, the newest `updatedAt` wins, except that a section still holding the
    defaults written at install gives way, so a backup restored on a new computer brings its
    settings back.
  - Library: a built-in the user never touched gives way to the backup's edited copy; local
    fields (`origin`, `userModified`) stay; new items arrive as the user's own.
  - A summary kept without its detailed rows is stored as rolled up, so no later rebuild (the
    rollup's healing) can empty it.
  - Rescue files (`deskercise-rescue`, from the recovery screen) are accepted: each row is checked
    on its own, damaged rows are left out and counted in the preview.

## 6. Export options

|                   | Shares (`exercise(s)`, `program(s)`, `challenge`) | Backups                                           |
| ----------------- | ------------------------------------------------- | ------------------------------------------------- |
| Download file     | `deskercise-program-leg-burner.json`              | `deskercise-backup-2026-12-15.deskercise.json.gz` |
| Copy to clipboard | Yes (pretty-printed, 2 spaces)                    | Never                                             |
| Pretty-printed    | Yes, readable and hand-editable                   | No (compact)                                      |
| Author nickname   | Opt-in per export                                 | Not included                                      |

File names: ASCII kebab-case slug of the name (diacritics stripped, ≤ 40 chars), falling back to
the type. Share exports are built in the options page. Manual backups are too: the page reads
its read-only connection a page of rows at a time (`ReadStore.scan`), writes compact JSON pieces
(`db/read/backup.ts`) through `CompressionStream` into a blob, and downloads it; then
`backup.recorded` stores `lastBackupAt`. Automatic backups reuse the same writer in the
background (see STORAGE §11).

What a backup leaves out or narrows down:

- Built-in exercises and programs the user never edited or deleted: the seed brings them back.
- Local-only fields: `origin`, `userModified`, `importedAt`.
- In an incremental backup, exercise logs have no `updatedAt`: the file carries the logs of the
  sessions it contains. XP events and milestones are filtered on `at`, achievements on
  `unlockedAt`; quests, settings and `carryOver` always travel whole.

## 7. Import options

- **Shares**: file picker, drag & drop, or paste JSON text.
- **Backups**: file picker or drag & drop only (pasting a backup is refused with an explanation).
- Flow: read (size cap) → gunzip if the first bytes are `1f 8b` (byte-capped stream) → parse →
  envelope check → version migration → media guard + strict validation → import plan →
  **preview** (counts, per-item status and action) → apply → milestones and badges
  ("Imported a friend's program", "Challenge accepted").

## 8. Validation and security

Every file is untrusted.

### Limits

|                      | Shares                | Backups                                                              |
| -------------------- | --------------------- | -------------------------------------------------------------------- |
| File size            | ≤ 1 MB                | ≤ 25 MB compressed, ≤ 100 MB uncompressed (enforced while streaming) |
| Exercises / programs | ≤ 200 / ≤ 50          | ≤ 10,000 / ≤ 2,000                                                   |
| History rows         | —                     | ≤ 2,000,000                                                          |
| Steps per program    | ≤ 30                  | ≤ 30                                                                 |
| Translations         | ≤ 20 locales per item | same                                                                 |
| JSON nesting depth   | ≤ 12                  | ≤ 12                                                                 |

A 10-year power user with the default 12-month retention produces a ~20 MB backup; with
"forever" retention, ~70 MB per device.

### Text rules

| Field          | Max length                  |
| -------------- | --------------------------- |
| `name`         | 80                          |
| `instructions` | 1,000 (line breaks allowed) |
| `description`  | 500                         |
| `safetyNote`   | 200                         |
| `nickname`     | 40                          |
| `tag`          | 30, `kebab-case`            |

All text is NFC-normalised and trimmed; control characters (except `\n` where allowed) and bidi
override characters are rejected. URLs inside text are allowed but always displayed as plain text,
never as links.

### Text only: the media guard

The format has no field for media, and the importer **rejects the whole file** if it finds:

- an unknown property whose name looks like media (`image`, `img`, `icon`, `thumbnail`,
  `picture`, `photo`, `avatar`, `gif`, `video`, `audio`, `media`, `cover`, `banner`, `logo`…);
- any string that is a `data:` URI;
- any URL pointing to an image, audio or video file (`.png`, `.jpg`, `.gif`, `.webp`, `.svg`,
  `.mp4`, `.webm`, `.mp3`…);
- any long base64-looking run (≥ 128 characters).

Other unknown properties are **stripped**, and the preview lists them ("2 unknown fields were
ignored"). The published JSON Schemas are stricter (`additionalProperties: false`), so tools that
generate files catch mistakes early. Record keys are pattern-constrained, so `__proto__` and
similar keys are rejected.

### Errors

Zod issues are turned into human-readable, localized messages with the item's position and name:
"Exercise 3 (“Neck rolls”): instructions are longer than 1,000 characters."

## 9. Versioning and migrations

- `schemaVersion` is bumped only for **breaking** changes. New optional fields don't bump it: an
  older app strips them and says so in the preview.
- Older versions are migrated on import by a chain of pure functions
  (`core/exchange/migrations/v1-to-v2.ts`…), each tested against fixture files kept forever in
  `tests/fixtures/exchange/v<n>/`.
- A newer version is rejected with: "This file was made with a newer version of Deskercise
  (format v2). Update Deskercise to import it."

## 10. Public JSON Schemas

- Generated from the Zod schemas with `z.toJSONSchema(…, { target: "draft-2020-12" })` by
  `pnpm gen:schemas`, committed under `/schemas/v1/`, checked for drift in CI.
- Files: `deskercise.schema.json` (any file), `exercise`, `exercises`, `program`, `programs`,
  `challenge`, `backup` (`*.schema.json`). Shared definitions (Exercise, Program, Measure,
  Settings…) appear once under `$defs`; every object is strict (`additionalProperties: false`).
- `scripts/lib/json-schemas.test.ts` checks that the JSON Schemas accept what Zod accepts (every
  built-in exercise, a shared program) and reject unknown properties.
- Published on GitHub Pages at `https://bastdus.github.io/Deskercise/schemas/v1/…`. Published
  versions are immutable; a breaking change gets a new `v2/` folder.
- This document is mirrored on the site with downloadable example files.
