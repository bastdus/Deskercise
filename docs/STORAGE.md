# Deskercise — Storage, durability and performance

> **Status: validated design (2026-12-15).** Entity shapes are in [DATA_MODEL](DATA_MODEL.md).

## 1. Volumes

Power-user profile: 16 reminders a day, 300 workdays a year, 6 exercises per session.

| Rows                                 |    Per year |     10 years | Kept after rollup (12-month retention) |
| ------------------------------------ | ----------: | -----------: | -------------------------------------: |
| `sessions` (incl. skipped / missed)  |      ~4,800 |      ~48,000 |                                 ~4,800 |
| `exerciseLogs`                       |     ~28,800 |     ~288,000 |                                ~28,800 |
| `dailySummaries` (per device)        |        ~300 |       ~3,000 |                  ~3,000 (kept forever) |
| `xpEvents`, `quests`, `achievements` |      ~2,000 |      ~20,000 |                  ~20,000 (small, kept) |
| **Total**                            | **~36,000** | **~360,000** |                            **~57,000** |

Our row model is a bit leaner than the 70k/year estimate in the brief, so the perf dataset
simulates **two devices** (work + home), which gives **~700k rows before rollup** and keeps a 2×
safety margin.

Approximate sizes: ~7 MB of IndexedDB per power-user year before rollup, ~25 MB in steady state
after 10 years. A full backup with default retention is ~20 MB of JSON (~2–3 MB gzipped).

## 2. Storage tiers

| Tier                             | Holds                                                                                      | Lifetime                                          |
| -------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| **IndexedDB** (Dexie)            | Source of truth: library, settings, history, aggregates, progress, jobs                    | Until evicted (rare) or uninstall                 |
| **`storage.local` → `critical`** | ~4 KB mirror: XP per device, streak, badges, milestones, settings, last backup, `writeSeq` | Survives IndexedDB eviction; cleared on uninstall |
| **`storage.local` → `runtime`**  | Scheduler state: next due, pause/discreet-until, pending session id, `lastSeenNow`         | Volatile but persistent                           |
| **`storage.sync`** (opt-in)      | The critical state, split into items                                                       | Follows the browser account, survives reinstall   |
| **`Downloads/Deskercise/`**      | Automatic and manual backups (`.deskercise.json.gz`)                                       | User-owned files                                  |

## 3. Write path: write units

A write unit is a background function that runs one **short Dexie read-write transaction**, calls
pure core functions to compute the changes, writes them, and increments `meta.writeSeq`. After the
commit, the background updates the mirror, the toolbar badge and the reminder alarm.

Example — `session.complete`:

```
tx rw [sessions, exerciseLogs, dailySummaries, aggregates, xpEvents, achievements, quests, meta]
  1. get(session)                      → already completed/partial? return stored result (idempotent)
  2. read: today's summary for this device, aggregates {totals, streak, records,
           touched exercise/zone/tag/program keys}, active quests (≤ 6)
  3. core.completeSession(input, state, rules, now)
       → session, logs, summary delta, aggregate deltas, bonus events, unlocks, quest updates
  4. bulkPut logs · put session · put summary · bulkPut aggregates · bulkPut events/unlocks/quests
  5. meta.writeSeq++
commit → mirror.update() → toolbar badge → re-arm reminder → broadcast db/changed
```

About 20 small IndexedDB operations, budget **< 50 ms**. Achievement checks only evaluate badges
whose metrics were touched (a metric → badges index is built from `data/achievements` at startup).

## 4. Aggregates and read paths

Views never scan history. They read the aggregate cache and daily summaries:

| View                   | Reads                                                                                                  | Rows            |
| ---------------------- | ------------------------------------------------------------------------------------------------------ | --------------- |
| Popup                  | settings, `aggregates[totals, streak]`, today's summaries, active quests, `runtime`                    | ≤ 15            |
| Dashboard              | + last 7 days of summaries                                                                             | ≤ 30            |
| Stats + yearly heatmap | `dailySummaries` by `localDate` range                                                                  | ≤ 366 × devices |
| Personal records       | `aggregates[records]`                                                                                  | 1               |
| History list           | `sessions` by `localDate` desc, keyset pages of 50, virtualised list; rolled-up days shown as day rows | 50              |
| Exercise detail        | `aggregates[exercise:<id>]` + recent logs via `[exerciseId+localDate]`                                 | small           |
| Achievements           | `achievements` + the aggregates behind progress bars                                                   | ~60             |

## 5. Devices and merges

Why per-device summaries: the user may merge a backup that overlaps with local history, or merge
history from a second computer. Daily summaries keyed by `(localDate, deviceId)` make that exact,
even for days whose detailed rows were already rolled up on one side.

| Data                                      | Merge rule                                                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Sessions, exercise logs                   | Union by id; same id → newest `updatedAt` wins                                                                |
| Daily summary `(date, device)`            | If either side still has the detailed rows → recompute from their union; otherwise keep the higher `revision` |
| Bonus XP events                           | Union by fact id (`goal:<date>`…); duplicates keep the earliest `at`                                          |
| Achievements, milestones                  | Union; earliest unlock date wins                                                                              |
| Exercises, programs, time off, challenges | By id, newest `updatedAt` wins (soft deletes are updates)                                                     |
| Settings                                  | Per section, newest `updatedAt` wins                                                                          |
| Quests                                    | Progress is recomputed from aggregates; `completed` is never undone                                           |

After a merge, the aggregate cache is rebuilt from summaries (≈ 3,000 × devices rows) and the
streak is re-folded from the earliest affected date, as a background job with a progress bar.

Properties tested with fast-check: `merge(A, B) = merge(B, A)`, `merge(A, A) = A`,
`merge(merge(A, B), B) = merge(A, B)`, and total XP, badges and best streak never decrease.

## 6. Retention and rollup

- Detailed sessions and exercise logs are kept for **12 months** by default (3–120 months or
  "forever").
- A `rollup` job (from the `maintenance` alarm) walks local dates older than the cutoff in
  ascending order, in chunks of ≤ 500 sessions (250 today, `ROLLUP_CHUNK_SESSIONS`: deleting rows and their
  index entries dominates a chunk):
  1. Verify that the summary for `(date, device)` matches a recompute from its detailed rows and
     fix it if not (self-healing).
  2. In the same transaction, delete the sessions and logs of that day, and mark the summary
     `detail: "rolled-up"`.
  3. Save the cursor. A killed service worker resumes from it.
- **Invariants (property-tested)**: heatmap, totals, personal records, badges, streak and quest
  history are identical before and after a rollup.
- What is lost: the per-break timeline of those days (exact times, per-break XP breakdown). The
  history list shows rolled-up days as day rows ("6 breaks · 18 min").
- Rollup deletions are **never propagated**: incremental backups and merges don't delete details
  on the other side.

## 7. Durability

### 7.1 Persistent storage

The welcome in the popup calls `navigator.storage.persist()` when the user continues (a Window-only API, so it
runs in a page). Settings shows `persisted()` and the `estimate()` usage, with a button to ask
again. The `unlimitedStorage` permission already protects extension data in Chromium.

### 7.2 Critical-state mirror

After every committed write unit the background writes the `critical` object (~4 KB, one
`storage.local.set`). Order: **IndexedDB commit first, mirror second**. Both carry `writeSeq`.

### 7.3 Startup consistency check

Runs in the background on start and in each page before its first render.

| IndexedDB                                      | Mirror      | Diagnosis                              | Action                                                                                                                    |
| ---------------------------------------------- | ----------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `writeSeq` = mirror                            | Same device | Healthy                                | —                                                                                                                         |
| `writeSeq` > mirror, or no mirror              | —           | Killed between commit and mirror write | Refresh the mirror                                                                                                        |
| Empty                                          | Absent      | Fresh install                          | Onboarding, with "restore from a backup" and, if sync data exists, "welcome back"                                         |
| Empty                                          | Present     | **Eviction / data loss**               | Restore critical state, start a new device epoch (§7.5), banner: "import your latest backup to recover your full history" |
| `writeSeq` < mirror (or = from another device) | Present     | Partial loss                           | Merge the mirror into aggregates (never decrease), new epoch if the mirror knew more about this device, same banner       |
| Fails to open / corrupted                      | —           | Broken database                        | Recovery screen; background in **safe mode**                                                                              |

In safe mode, reminders keep working from the mirrored settings, but no history is written.
A database that opens but cannot be written to during setup is treated the same way.

Restores are idempotent: `writeSeq` carries on from the mirror's value, counters take the
maximum, badges and milestones are unions, so a worker killed in the middle of a restore simply
redoes it. The diagnosis lives in `core/durability/consistency.ts`, the merge plan in
`core/durability/restore.ts`, and the scenarios are tested end to end against a fake IndexedDB in
`background/app.test.ts`.

### 7.4 Recovery screen

Never a blank app. Every page runs the check before its first render (`ui/health.ts`: the
background's `app.status`, then the page's own read connection). If the database cannot be used,
the page shows the recovery screen instead (`ui/recovery/`, loaded on demand). In order:

1. **Rescue export**: read what is still readable, table by table, into a
   `deskercise-rescue-<date>.json` file (`{ format: "deskercise-rescue", version: 1, tables,
   unreadable }`). Settings › Backups imports it like a backup, row by row (JSON_FORMAT §5).
2. **Repair**: `recovery.resetDatabase` deletes the database and runs the startup check again.
   With a mirror, the essentials (level, XP, streak, badges, settings) come back at once ("Repair
   and restore your progress"); without one, the app starts again with the built-in content.
   Double confirmation: a button, then a checkbox and a destructive button.
3. **Copy diagnostic info**: version, browser name and major version, diagnosis, error name,
   persistence and usage rounded to MB. No messages (they may contain paths), no personal data.
4. **Import a backup file**: once repaired, the page opens Settings › Backups, where the rescue
   file or the latest backup is merged (or replaces everything). Importing needs a working
   database, so it comes after the repair rather than on this screen.

After a restore, pages show a notice once ("Your progress was restored"), stored as
`meta.recoveryNotice` until dismissed.

If the database is deleted while the background runs (an eviction, a reset from a page), Dexie's
`versionchange` event clears the background's readiness, and the next command runs the startup
check again. Both paths are covered by end-to-end tests (`tests/e2e/recovery.spec.ts`).

### 7.5 Device epochs

When the local history is lost, a new `deviceId` is minted. The old device's counters stay in
`aggregates.carryOver`, frozen. If the lost history is re-imported later from a backup, it belongs
to the old id, and `max(local, carryOver)` per device prevents double counting.

## 8. Counters across devices

- **XP, breaks, active time**: one grow-only counter per device (a G-counter CRDT). The displayed
  total is `Σ_device max(localValue[d], carryOver[d])`.
- **Badges, milestones**: grow-only sets (union).
- **Streak**: derived from active days, so merging means uniting active days and re-folding.
  The mirror keeps a 120-day activity bitmap so a fresh install can rebuild a recent streak. For
  longer streaks, the checkpoint with the later `evaluatedThrough` wins (tie → higher `current`).
- **Known limitation**: if two devices that don't sync both earn the same fact bonus (for example
  the daily goal on the same day), merging their backups deduplicates the event, but counters that
  were already synced keep the higher value. The total never decreases, so it can be a few XP
  generous. Documented and accepted.

## 9. Optional browser sync (opt-in, phase 2)

- Off by default. Settings explains that it needs browser sign-in and sync, and that only the
  critical state syncs (history moves through backups).
- Items: `c.progress`, `c.streak`, `c.badges`, `c.settings.<section>`, `c.meta`. Budget ≤ 30 KB of
  the 100 KB quota; each item ≤ 7 KB (8 KB quota minus margin, measured before writing). More
  than 16 devices → the smallest counters fold into an `others` entry (still monotonic).
- Writes are throttled: a dirty flag plus the `sync-flush` alarm, so at most about one write per
  minute (quotas: 120 per minute, 1,800 per hour).
- Quota or rate errors → retry with backoff by alarm; repeated failure → non-blocking warning in
  Settings. Local data is never affected.
- `storage.onChanged` (sync area) → merge with the CRDT rules above; settings sections are
  last-writer-wins.
- Turning sync on with existing data on both sides merges both ways; nothing is overwritten.

## 10. Performance budgets

| Operation                                                          | Budget   | Measured in                                                      |
| ------------------------------------------------------------------ | -------- | ---------------------------------------------------------------- |
| Popup ready (data + first render)                                  | < 200 ms | E2E `performance.mark` (nightly); data model < 50 ms on every PR |
| Options main views ready (dashboard, stats, history, achievements) | < 200 ms | E2E (nightly); data models < 100 ms on every PR                  |
| `session.complete` write unit                                      | < 50 ms  | Perf tests, every PR                                             |
| Stats (year heatmap, totals, records, zone breakdown)              | < 100 ms | Perf tests, every PR                                             |
| History page (50 rows)                                             | < 50 ms  | Perf tests, every PR                                             |
| Rollup chunk                                                       | < 200 ms | Perf tests, every PR                                             |
| Full backup file, gzipped (steady state)                           | < 10 s   | Perf tests, every PR                                             |

- Dataset: `pnpm gen:dataset --profile power --years 10 --devices 2 --seed 42` (deterministic).
  - **Steady state** (12 months of detail + 10 years of summaries): seeded directly, used on every PR.
  - **Pre-rollup** (~700k rows): nightly (`nightly-perf.yml`, `PERF_DATASET=pre-rollup`), merged
    through the backup import commands like a restored backup (about 140 batches, ~30 s on a
    laptop); the rollup job runs to the end, then the budgets are measured again.
  - The steady-state run keeps 24 months of detail so the rollup chunk has work to measure.
  - Stats, history and options views come in phase 2: until then their budgets measure the
    queries they will run (a year of summaries + totals, the 50 latest sessions).
- Method: real Chromium IndexedDB through Vitest browser mode; 3 warm-up runs + 15 measured
  runs; p50 must be under budget, p95 is reported. Budgets live in `tests/perf/budgets.json`.
  GitHub runners are roughly mid-range-laptop class; a `PERF_BUDGET_FACTOR` exists for slower
  runners but changing it requires a documented reason in the PR.

## 11. Automatic backups

- Default: **on, weekly**, keep the last **5** files, gzip on. Onboarding explains it and lets the
  user turn it off; Settings › Backups offers every day / week / 2 weeks / month and 3–20 files.
- The `backup` alarm checks every hour (`background/auto-backup.ts`, rules in
  `core/backup/auto.ts`). A backup is due when automatic backups are on, some history exists, and
  the latest backup of any kind (a manual one counts) is at least the interval old. It is written
  only while the user is at the computer (idle state `active` within 5 minutes), so a download
  never pops up on a locked screen.
- The background writes a full backup with the options page's writer (`db/read/backup.ts` on its
  own read-only connection, `CompressionStream`) and saves it with
  `downloads.download({ filename: "Deskercise/deskercise-backup-2026-12-15.deskercise.json.gz",
  saveAs: false, conflictAction: "uniquify" })`, then waits for the download to complete.
- Chromium service workers have no `URL.createObjectURL`, so the file goes through a `data:` URL
  (base64). The spike (Chromium, December 2026) saved files up to 9 MB (a 12 MB URL) byte for
  byte in under 250 ms; a ten-year power history is about 4 MB. Firefox's background page uses a
  blob URL. No `offscreen` permission (D12).
- Then, in one write unit: `lastBackupAt` (and the "First backup" badge), and the list of
  automatic files (`meta.autoBackups`: download id and date). The files beyond N, oldest first,
  are deleted with `downloads.removeFile` + `downloads.erase`: only files the extension saved;
  errors from moved or deleted files are ignored. Manual backups are never deleted.
- A failure is stored (`meta.autoBackupFailedAt`): Settings says so, and the next try waits
  6 hours. The next success clears it.
- Settings shows "Last backup: 3 days ago". If automatic backups are off, a banner on the options
  pages offers "Turn them on", "Not now" (asks again in a week) or "Don't remind me again"
  (`meta.backupReminder`).

## 12. Migrations

- Dexie `version(n).upgrade()` is used only for cheap structural changes (new table, new index,
  small reshapes), because it runs inside the `versionchange` transaction.
- Heavy data migrations register a `migration:<n>` job processed in chunks with a cursor; rows
  carry a `rowVersion` and readers accept both shapes until the job is done.
- Every page handles `versionchange` (close the connection, reload) and `blocked` ("Deskercise is
  updating, close its other tabs", then retry). The background closes and reopens lazily.
- New data is written before old data is deleted, always.
- Settings, rules and exchange files have their own version numbers and pure, tested migrations
  in `core`.
