<div align="center">

<img src="public/icon/128.png" alt="" width="96" height="96" />

# Deskercise

**Small breaks, big difference.**
A free, open-source browser extension that reminds you to take short, fun exercise breaks during
your workday — with no account, no tracking, and everything stored on your device.

[![CI](https://github.com/bastdus/Deskercise/actions/workflows/ci.yml/badge.svg)](https://github.com/bastdus/Deskercise/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-2f7d4a.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-2f7d4a.svg)](CONTRIBUTING.md)

</div>

> **Status: early development.** The design is validated and the first iteration is being built
> in small increments (see the [roadmap](docs/ROADMAP.md)). Store releases will follow v0.1.

## Why Deskercise?

Sitting all day is hard on the body. Deskercise nudges you to move for a few minutes, several
times a day, with gentle office-friendly exercises — including **discreet** ones you can do in an
open-plan office without anyone noticing.

- **100 % free**: no premium tier, no ads, no payments. MIT licensed.
- **Private by design**: no account, no server, no analytics. The extension makes no network
  requests; your data leaves your device only when you export or share it.
- **Fun, not guilt**: XP, levels, a daily goal, workday streaks that weekends and vacations never
  break, quests, badges, and a little desk plant that grows with you — and only ever gets sleepy.
- **Share as data**: exercises, programs and challenges are plain, documented JSON files you can
  send to a friend or a colleague ([format](docs/JSON_FORMAT.md)).
- **Available in** English, Français, Español, Italiano, Deutsch and Português.

## Features

| Feature                                                                              | Status                                  |
| ------------------------------------------------------------------------------------ | --------------------------------------- |
| Smart reminders that respect work hours, lunch, idle time and vacations              | Planned for v0.1                        |
| Guided breaks: timer, step-by-step text instructions, done / skip / snooze           | Planned for v0.1                        |
| Exercise library (34 safe, office-friendly exercises) and 5 programs, in 6 languages | Content ready; screens planned for v0.1 |
| Import / export exercises and programs as JSON                                       | Planned for v0.1                        |
| XP, levels, daily goal, streaks with freezes                                         | Planned for v0.1                        |
| "Today's wins" share card (square, story, landscape)                                 | Planned for v0.1                        |
| Backups, optional browser sync, history and heatmap, badges, quests, mascot          | Planned for v0.2–v0.4                   |
| Challenges, seasonal events, store releases                                          | Planned for v1.0                        |

Screenshots will be added with v0.1.

## Install

Store listings (Chrome Web Store, Microsoft Edge Add-ons, Firefox Add-ons) will be published with
v0.1. Until then you can build it yourself (see below) and load it as an unpacked extension.

Supported browsers: **Chrome and Edge 144+**, **Firefox 140+**.

## Permissions

Deskercise asks only for what it needs, and has **no host permissions** (it cannot read the
websites you visit).

| Permission         | Why                                                                                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage`          | Keep a small copy of your progress and settings that survives database problems, and (only if you turn it on) sync it through your browser account  |
| `unlimitedStorage` | Keep years of history on your device without running out of space                                                                                   |
| `alarms`           | Schedule reminders reliably, even when the browser puts the extension to sleep                                                                      |
| `notifications`    | Show break reminders                                                                                                                                |
| `idle`             | Skip reminders when you are away or your screen is locked                                                                                           |
| `downloads`        | Save automatic backups to `Downloads/Deskercise/` and keep only the latest ones; save files from the popup, where a "Save as" dialog would close it |

Read the full [privacy policy](docs/PRIVACY.md).

## Development

Requirements: **Node.js ≥ 22.12** (24 recommended, see `.nvmrc`) and **pnpm 10**
(`corepack enable`).

```sh
pnpm i && pnpm dev          # opens Chrome with the extension loaded and hot reload
pnpm dev:firefox            # same with Firefox
```

| Command                                                     | What it does                                                                                        |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `pnpm build` / `build:edge` / `build:firefox` / `build:all` | Production builds in `.output/`                                                                     |
| `pnpm zip:all`                                              | Store-ready zips (plus a sources zip for Firefox)                                                   |
| `pnpm check`                                                | Lint and format (Biome), types (TypeScript 7), architecture rules, translations, data, JSON Schemas |
| `pnpm check:data`                                           | Validates the built-in content in `data/`                                                           |
| `pnpm check:bundle`                                         | After a build: page JavaScript sizes against their budgets (popup ≤ 120 KB gzip)                    |
| `pnpm gen:schemas`                                          | Regenerates the public JSON Schemas in `schemas/v1/`                                                |
| `pnpm data:new exercise "Name"`                             | Creates a new built-in exercise (or `program`) with a fresh id                                      |
| `pnpm test` / `test:coverage`                               | Unit tests (Vitest); `src/core` must stay ≥ 80 % covered                                            |
| `pnpm e2e`                                                  | Builds, then runs end-to-end tests in Chromium (Playwright)                                         |
| `pnpm check:licenses`                                       | Production dependencies must use permissive licences                                                |
| `pnpm gen:icons`                                            | Regenerates the store icons from `assets/icon.svg`                                                  |

A devcontainer is included for VS Code and GitHub Codespaces.

### Project structure

```
src/core/         pure TypeScript business rules (no browser, no React) — most tests live here
src/db/           IndexedDB (Dexie) schema and repositories
src/background/   the service worker: reminders, alarms, the only writer to the database
src/platform/     thin wrappers around browser APIs
src/i18n/         translations setup (shared by pages and the background)
src/ui/           shared React components, theme, preferences
src/entrypoints/  popup (the app), options (the app in a tab), session, share, background
locales/          interface translations (one JSON file per language)
data/             built-in exercises, programs, level titles and rules (plain JSON, in 6 languages)
schemas/v1/       public JSON Schemas of the exchange format (generated)
docs/             architecture, data model, storage, JSON format, gamification, roadmap
```

Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Contributing

Contributions are very welcome — code, exercises, programs, translations, accessibility reviews
and bug reports. Many of them need no coding at all. Read [CONTRIBUTING.md](CONTRIBUTING.md) and
look for issues labelled [`good first issue`](https://github.com/bastdus/Deskercise/labels/good%20first%20issue)
or [`help wanted`](https://github.com/bastdus/Deskercise/labels/help%20wanted).

Please follow our [Code of Conduct](CODE_OF_CONDUCT.md). Security issues: see [SECURITY.md](SECURITY.md).

## Health notice

Deskercise suggests gentle, low-impact movements. It is not medical advice. Stop if anything hurts,
and talk to a health professional first if you have a medical condition or an injury.

## License

[MIT](LICENSE) © Bastien Duseaux and contributors.
