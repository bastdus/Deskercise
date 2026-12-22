# Deskercise — Roadmap

> **Status (December 2026):** phase 1 is built, and so are the backups and the popup app of
> phase 2. Nothing is released yet. Once the repository is public, this roadmap moves to a GitHub
> Project board; this file keeps the high-level phases. Some of what the increments below built
> was simplified later: see D72–D85 in [DECISIONS](DECISIONS.md).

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
| 4   | **Library and share files**                     | Exercise library (CRUD, filters: zone, discreet), programs (create, duplicate, edit, reorder with keyboard-accessible controls), export (download), import (file, drag & drop) with preview, per-item conflicts, media guard and limits                                                                                                                                                                                                                                                                   | Round-trip and fuzz tests on the codec; E2E export → import on a fresh profile                                                |
| 5   | **Scheduler, notifications and guided session** | Welcome (health note, workday, sessions per day); scheduler core (`decide`, next due, program picker); alarms, idle, notifications with buttons, snooze, pause today, days off, daily cap; session page (timer, steps, rest, done / skip, keyboard shortcuts, live region, "stop if it hurts")                                                                                                                                                                                                            | DST / time-zone / clock-change unit tests; E2E reminder → session using a dev-only clock command                              |
| 6   | **Gamification loop v1 + popup**                | XP from sessions, the daily goal and the streak (D77), levels and titles, daily goal ring + toolbar badge, goal streak with a growing bonus (D75), completion screen with confetti; popup (ring, next reminder, break now, snooze / pause, streak, level, mascot growth stages)                                                                                                                                                                                                                           | `core` coverage ≥ 80 %; E2E: complete a session → XP, ring, streak and toolbar badge update                                   |
| 7   | **Synthetic dataset and performance tests**     | `pnpm gen:dataset` (profiles, years, devices, seed), rollup job (needed for the steady-state dataset), perf suite in Vitest browser mode with `budgets.json`, CI perf job, nightly workflow skeleton                                                                                                                                                                                                                                                                                                      | All budgets green in CI on the 10-year steady-state dataset                                                                   |

## Phase 2 — Durability and depth (v0.2 → v0.4)

- **Backups** (done): full and incremental export / import, gzip, merge or replace (with automatic safety
  backup), batched background import with progress and cancel, automatic weekly backups with
  "keep last N", gentle reminder when off, `data:` URL spike (fallback `offscreen`). Built in
  four increments:
  - **9a** Manual export: full and incremental backup files, streamed and gzipped by the options
    page, "Last backup".
  - **9b** Import (merge): Web Worker parsing with caps, preview, batched background import job
    with progress and cancel, aggregates rebuilt; rescue files accepted; the nightly perf run
    seeds through it.
  - **9c** Replace everything: safety backup first, double confirmation, clear then merge,
    finished by importing again if interrupted; the repaired recovery screen leads to the import.
  - **9d** Automatic backups: hourly `backup` alarm, `data:` URL (spike: no `offscreen`), keep
    last N, reminder banner.
- **The popup is the app** (D63, done): no browser page to open in everyday use. Built in three
  increments:
  - **10a** The tabs in a fixed 400 × 600 popup (tabs along the bottom), shared with the
    options page through `AppShell`; Home gathers today's summary and the program choice;
    every language loaded on demand (D64).
  - **10b** Choosing a file (share import, backup restore, and so "replace everything") opens
    the options page in a tab; editors keep a draft when the popup closes (D65); the popup saves
    files through the downloads API (D66).
  - **10c** The welcome in the popup on first open, with a link to restore a backup in a tab;
    no tab opens at install (D68).
- **Optional browser sync** with the CRDT merge rules.
- **History and stats**: yearly heatmap and a history of past sessions.
- Nightly E2E performance run on the 700k-row pre-rollup dataset (import + rollup + budgets):
  the import and rollup part runs since 9b, the page-level E2E timings come with the views.

## Phase 3 — Community and launch (v1.0)

- GitHub Pages site: landing page, privacy policy, JSON Schemas, format documentation and
  example files.
- Store listings (Chrome Web Store, Edge Add-ons, Firefox AMO): descriptions, screenshots,
  permission justifications, privacy answers.
- Full accessibility audit (keyboard, screen readers on NVDA / VoiceOver, contrast).
- Translation workflow for new languages (guide + optional hosted tool such as Weblate).
- Automated store submission from release-please releases.

## Later (ideas, not commitments)

Holiday calendars per country (as data), more languages, programs by
contributors featured on the site, optional "focus" integration (no reminders during calendar
events is out of reach without host permissions, so probably manual only).
