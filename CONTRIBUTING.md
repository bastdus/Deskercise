# Contributing to Deskercise

Thanks for helping! Deskercise is a free, local-first browser extension, and every kind of
contribution counts: code, exercises and programs, translations, accessibility reviews, docs and
bug reports.

By participating you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to contribute (no code needed)

- **Translate the interface** into your language, or fix a translation (see
  [Translations](#translations)).
- **Propose an exercise or a program** with the
  [new exercise form](https://github.com/bastdus/Deskercise/issues/new?template=new_exercise.yml).
  The built-in library lives in plain JSON files under `data/`, so you can also open a pull
  request that only adds a file: see the [content guide](docs/CONTENT_GUIDE.md).
- **Report a bug** or **suggest an idea** with the issue forms.
- **Share** programs and ideas in [Discussions](https://github.com/bastdus/Deskercise/discussions).

## Development setup

```sh
corepack enable            # provides pnpm 10
pnpm i && pnpm dev         # Chrome opens with the extension loaded
```

Node.js ≥ 22.12 is required (24 recommended). A devcontainer is available for VS Code and
Codespaces. Run `pnpm exec playwright install chromium` once before `pnpm e2e`.

Before pushing, run:

```sh
pnpm check   # Biome lint + format, TypeScript, architecture rules, translations, data, JSON Schemas
pnpm test    # unit tests
pnpm e2e     # end-to-end tests in Chromium (optional locally, always run in CI)
```

Git hooks (Husky) format staged files and check commit messages automatically.

## How the code is organised

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first. The key rules, enforced by Biome and
dependency-cruiser:

1. **Business rules live in `src/core/`**: plain TypeScript with no browser API, no React and no
   storage. Time comes from an injected `Clock`, never from `Date.now()`. This is where most tests
   live, and it must stay ≥ 80 % covered.
2. **Only the background writes to the database.** Pages read it directly and send typed commands
   for every change.
3. **The service worker can stop at any time**: schedule with `chrome.alarms`, keep no state that
   matters in memory, make handlers idempotent.
4. **No network, no remote code, no new permission** without a discussion first.
5. **Text only**: no images or media in exercises, programs or exchange files.

## Data and the exchange format

- Built-in exercises, programs, level titles and rules live in `data/` and are validated with
  `pnpm check:data`. `pnpm data:new exercise "Name"` creates a file with a fresh id.
- The exchange format is defined by the Zod schemas in `src/core/schemas/`. After changing them,
  run `pnpm gen:schemas` and commit the regenerated `schemas/v1/*.schema.json` (CI checks they
  are up to date). Breaking changes need a new format version (see
  [JSON_FORMAT](docs/JSON_FORMAT.md) §9).

## Commits and pull requests

- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org):
  `feat: add wrist exercises`, `fix(scheduler): skip reminders during lunch`,
  `docs: explain how the streak works`. Releases and the changelog are generated from them by
  release-please.
- Keep pull requests small and focused; describe how you tested.
- New user-facing text goes into `locales/en.json`. It must exist in
  every other `locales/*.json` too, because nothing falls back to English and
  `pnpm check:locales` fails on missing or unused keys. Not sure of a translation? Do your best
  and say so in the pull request.
- CI must be green: lint, types, architecture, translations, licences, unit tests with coverage,
  builds for Chrome, Edge and Firefox, and E2E tests.

## Translations

The interface is available in English, French, Spanish, Italian, German and Portuguese. All files
are plain JSON; English (`locales/en.json`) is the reference.

**Fix or complete a language**: edit `locales/<code>.json`, keep the `{{placeholders}}` exactly as
in English, then run `pnpm check:locales`.

**Add a new language** (example: Dutch, `nl`):

1. Copy `locales/en.json` to `locales/nl.json` and translate the values (not the keys).
2. Add `'nl'` to `SUPPORTED_LANGUAGES` and its native name to `LANGUAGE_NATIVE_NAMES` in
   `src/core/i18n/languages.ts`.
3. Create `public/_locales/nl/messages.json` (the name and description shown by the browser and
   the stores; the description is limited to 132 characters).
4. Run `pnpm check:locales` and `pnpm dev`, then pick your language in the app.

Plurals use i18next suffixes (`key_one`, `key_other`, and `key_few`/`key_many` where your language
needs them). Write in a warm, encouraging tone, never guilt-tripping: see the tone notes in
[docs/GAMIFICATION.md](docs/GAMIFICATION.md#1-ethics-first).

## Dependencies

Shipped code may only use dependencies with permissive licences (MIT, Apache-2.0, BSD, ISC); CI
checks this with `pnpm check:licenses`. Prefer small, well-maintained packages, and explain in the
pull request why a new dependency is worth it.

## Questions?

Open a [discussion](https://github.com/bastdus/Deskercise/discussions). Thank you! 🌱
