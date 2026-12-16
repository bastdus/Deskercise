# Deskercise — Architecture

> **Status: validated design (2026-12-15), living document.** Decisions and their trade-offs are
> logged in [DECISIONS](DECISIONS.md).
>
> Companion documents: [DATA_MODEL](DATA_MODEL.md) · [STORAGE](STORAGE.md) ·
> [JSON_FORMAT](JSON_FORMAT.md) · [GAMIFICATION](GAMIFICATION.md) · [ROADMAP](ROADMAP.md) ·
> [DECISIONS](DECISIONS.md) · [PRIVACY](PRIVACY.md)

## 1. Principles

| Principle                   | What it means in the code                                                                                                                                       |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Local-first, no backend** | The extension makes **zero network requests**. No accounts, no analytics, no remote config.                                                                     |
| **Single writer**           | Only the background context writes to IndexedDB, through a typed command API. Pages read directly.                                                              |
| **Pure core**               | All business rules live in `src/core/`: plain TypeScript, no browser API, no DOM, no Dexie, no React. Time is injected (`Clock`).                               |
| **Content is data**         | Seed exercises, programs, achievements, quests, events, level titles, cosmetics, rules and translations are JSON files validated against the Zod schemas in CI. |
| **Durability first**        | Every write updates a small critical-state mirror; history is aggregated as it is written; rollups never change what the user sees.                             |
| **Text only**               | No media anywhere in data or exchange files. The only visuals are the UI, the code-drawn mascot, the store icons and share cards rendered on the fly.           |
| **Ethical engagement**      | No guilt, no punishment, no dark patterns. Pausing is always safe.                                                                                              |

## 2. Runtime contexts

```
 ┌──────────────────────── Extension pages (React 19) ────────────────────────┐
 │  popup ("the app", welcome)   options (same app in a tab)   session, share  │
 │    │  read-only Dexie + useLiveQuery          │  commands (typed RPC)       │
 └────┼──────────────────────────────────────────┼─────────────────────────────┘
      │ reads                                    │ runtime.sendMessage
      ▼                                          ▼
 ┌──────────────┐  single writer   ┌───────────────────────────────────────────┐
 │  IndexedDB   │◄─────────────────│ background (MV3 service worker on Chromium,│
 │   (Dexie)    │  short tx        │ event page on Firefox)                     │
 └──────────────┘                  │  • command handlers → core → write units   │
                                   │  • alarms: reminder, tick, maintenance…    │
 ┌──────────────────────────┐      │  • notifications, idle, toolbar badge      │
 │ storage.local  (mirror,  │◄─────│  • critical-state mirror (+ opt-in sync)   │
 │ scheduler runtime state) │      │  • resumable jobs (rollup, migrations,     │
 ├──────────────────────────┤      │    imports, recomputes)                    │
 │ storage.sync (opt-in)    │◄─────│  • automatic backups → Downloads/Deskercise│
 └──────────────────────────┘      └───────────────────────────────────────────┘
```

| Context           | Role                                                                                                                                                                                                                                                                    | DB access    |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `background`      | Single writer, scheduler, notifications, idle detection, toolbar badge, mirror, backups, jobs                                                                                                                                                                           | read + write |
| `popup` (the app) | The welcome after a fresh install (D68), then the whole app in 400 × 600 (D63): Home (start the program, next reminder, pause / discreet, program choice), Programs, Exercises, Share, Profile (today's ring, level, mascot, streaks, lifetime counters, D69), Settings | read-only    |
| `options`         | The same screens (`ui/app/AppShell.tsx`) in a tab: file imports, "replace everything", and people who prefer a full page                                                                                                                                                | read-only    |
| `session`         | Guided break: timer, steps, done / skip / snooze, completion screen                                                                                                                                                                                                     | read-only    |
| Recovery screen   | Rendered by any page when the DB check fails (see STORAGE §7)                                                                                                                                                                                                           | via commands |

**Read path.** Pages open Dexie through a read-only facade (only `get`/`where`/`toArray`/… are
exposed) and use `useLiveQuery`. Dexie notifies other same-origin contexts when a transaction
commits, so the popup updates live when the background writes. This is verified in increment 3;
the background also broadcasts a `db/changed` event with the touched tables as a fallback.

**Write path.** Every mutation is a **command** (`runtime.sendMessage`), validated with Zod in the
background, executed as one short Dexie transaction (a _write unit_), then mirrored to
`storage.local`. Write repositories can only be imported from `src/background/` (lint-enforced).

## 3. Layers and dependency rules

```
src/
  core/         pure TS. Allowed deps: zod, the global Temporal. Nothing else.
  db/           names.ts (database and table names, no runtime deps) ·
                read/ — page reads on plain IndexedDB (no Dexie, keeps the popup small) ·
                schema, meta, aggregates, write/ — Dexie, background only: write units,
                the background's own reads, job runners
  platform/     thin adapters over browser APIs, each with an interface + in-memory fake
  messaging/    command contract (Zod) + typed client (pages) / server (background)
  background/   composition root of the background: handlers, reminders, jobs, mirror
  i18n/         i18next setup shared by pages and the background (language bundles load on demand)
  ui/           shared React: shadcn components, hooks, theme, preferences, mascot, charts, share composer
  entrypoints/  WXT entrypoints, thin shells that mount ui/ or start background/
```

| May import →                 |   core    | db/read | db/write |      platform      | messaging  | ui  | background |
| ---------------------------- | :-------: | :-----: | :------: | :----------------: | :--------: | :-: | :--------: |
| `core`                       |     ✓     |         |          |                    |            |     |            |
| `db`                         |     ✓     |    ✓    |    ✓     |                    |            |     |            |
| `platform`                   | ✓ (types) |         |          |         ✓          |            |     |            |
| `messaging`                  |     ✓     |         |          |                    |     ✓      |     |            |
| `background`                 |     ✓     |    ✓    |    ✓     |         ✓          |     ✓      |     |     ✓      |
| `ui` / `entrypoints` (pages) |     ✓     |    ✓    |    ✗     | ✓ (page-safe only) | ✓ (client) |  ✓  |     ✗      |

Enforced twice: Biome `noRestrictedImports` overrides per folder (fast feedback in the editor) and
a `dependency-cruiser` rule set run in CI (`pnpm check:arch`).

## 4. Folder structure

```
deskercise/
├── .devcontainer/devcontainer.json        # Node + pnpm + Playwright browsers
├── .github/
│   ├── workflows/  ci.yml · release-please.yml · pages.yml · nightly-perf.yml · labels.yml
│   ├── ISSUE_TEMPLATE/  bug_report.yml · feature_request.yml · new_exercise.yml
│   │                    · new_translation.yml · config.yml
│   ├── PULL_REQUEST_TEMPLATE.md
│   ├── labels.yml                          # good first issue, help wanted, content, i18n, a11y…
│   └── dependabot.yml
├── data/                                   # community content, plain JSON, validated in CI
│   ├── exercises/<slug>.json               # one "exercise" envelope per file (same format as shares)
│   ├── programs/<slug>.json                # one "program" envelope per file (steps → data/exercises)
│   ├── achievements/<group>.json
│   ├── quests/daily.json · weekly.json
│   ├── events/<yyyy>-<slug>.json           # seasonal events (quests, badges, cosmetics)
│   ├── levels.json · cosmetics.json
│   └── rules/gamification.json · scheduler.json
├── locales/  en · fr · es · it · de · pt (.json)   # UI strings (i18next JSON v4)
├── schemas/v1/*.schema.json                # GENERATED from Zod, committed, published on Pages
├── docs/   ARCHITECTURE · DATA_MODEL · STORAGE · JSON_FORMAT · GAMIFICATION · ROADMAP
│           · PRIVACY · CONTENT_GUIDE (how to contribute an exercise/program/translation)
├── site/                                   # GitHub Pages: landing, privacy policy, format docs
├── scripts/
│   ├── gen-schemas.ts                      # Zod → JSON Schema
│   ├── validate-data.ts                    # data/** against schemas + cross-file checks
│   ├── check-locales.ts                    # missing keys, placeholder mismatches
│   ├── gen-dataset.ts                      # synthetic N-year power-user dataset
│   ├── new-content.ts                      # `pnpm data:new exercise "Name"` → file with fresh UUIDv7
│   ├── check-licenses.ts                   # production dependencies use permissive licences
│   ├── lib/                                # pure helpers for the scripts (tested)
│   └── gen-icons.ts                        # store PNG icons from the SVG source (via Playwright's Chromium)
├── src/
│   ├── core/
│   │   ├── time/          clock.ts · instant.ts · local-date.ts · temporal.ts
│   │   ├── ids/           uuid.ts (UUIDv7 from the clock)
│   │   ├── i18n/          languages.ts · content.ts (localised texts of exercises and programs)
│   │   ├── schemas/       zod (jitless) · primitives · text · library · settings · history · summary
│   │   │                  · critical-state · rules · envelope (all file types) · content (built-ins)
│   │   ├── scheduler/     next-reminder.ts · decide.ts · pick-program.ts
│   │   ├── session/       outcome.ts · xp.ts
│   │   ├── gamification/  levels · streak · bonuses · metrics · achievements · quests
│   │   │                  · rng · cosmetics · events
│   │   ├── aggregates/    daily-summary.ts · totals.ts · records.ts · rollup.ts
│   │   ├── exchange/      filenames · unknown-fields · codec · migrations/ · media-guard · limits
│   │   │                  · import-plan · merge
│   │   ├── durability/    critical-state.ts · consistency.ts · crdt.ts
│   │   ├── backup/        encode (rows → backup rows) · read (file → rows) · merge (rules) · batches
│   │   ├── stats/         heatmap.ts · overview.ts · history.ts
│   │   ├── share/         moments.ts · layout.ts · intents.ts (phrasings are locale strings)
│   │   └── mascot/        stage.ts · mood.ts · svg-tree.ts
│   ├── db/                names.ts · schema.ts · meta.ts · aggregates.ts · read/ (store, settings, backup…)
│   │                      · write/ (unit, initialize, seed, settings, restore, reset, probe…) · jobs/
│   ├── messaging/         contract.ts · client.ts · server.ts
│   ├── platform/          alarms · notifications · idle · storage · downloads · action · tabs
│   │                      · windows · clipboard · web-share · canvas · persist · files · fakes/
│   ├── background/        index.ts · app.ts (startup check, commands) · builtins.ts · reminders.ts
│   │                      · backup-import.ts (merge a backup batch by batch) · auto-backup.ts
│   │                      · maintenance.ts
│   │                      · day-rollover.ts
│   │                      · toolbar.ts · mirror.ts · jobs.ts
│   ├── i18n/              index.ts (createI18n, setLanguage) · i18next.d.ts (typed keys)
│   ├── ui/                components/ui (shadcn) · components/ · hooks/ · theme/ · preferences
│   │                      · router.ts · app/ (AppShell: the tabs, shared by popup and options)
│   │                      · home/ · profile/ · library/ · exchange/ · settings/ · onboarding/ · share/ · backup/
│   └── entrypoints/
│       ├── background.ts
│       ├── popup/         index.html · main.tsx (the app, D63)
│       ├── options/       index.html · main.tsx (the same app in a tab)
│       ├── session/       index.html · main.tsx
│       └── share/         index.html · main.tsx ("Today's wins" composer, shown in the session window)
├── tests/   e2e/ · perf/ · fixtures/
├── assets/icon.svg                         # source of the store icons
├── public/icon/16.png … 128.png            # generated; the only image files in the repo
├── wxt.config.ts · biome.json · tsconfig.json · vitest.config.ts · vitest.perf.config.ts
├── playwright.config.ts · .dependency-cruiser.cjs · commitlint.config.ts
├── release-please-config.json · .release-please-manifest.json · .nvmrc
└── README.md · LICENSE · CONTRIBUTING.md · CODE_OF_CONDUCT.md · SECURITY.md · CHANGELOG.md
```

## 5. Time and the injected clock

```ts
export interface Clock {
  now(): number; // epoch milliseconds
  timeZone(): string; // IANA zone, e.g. "Europe/Paris"
}
```

- Production uses `systemClock`; tests use `manualClock` (`set`, `advance`, `setTimeZone`).
  Every core function takes `now`/`tz` (or a `Clock`) as a parameter: no hidden `Date.now()`.
  Biome bans `Date.now()` and `new Date()` without arguments in `src/core`.
- Calendar logic uses **Temporal** (native in Chrome/Edge ≥ 144 and Firefox ≥ 139).
  `temporal-polyfill` is used only by the Node test runner.
- Every history record stores its `localDate` (`YYYY-MM-DD`) and `tz` at the time it happened.
  History is never re-bucketed when the user travels or DST changes.
- Wall-clock settings (`09:00`) are resolved with `ZonedDateTime` and
  `disambiguation: "compatible"`: in a DST gap the time moves forward, in an overlap the earlier
  instant wins.
- Monotonic guards: `lastSeenNow` is persisted. A backwards jump of more than 5 minutes is logged
  and never re-evaluates a day that was already evaluated (streaks, quests).

## 6. Background (service worker) design

Rules every contributor must follow:

1. **No state that matters lives in memory.** In-memory caches must be rebuildable.
2. Listeners are registered synchronously at the top level of `background.ts`.
3. Every handler is **idempotent**.
4. Alarms are re-armed on `runtime.onInstalled`, `runtime.onStartup` and on every `tick`.
5. Long work (rollup, migrations, big imports, recomputes) is a **resumable job**: a row in the
   `jobs` table with a cursor, processed in chunks of ≤ 200 ms, cursor saved after each chunk.
6. `setTimeout`/`setInterval` are banned in `src/background` (lint rule) except for sub-second UI
   debounce that is safe to lose.

| Alarm         | Schedule                                                              | Work                                                                                                              |
| ------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `reminder`    | one-shot at the next due time (recomputed after every relevant event) | decide → idle check → create pending session → notify                                                             |
| `tick`        | every 5 min                                                           | day rollover (streak evaluation, quest rotation, end-of-day recap flag), re-arm `reminder`, refresh toolbar badge |
| `maintenance` | every 6 h + 1 min after startup                                       | rollup chunks, pending jobs, integrity check                                                                      |
| `backup`      | every hour, first run 2 min after start                               | automatic backup if due and the user is active, delete files beyond the last N                                    |
| `sync-flush`  | 1 min after a dirty mark (phase 2)                                    | push critical state to `storage.sync` within quotas                                                               |

### Reminder pipeline

1. `reminder` fires → `decide(now, settings, runtimeState)` (pure) returns
   `notify | skip(outside-hours | lunch | paused | vacation | time-off | cap-reached | idle)` and
   the next due time.
2. **Idle**: `idle.queryState(threshold)`; if `idle` or `locked`, nothing is recorded (it is not a
   missed reminder) and the next reminder is scheduled one interval after `idle.onStateChanged →
   active`.
3. **Notify**: insert a `sessions` row `{ status: "pending", trigger: "reminder", remindedAt }`.
   A previous unanswered pending session becomes `missed`. The notification id is the session id.
   Chromium shows **Start** and **Snooze** buttons; Firefox (no buttons) opens the session page on
   click, where snooze is available.
4. **Next reminder** (`core/schedule/next-reminder.ts`) = one interval after the latest of the
   last reminder, the last break's end, and the browser start or return from idle; also at least
   one interval into each working segment (morning, afternoon). The interval is not a setting: it
   fits the sessions a day (`goal.dailyBreaks`) into the work hours (`reminderInterval`: the
   working minutes divided by sessions + 1, rounded down to 5 min, 15 min–4 h; D76). It skips lunch, days off,
   "pause for today" and days whose cap is reached. A snoozed reminder comes back at the end of the
   snooze, as the same pending session. Scheduler state (`RuntimeState`) lives in `storage.local`
   under `runtime`; the logic is in `background/reminders.ts`, the browser calls behind
   `platform/reminders.ts`.
5. The session page opens in a focused popup window (`windows.create({ type: "popup" })`,
   configurable to "tab").
6. **Tick** closes what was left open: a pending session from an earlier day becomes `missed`, a
   break in progress for over 2 hours becomes `abandoned` (or `partial` if half was done).

## 7. Command API (messaging)

```ts
// request                                   // response
{ cmd: "session.complete", opId, payload }   { ok: true, result } | { ok: false, error: { code, messageKey, details? } }
```

| Group      | Commands                                                                                                                                                                          |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| settings   | `settings.update` (partial, per section; an empty text clears an optional text field)                                                                                             |
| library    | `exercise.save` · `exercise.delete` · `program.save` · `program.delete` (refused for the current program) · `program.select` (duplicating opens the editor on a copy, then saves) |
| session    | `session.start` · `session.complete` · `session.skip` · `session.snooze` · `session.abandon`                                                                                      |
| schedule   | `schedule.pauseToday` · `schedule.resume` · `schedule.discreetFor`                                                                                                                |
| exchange   | `exchange.import` (file text + choices; the background parses and plans again) · `exchange.recordExport` · `share.recorded` (a card was shared: "First share")                    |
| backup     | `backup.recorded` (a page saved a backup file: `lastBackupAt`, "First backup")                                                                                                    |
| dev        | `dev.remindNow`: development and E2E builds only (`wxt build --mode e2e`), refused in release builds                                                                              |
| quests     | `quest.reroll`                                                                                                                                                                    |
| durability | `recovery.restoreFromMirror` · `import.begin` / `import.batch` / `import.commit` / `import.cancel` (merge a backup, batch by batch) · `backup.recorded` · `backup.reminder`       |

- Payloads are validated with the same Zod schemas as the data model.
- `session.complete` is idempotent by `sessionId`: completing twice returns the stored result,
  XP is never counted twice.
- Other commands carry an `opId` (UUID); the last 200 `opId`s and their results are kept in `meta`
  so a retried message is a no-op.

## 8. UI

- React 19, Tailwind CSS 4, shadcn/ui (Radix primitives), lucide icons. Design tokens as CSS
  variables; light / dark / system themes.
- Routing: a tiny typed hash router in `ui/router.ts` (no dependency needed for ~12 routes).
  Options tabs, in order: Home `#/` (pick the program reminders use), Programs `#/programs`
  (editor `#/programs/<id|new>[?copy=<id>]`), Exercises `#/exercises` (editor
  `#/exercises/<id|new>[?copy=<id>]`), Share `#/share[?program=<id>|?exercise=<id>]`, Settings
  `#/settings`. Unknown or malformed hashes fall back to Home. Only Home is in the initial
  bundle; the other screens load on first visit.
- Share files: the share screen parses and plans an import in the page to show a preview (status
  and allowed actions per item, unknown fields, problems naming the item and field), then sends
  the file text and the choices to `exchange.import`; the background parses and plans again and
  writes everything in one unit. Export runs in the page and offers download or copy. This screen
  is the only page chunk that carries Zod; the native file button is hidden behind a translated
  label so the picker never shows the system's language.
- Library editing: editors show the texts of the displayed language and save them back there
  (D28). Forms use native controls with HTML limits taken from `core/schemas/vocabulary.ts`
  (Zod-free), and the background validates every draft again with the schemas. Steps are
  reordered with up/down buttons that keep keyboard focus on the moved step; deletions ask for a
  second click instead of a browser dialog.
- **i18n**: the interface is available in **English, French, Spanish, Italian, German and
  Portuguese** (`SUPPORTED_LANGUAGES` in `src/core/i18n/languages.ts`). Code, comments and docs
  stay in English. i18next + react-i18next with JSON files in `locales/` (English is the
  reference; each page loads only the language it shows, with no fallback, D64); translation keys are type-checked against `locales/en.json`.
  English is bundled, other languages are separate chunks loaded on demand. The language follows
  the browser by default and can be overridden in Settings; pages cache the choice in
  `localStorage` so the first paint never flashes the wrong theme or language. The background uses
  the same `src/i18n` setup for notification text. Manifest strings (name, description) live in
  `public/_locales/*/messages.json` (`pt` maps to `pt_BR` and `pt_PT`). `pnpm check:locales`
  reports missing keys, unknown keys and placeholder mismatches. Core code never contains
  user-facing strings: it returns message keys + params. Built-in content (exercise names and
  instructions, level titles, badges, quests) carries its own translations for the same six
  languages in `data/`.
- **Accessibility (WCAG AA)**: Radix primitives, visible focus, every control labelled, colour is
  never the only signal, `aria-live="polite"` for step changes and timer milestones (not every
  second), session shortcuts (Space pause/resume, Enter done, S skip, Esc close),
  `prefers-reduced-motion` honoured plus a manual override, axe scans in E2E.
- **Performance**: popup JS budget ≤ 120 KB gzip, checked in CI by `pnpm check:bundle`; it
  covers Home, and every other tab of the app is lazy-loaded on first visit. Pages read IndexedDB through a
  small plain-IndexedDB store (`db/read/store.ts`) and never bundle Dexie (~33 KB gzip), which
  only the background uses (lint rule `pages-read-without-dexie`). After each committed write unit
  the background posts `{ tables, writeSeq }` on the `deskercise:db-changes` BroadcastChannel and
  `useDbQuery` re-reads. Pages open the existing database without upgrading it and reload on
  `versionchange`.

## 9. Sharing pipeline

1. `core/share/moments.ts` builds a `ShareMoment` from aggregates: today's wins, level-up, new
   badge, streak milestone (7, 30, 100, 365…), weekly recap, challenge completed.
2. `core/share/layout.ts` is pure: `(moment, format, theme, options, strings) → DrawOp[]`
   (rects, rounded rects, fitted text, progress ring, mascot SVG, confetti dots). Snapshot-tested.
3. `platform/canvas.ts` executes the ops on a canvas and returns a PNG `Blob`. **Never stored.**
4. The mascot comes from the same pure SVG tree as the UI (`core/mascot/svg-tree.ts`), serialised
   to an SVG string and drawn with `drawImage`.

Formats: square 1080×1080, story 1080×1920, landscape 1200×627. Card themes are cosmetics.

Targets, in order of preference:

| Target             | How                                                                                                                                                                                                                                                  |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native share sheet | `navigator.canShare({ files })` → `navigator.share({ files, text })`                                                                                                                                                                                 |
| Copy image         | `navigator.clipboard.write([new ClipboardItem({ "image/png": blob })])`                                                                                                                                                                              |
| Download PNG       | `<a download>` from the page (Instagram: "download for story" uses the story format)                                                                                                                                                                 |
| Intents            | LinkedIn, X, Bluesky, Threads, Facebook, WhatsApp, Reddit, Mastodon (user's instance) opened with `tabs.create`. Intents cannot attach images, so the flow is "image copied → paste it in your post". URL templates live in `core/share/intents.ts`. |

Text: localized templates per moment (several variants each), editable before sharing, always
containing `#Deskercise` and the project link. The preview is always shown; every stat can be
toggled; the nickname is off by default. Nothing is ever shared automatically.

## 10. Permissions

| Permission         | Why                                                                           |
| ------------------ | ----------------------------------------------------------------------------- |
| `storage`          | Critical-state mirror, scheduler runtime state, optional browser sync         |
| `unlimitedStorage` | Years of history in IndexedDB without quota errors                            |
| `alarms`           | Reminders and background jobs that survive the service worker being stopped   |
| `notifications`    | Break reminders                                                               |
| `idle`             | Skip reminders when you are away or your screen is locked                     |
| `downloads`        | Automatic backups into `Downloads/Deskercise/`, keeping only the last N files |

- `clipboardWrite` is **not requested**: every copy is user-initiated from an extension page.
  It will be added only if a target browser turns out to require it.
- `offscreen` is **not requested**: the phase-2 spike showed that `data:` URL downloads work for
  backups far larger than a ten-year history (see DECISIONS, D12).
- No host permissions, no content scripts, no `externally_connectable`, no remote code.
- CSP: MV3 default (`script-src 'self'; object-src 'self'`), no `unsafe-eval`. Zod is configured
  with `z.config({ jitless: true })` so it never tries `new Function`.

## 11. Security

- Every imported file is untrusted: size caps **before** parsing, streamed decompression with a
  byte cap (zip-bomb safe), `JSON.parse` of backups inside a Web Worker, strict Zod validation,
  text normalisation, media guard, human-readable errors (see JSON_FORMAT §8).
- Imported text is never rendered as HTML: React escaping only; `dangerouslySetInnerHTML` is a
  lint error. The only SVG rendered is the app's own generated tree.
- Supply chain: committed lockfile, Dependabot, `pnpm audit` and a licence allowlist check
  (`pnpm licenses list --prod`: MIT, Apache-2.0, BSD, ISC only) in CI, GitHub Actions pinned by
  SHA, release artifacts with build provenance.

## 12. Testing strategy

| Level          | Tool                                                              | Scope                                                                                                                             |
| -------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Unit           | Vitest (Node) + `manualClock`                                     | All of `core`: scheduler, XP, levels, week streak, bonuses, quests, achievements, codec, migrations, merges, mirror, share layout |
| Property       | fast-check                                                        | Merge is commutative and idempotent, rollup invariance                                                                            |
| DB integration | Vitest + fake-indexeddb                                           | Write units, aggregate consistency, idempotency, migrations, jobs resuming after a simulated kill                                 |
| Performance    | Vitest browser mode (Chromium via Playwright), **real IndexedDB** | Budgets on the synthetic 10-year dataset (STORAGE §10)                                                                            |
| E2E            | Playwright with the built extension (Chromium)                    | Onboarding, reminder → session → XP, import/export, share card, recovery screen, axe scans                                        |
| Firefox        | `web-ext lint` + build smoke test                                 | Manifest and API compatibility                                                                                                    |

Coverage threshold: 80 % lines and branches on `src/core` (enforced by Vitest).

## 13. Tooling, CI and releases

- pnpm 10, Node ≥ 22.12 (`.nvmrc` → 24 LTS). One-command setup: `pnpm i && pnpm dev`.
- Scripts: `dev`, `dev:firefox`, `build`, `zip` (Chrome, Edge, Firefox + sources zip for AMO),
  `check` (lint + typecheck + arch + data + locales), `test`, `test:coverage`, `test:perf`,
  `e2e`, `gen:schemas`, `gen:dataset`, `data:new`.
- Biome (lint + format), TypeScript 7 (`tsc --noEmit`, strict), dependency-cruiser, Husky +
  lint-staged + commitlint (Conventional Commits). TypeScript 7.0 has no JavaScript API, so
  dependency-cruiser parses sources with swc.
- GitHub Actions:
  - `ci.yml` (PR + main): install → check → unit/integration tests with coverage → data
    validation → generated schemas up to date (`git diff --exit-code schemas/`) → build
    Chrome/Edge/Firefox → zip artifacts → E2E → perf budgets.
  - `nightly-perf.yml`: full 10-year pre-rollup dataset, including import and rollup timings.
  - `release-please.yml`: changelog, semver tag, GitHub Release with store zips.
  - `pages.yml`: landing page, privacy policy, JSON Schemas, format docs.
- Store submission is manual at first; later `wxt submit` with store credentials stored as GitHub
  environment secrets (never in the repo).

## 14. Browser support

| Browser | Minimum   | Notes                                                                            |
| ------- | --------- | -------------------------------------------------------------------------------- |
| Chrome  | 144       | Temporal; MV3 service worker                                                     |
| Edge    | 144       | Same build as Chrome                                                             |
| Firefox | 140 (ESR) | MV3 event page; no notification buttons; blob downloads from the background page |

## 15. Tech stack and licences

| Area                   | Choice                                                                               | Licence                                   |
| ---------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------- |
| Extension framework    | WXT 0.21 (Vite)                                                                      | MIT                                       |
| UI                     | React 19.3, Tailwind CSS 4.3, shadcn/ui, Radix, lucide-react                         | MIT / MIT / MIT / MIT / ISC               |
| Data                   | Dexie 4.4 + dexie-react-hooks                                                        | Apache-2.0                                |
| Schemas                | Zod 4.6 (`z.toJSONSchema`, codecs)                                                   | MIT                                       |
| i18n                   | i18next + react-i18next                                                              | MIT                                       |
| IDs                    | uuid (v7)                                                                            | MIT                                       |
| Lists                  | @tanstack/react-virtual                                                              | MIT                                       |
| Confetti               | canvas-confetti                                                                      | ISC                                       |
| Dev: lint/format/types | Biome 2, TypeScript 7, dependency-cruiser                                            | MIT·Apache / Apache-2.0 / MIT             |
| Dev: tests             | Vitest 5 (+ browser mode), Playwright, fake-indexeddb, fast-check, temporal-polyfill | MIT / Apache-2.0 / Apache-2.0 / MIT / MIT |
| Dev: a11y, Firefox     | @axe-core/playwright, web-ext                                                        | MPL-2.0 (dev only, never bundled)         |

No charting library: the heatmap and the few bar charts are small hand-written SVG components.
Sounds are synthesised with WebAudio (no audio files).
