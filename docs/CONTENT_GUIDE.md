# Content guide

How to contribute built-in content: exercises, programs and level titles. No coding is needed:
everything is plain JSON in `data/`, checked by `pnpm check:data` (also run in CI).

## 1. Principles

- **Safe and gentle.** Low impact, no jumping, no equipment beyond office furniture (a chair, a
  desk, a wall). Neck exercises never include full backward rolls. Anything that loads a joint or
  could make someone dizzy says so.
- **Doable at work.** In normal office clothes, without sweating, in a few minutes. Mark an
  exercise `discreet` only if it can be done seated in an open-plan office without anyone noticing.
- **Text only.** Clear step-by-step instructions; no images, videos, links to media or emoji.
- **Kind tone.** Encouraging and plain. Never guilt, shame or pressure: no "no excuses", "lazy",
  "burn fat", "punish", "you failed". Talk about feeling better, not about weight or looks.
- **Not medical advice.** Instructions describe movements. They don't promise cures or treat
  conditions.

## 2. Writing an exercise

Create the file with a fresh id:

```sh
pnpm data:new exercise "Neck side tilt"   # → data/exercises/neck-side-tilt.json
```

Fill in the `TODO`s. Each field:

| Field            | Rules                                                                                                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`           | ≤ 80 characters, sentence case ("Seated spinal twist"). The file name is its slug.                                                                                         |
| `instructions`   | ≤ 1,000 characters, 2–4 short lines separated by `\n`. Start with the position, then the movement, then how to finish. End with a safety line, usually "Stop if it hurts." |
| `measure`        | `{ "kind": "duration", "seconds": 5–600 }` or `{ "kind": "reps", "reps": 1–100, "secondsPerRep": 1–20 }` (`secondsPerRep` is used for timing and XP).                      |
| `perSide`        | `true` if the measure applies to each side (the timer doubles).                                                                                                            |
| `difficulty`     | `1` easy, `2` medium, `3` hard. Most desk exercises are 1.                                                                                                                 |
| `bodyZone`       | The main zone: `neck`, `shoulders`, `upper-back`, `lower-back`, `chest`, `arms`, `wrists-hands`, `core`, `hips`, `legs`, `ankles-feet`, `eyes`, `full-body`.               |
| `secondaryZones` | Up to 3 other zones.                                                                                                                                                       |
| `discreet`       | See §1.                                                                                                                                                                    |
| `position`       | `seated`, `standing` or `either`.                                                                                                                                          |
| `equipment`      | Any of `chair`, `desk`, `wall`; empty if none.                                                                                                                             |
| `tags`           | Up to 10 kebab-case tags. Badges and quests use some of them: `squat`, `stretch`, `strength`, `mobility`, `posture`, `cardio`, `breathing`, `eyes`, `relax`.               |
| `safetyNote`     | Optional, ≤ 200 characters, for a specific caution.                                                                                                                        |
| `translations`   | One entry per supported language other than English (see §4).                                                                                                              |

Keep `id` and `createdAt` as generated. When you change an existing built-in exercise, bump
`updatedAt` so installed copies are updated (unless the user edited theirs).

## 3. Writing a program

```sh
pnpm data:new program "Morning wake-up"   # → data/programs/morning-wake-up.json
```

A program is 1–30 `steps`, each pointing to a built-in exercise by `exerciseId` (copy the ids from
`data/exercises/`). A step may override the exercise's `measure`. Add a one-sentence
`description`, an `accent` colour (`green`, `blue`, `violet`, `amber`, `rose`, `slate`) and
`restSeconds` between steps (0–60, default 5).

Built-in program files leave out the `exercises` list that shared program files carry: the
checker resolves their steps against `data/exercises/` instead.

## 4. Translations

Built-in content is available in every interface language: English, French, Spanish, Italian,
German and Portuguese. English is the main text; the others go in `translations`:

```json
"translations": {
  "fr": { "name": "…", "instructions": "…" },
  "es": { "name": "…", "instructions": "…" }
}
```

Exercises translate `name`, `instructions` and `safetyNote` (if any); programs translate `name`
and `description`. Use the same form of address as the interface: _vous_ in French, _tú_ in
Spanish, _tu_ in Italian, _du_ in German, _você_ in Portuguese (wording that reads naturally in
both Brazil and Portugal). Prefer gender-neutral phrasing ("Sit with your back straight" rather
than an adjective that agrees with the reader).

Can't translate? Open the pull request with English only: the checker lists what is missing, and a
maintainer or translator will complete it before merging.

Level titles live in `data/levels.json`: one title every 5 levels, in all six languages, at most
40 characters, playful and gender-neutral.

## 5. Checking your work

```sh
pnpm check:data
```

It validates every file against the schemas and also reports unknown fields (typos), duplicate
ids, file names that don't match the English name, program steps that point nowhere, and missing
translations. Then run `pnpm dev`, open the library and try your exercise with the timer.

## 6. Rules files

`data/rules/gamification.json` and `data/rules/scheduler.json` hold every tunable number (XP,
levels, streaks, alarms). Changing them changes the game balance for everyone: open an issue
first to discuss it. See [GAMIFICATION](GAMIFICATION.md).
