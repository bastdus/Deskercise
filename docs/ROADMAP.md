# Deskercise — Roadmap

> **Status: validated design (2026-12-15).** Once the repository is public, this roadmap moves
> to a GitHub Project board; this file keeps the high-level phases. Increments 1–3 are done (daily summaries are written with sessions, in increment 6). Increment 4
> (library and share files) is done too.

Every increment ends with: `pnpm check` (lint, types, architecture, data, locales), tests and
build all green, docs updated, a CHANGELOG entry through Conventional Commits.

## Phase 0 — Proposal (this document set)

Architecture, data model, storage strategy, JSON format, gamification rules, roadmap.
**Validated on 2026-12-15** (see [DECISIONS](DECISIONS.md)).

## Phase 1 — First iteration (target: v0.1.0, installable in developer mode)

| #   | Increment                                       | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Definition of done                                                                                                            |
| --- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Scaffold and open-source foundation**         | WXT + React 19 + TS strict + Tailwind 4 + shadcn/ui; Biome, `tsc`, dependency-cruiser, Vitest, Playwright skeleton; Husky + lint-staged + commitlint; CI (check, test, build, zip for Chrome/Edge/Firefox); README, LICENSE (MIT), CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, CHANGELOG, issue/PR templates, labels, Dependabot, devcontainer; i18n for the interface in 6 languages (en, fr, es, it, de, pt) with a translation checker; themes; empty popup / options / session / onboarding pages; icons | `pnpm i && pnpm dev` opens Chrome with the extension; CI green                                                                |
| 2   | **Schemas and community content**               | Primitives, text normalisation, Zod schemas for every entity, envelope and rules; `pnpm gen:schemas` (JSON Schema); `validate-data` with cross-file checks; seed library (34 exercises, 5 programs) and level titles translated into the 6 languages, rules; CONTENT_GUIDE                                                                                                                                                                                                                                | Data validated in CI; generated schemas committed and drift-checked                                                           |
| 3   | **Data layer and durability**                   | Dexie schema v1, read-only facade, write units, typed command API, daily summaries + aggregate cache, `writeSeq`, critical-state mirror, startup consistency check, recovery screen (restore from mirror, rescue export, reset), persistent-storage request + status, `versionchange`/`blocked` handling, seeding and seed updates                                                                                                                                                                        | Integration tests (idempotency, aggregates = recompute, simulated kill); E2E: wipe IndexedDB → state restored from the mirror |
| 4   | **Library and share files**                     | Exercise library (CRUD, filters: zone, discreet), programs (create, duplicate, edit, reorder with keyboard-accessible controls), export (download, copy), import (file, drag & drop, paste) with preview, per-item conflicts, media guard and limits                                                                                                                                                                                                                                                      | Round-trip and fuzz tests on the codec; E2E export → import on a fresh profile                                                |
| 5   | **Scheduler, notifications and guided session** | Onboarding (health disclaimer, language, workday, goal, programs); scheduler core (`decide`, next due, program picker); alarms, idle, notifications with buttons, snooze, pause today, day off / vacation, daily cap, "discreet for 2 h"; session page (timer, steps, rest, done / skip, keyboard shortcuts, live region, "stop if it hurts")                                                                                                                                                             | DST / time-zone / clock-change unit tests; E2E reminder → session using a dev-only clock command                              |
| 6   | **Gamification loop v1 + popup**                | XP, bonuses (quick reflex, combo, goal, perfect day), levels and titles, daily goal ring + toolbar badge, streak fold + freezes + time off + "were you away?" card, completion screen with confetti; popup (ring, next reminder, break now, snooze / pause, streak, level, mascot growth stages)                                                                                                                                                                                                          | `core` coverage ≥ 80 %; E2E: complete a break → XP, ring, streak and badge text update                                        |
| 7   | **"Today's wins" share card**                   | Today's moment, pure layout engine (3 formats, 2 themes), canvas renderer, share composer (preview, stat toggles, nickname, editable localized text), Web Share / copy image / download / intents (incl. Mastodon instance), "First share" badge                                                                                                                                                                                                                                                          | Layout snapshot tests; Playwright screenshot of each format                                                                   |
| 8   | **Synthetic dataset and performance tests**     | `pnpm gen:dataset` (profiles, years, devices, seed), rollup job (needed for the steady-state dataset), perf suite in Vitest browser mode with `budgets.json`, CI perf job, nightly workflow skeleton                                                                                                                                                                                                                                                                                                      | All budgets green in CI on the 10-year steady-state dataset                                                                   |

## Phase 2 — Durability and depth (v0.2 → v0.4)

- **Backups**: full and incremental export / import, gzip, merge or replace (with automatic safety
  backup), batched background import with progress and cancel, automatic weekly backups with
  "keep last N", gentle reminder when off, `data:` URL spike (fallback `offscreen`). Built in
  four increments:
  - **9a** Manual export: full and incremental backup files, streamed and gzipped by the options
    page, "Last backup", "First backup" badge.
  - **9b** Import (merge): Web Worker parsing with caps, preview, batched background import job
    with progress and cancel, aggregates rebuilt; rescue files accepted; the nightly perf run
    seeds through it.
  - **9c** Replace everything: safety backup first, double confirmation, clear then merge,
    finished by importing again if interrupted; the repaired recovery screen leads to the import.
  - **9d** Automatic backups: hourly `backup` alarm, `data:` URL (spike: no `offscreen`), keep
    last N, reminder banner, onboarding switch.
- **The popup is the app** (D63): no browser page to open in everyday use. Built in three
  increments:
  - **10a** The five tabs in a fixed 400 × 600 popup (tabs along the bottom), shared with the
    options page through `AppShell`; Home gathers today's summary and the program choice;
    every language loaded on demand (D64).
  - **10b** Choosing a file (share import, backup restore, and so "replace everything") opens
    the options page in a tab; editors keep a draft when the popup closes (D65); the popup saves
    files through the downloads API (D66); the share card composer moves into the popup (D67).
  - **10c** The welcome in the popup on first open, with a link to restore a backup in a tab;
    no tab opens at install (D68).
- **Optional browser sync** with the CRDT merge rules.
- **Achievements** (58 badges) and **quests** (daily, weekly, reroll).
- **Mascot** moods and animations, **cosmetics** and the appearance screen.
- **History and stats**: yearly heatmap, personal records, zone breakdown, virtualised history.
- More share moments: level-up, new badge, streak milestones.
- Nightly E2E performance run on the 700k-row pre-rollup dataset (import + rollup + budgets):
  the import and rollup part runs since 9b, the page-level E2E timings come with the views.

## Phase 3 — Community and launch (v1.0)

- `challenge` files → quests, "Challenge accepted / completed" badges, weekly recap card.
- Seasonal events system and a first event.
- GitHub Pages site: landing page, privacy policy, JSON Schemas, format documentation and
  example files.
- Store listings (Chrome Web Store, Edge Add-ons, Firefox AMO): descriptions, screenshots,
  permission justifications, privacy answers.
- Full accessibility audit (keyboard, screen readers on NVDA / VoiceOver, contrast).
- Translation workflow for new languages (guide + optional hosted tool such as Weblate).
- Automated store submission from release-please releases.

## Later (ideas, not commitments)

Holiday calendars per country (as data), more languages, more seasonal events, programs by
contributors featured on the site, optional "focus" integration (no reminders during calendar
events is out of reach without host permissions, so probably manual only).

## Appendix — Seed content draft (increment 2)

All exercises are low impact, need no equipment beyond office furniture, and include a "stop if it
hurts" line. Neck exercises avoid full backward rolls. Values are starting points for review.

|   # | Exercise                             | Zone         | Measure          | Discreet | Position | Difficulty |
| --: | ------------------------------------ | ------------ | ---------------- | :------: | -------- | :--------: |
|   1 | Neck side tilt                       | neck         | 20 s per side    |    ✓     | seated   |    easy    |
|   2 | Chin tucks                           | neck         | 10 reps          |    ✓     | seated   |    easy    |
|   3 | Gentle neck turns                    | neck         | 8 reps per side  |    ✓     | seated   |    easy    |
|   4 | Shoulder rolls                       | shoulders    | 10 reps          |    ✓     | either   |    easy    |
|   5 | Cross-body shoulder stretch          | shoulders    | 20 s per side    |    ✓     | either   |    easy    |
|   6 | Shoulder-blade squeeze               | upper-back   | 10 reps          |    ✓     | seated   |    easy    |
|   7 | Seated spinal twist                  | upper-back   | 20 s per side    |    ✓     | seated   |    easy    |
|   8 | Chest opener                         | chest        | 20 s             |          | standing |    easy    |
|   9 | Desk push-ups (incline)              | chest        | 10 reps          |          | standing |   medium   |
|  10 | Overhead triceps stretch             | arms         | 20 s per side    |          | either   |    easy    |
|  11 | Wrist flexor stretch                 | wrists-hands | 20 s per side    |    ✓     | either   |    easy    |
|  12 | Wrist circles                        | wrists-hands | 10 reps          |    ✓     | either   |    easy    |
|  13 | Finger spreads and fists             | wrists-hands | 10 reps          |    ✓     | seated   |    easy    |
|  14 | Seated marching                      | core         | 20 reps          |    ✓     | seated   |    easy    |
|  15 | Seated core brace                    | core         | 30 s             |    ✓     | seated   |   medium   |
|  16 | Standing side bend                   | core         | 8 reps per side  |          | standing |    easy    |
|  17 | Seated cat-cow                       | lower-back   | 8 reps           |          | seated   |    easy    |
|  18 | Seated forward fold                  | lower-back   | 20 s             |          | seated   |    easy    |
|  19 | Seated figure-four stretch           | hips         | 30 s per side    |    ✓     | seated   |    easy    |
|  20 | Standing hip circles                 | hips         | 10 reps          |          | standing |    easy    |
|  21 | Seated glute squeeze                 | hips         | 10 reps          |    ✓     | seated   |    easy    |
|  22 | Chair squats (sit-to-stand)          | legs         | 10 reps          |          | standing |   medium   |
|  23 | Calf raises                          | legs         | 15 reps          |          | standing |    easy    |
|  24 | Seated leg extensions                | legs         | 10 reps per side |    ✓     | seated   |    easy    |
|  25 | Standing quad stretch (hand on desk) | legs         | 20 s per side    |          | standing |    easy    |
|  26 | Desk-supported reverse lunges        | legs         | 8 reps per side  |          | standing |   medium   |
|  27 | Wall sit                             | legs         | 20 s             |          | standing |    hard    |
|  28 | Ankle circles                        | ankles-feet  | 10 reps per side |    ✓     | seated   |    easy    |
|  29 | Heel-toe rocks                       | ankles-feet  | 20 reps          |    ✓     | seated   |    easy    |
|  30 | 20-20-20 eye break                   | eyes         | 20 s             |    ✓     | seated   |    easy    |
|  31 | Palming and slow blinks              | eyes         | 30 s             |    ✓     | seated   |    easy    |
|  32 | March on the spot                    | full-body    | 45 s             |          | standing |    easy    |
|  33 | Overhead full-body reach             | full-body    | 20 s             |          | standing |    easy    |
|  34 | Box breathing                        | full-body    | 60 s             |    ✓     | seated   |    easy    |

| Program                   | Steps                                                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Full Body** (8)         | March on the spot · Shoulder rolls · Chair squats · Desk push-ups · Standing side bend · Calf raises · Seated spinal twist · Overhead reach |
| **Upper Body** (6)        | Neck side tilt · Shoulder rolls · Shoulder-blade squeeze · Chest opener · Wrist flexor stretch · Desk push-ups                              |
| **Lower Body** (6)        | Chair squats · Calf raises · Seated leg extensions · Standing quad stretch · Reverse lunges · Ankle circles                                 |
| **Stretch & Posture** (6) | Chin tucks · Neck side tilt · Seated spinal twist · Cross-body shoulder stretch · Figure-four stretch · Overhead reach                      |
| **Discreet Mode** (6)     | Chin tucks · Shoulder-blade squeeze · Seated marching · Seated leg extensions · Ankle circles · 20-20-20 eye break                          |
