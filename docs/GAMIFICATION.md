# Deskercise — Gamification rules

> **Status: validated design (2026-12-15).** Every number below lives in
> `data/rules/gamification.json` (validated by a Zod schema), so rebalancing is a data-only change.
> Rule changes never rewrite XP already earned.

## 1. Ethics first

- **No guilt, no punishment**: XP, levels and badges are never taken away. Missing a day is never
  called a failure. The mascot gets _sleepy_, never sad, sick or dead.
- **Pausing is safe**: weekends, holidays, vacation and days off never break a streak. Freezes
  cover accidental misses. Missed days can be marked as time off afterwards (§6.4).
- **No dark patterns**: no "streak at risk" alarms, no countdown pressure, no FOMO copy, no
  notifications other than the reminders the user configured (plus an opt-in end-of-day recap).
- **Health over grind**: breaks too close together earn less, and there is a daily XP cap (§3).
- **Sharing is never rewarded with repeatable XP**: only a one-time "First share" badge worth 0 XP.
- Copy guidelines for contributors (tone, words to avoid) live in `docs/CONTENT_GUIDE.md`.

## 2. Counted breaks

A break **counts** (for the daily goal, streaks, combos and quests) if it is `completed`, or
`partial` with at least 50 % of its steps done. Skipped steps earn nothing but never cost anything.

## 3. XP

```
activeSeconds(step) = duration seconds, or reps × secondsPerRep   (× 2 if perSide)
exerciseXp          = clamp(round(activeSeconds / 60 × 12 × difficulty), 2, 30)
difficulty          = 1.0 (easy) · 1.25 (medium) · 1.5 (hard)
completionBonus     = +10 when every step is done
paceFactor          = 0.5 if the break starts < 10 min after the previous counted break, else 1
breakXp             = round((Σ exerciseXp + completionBonus) × paceFactor)
daily cap           = after 24 XP-earning breaks in a day, breaks still count for stats but earn 0 XP
```

| Example                                        | XP  |
| ---------------------------------------------- | --- |
| 30 s neck stretch, easy                        | 6   |
| 10 chair squats (3 s/rep), medium              | 8   |
| 20 s wall sit, hard                            | 6   |
| Typical 6-step medium break (~3 min), all done | ~58 |

## 4. Bonuses

| Bonus            | Rule                                                                                                       | XP                            |
| ---------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------- |
| **Quick reflex** | Break started ≤ 2 min after the reminder appeared (not after a snooze)                                     | +10                           |
| **Combo**        | n-th consecutive answered reminder today with no skipped/missed one in between (manual breaks are neutral) | +5 × min(n − 1, 4) → +5 … +20 |
| **Daily goal**   | Today's counted breaks reach the goal (once per day, fact `goal:<date>`)                                   | +25                           |
| **Perfect day**  | Goal reached with no skipped or missed reminder before it that day (fact `perfect:<date>`)                 | +25                           |
| **Quests**       | Daily / weekly / challenge (§7)                                                                            | 30 / 120 / computed           |
| **Badges**       | By rarity: common / uncommon / rare / epic / legendary                                                     | 20 / 40 / 80 / 150 / 300      |

Bonuses are granted immediately and never revoked (a reminder skipped _after_ the perfect-day
bonus doesn't take it back).

## 5. Levels and titles

```
xpForLevel(L) = round(100 × (L − 1)^2.2),  L ∈ [1, 100]
```

| Level | Total XP |     | Level |  Total XP |
| ----: | -------: | --- | ----: | --------: |
|     2 |      100 |     |    30 |   164,921 |
|     3 |      459 |     |    40 |   316,477 |
|     5 |    2,111 |     |    50 |   522,915 |
|    10 |   12,570 |     |    60 |   786,818 |
|    15 |   33,226 |     |    75 | 1,295,119 |
|    20 |   65,052 |     |    90 | 1,943,829 |
|    25 |  108,759 |     |   100 | 2,456,956 |

Pacing (simulated): a typical user (~450 XP per active day, 220 days a year) reaches level 2 on
day 1, level 5 in the first week, level 8 after a month, then 23 after 1 year, 48 after 5 years
and 66 after 10 years. A power user (~1,100 XP per day, 300 days) reaches 40 after 1 year and 100
after about 10 years. Beyond level 100, XP keeps counting and earns a ★ every 250,000 XP.

Titles, one every 5 levels (in `data/levels.json`, translated):

| Lvl | Title                | Lvl | Title              | Lvl | Title                    |
| --: | -------------------- | --: | ------------------ | --: | ------------------------ |
|   1 | Chair Potato         |  35 | Meeting-Room Mover |  70 | Stairway Hero            |
|   5 | Desk Sprout          |  40 | Open-Space Acrobat |  75 | Mobility Maestro         |
|  10 | Stretch Rookie       |  45 | Ergonomic Ninja    |  80 | Workday Wizard           |
|  15 | Cubicle Cruiser      |  50 | Office Olympian    |  85 | Ergonomics Oracle        |
|  20 | Desk Warrior         |  55 | Keyboard Gladiator |  90 | Hall-of-Fame Stretcher   |
|  25 | Posture Pro          |  60 | Standing-Desk Sage |  95 | Desk Legend              |
|  30 | Coffee-Break Athlete |  65 | Corridor Champion  | 100 | Legend of the Open Space |

## 6. Daily goal and streaks

### 6.1 Daily goal

- Default **6 counted breaks**, configurable 1–16 (never above the daily reminder cap).
- Popup: progress ring + "3 of 6". Toolbar badge: `3/6`, then `✓` once reached.
- Today's target is frozen at the first counted break of the day; a new value applies from the
  next day, so lowering it mid-day can't trigger the bonus.

### 6.2 Day types

| Day type       | Definition                                                                            |
| -------------- | ------------------------------------------------------------------------------------- |
| **Workday**    | A configured working weekday that is not time off                                     |
| **Rest day**   | A non-working weekday, or any day covered by time off (vacation, holiday, sick, rest) |
| **Active day** | Any day with ≥ 1 counted break (`streak.minCountedBreaks`)                            |

The workday configuration is versioned by effective date, so changing your working days never
re-interprets the past.

### 6.3 The streak fold

The streak is **derived**, never edited directly: a pure fold over dates, from the day after
`evaluatedThrough` to yesterday.

```
for each date d:
  if active(d):
      current += 1; best = max(best, current)
      if workday(d): earnProgress += 1
          if earnProgress == 5: earnProgress = 0; freezes = min(freezes + 1, 3)
  else if workday(d):
      if freezes > 0: freezes -= 1; frozenDates += d       # streak kept, not incremented
      else:           current = 0; earnProgress = 0         # best is kept
  # inactive rest day: nothing happens
```

- **Today** never breaks anything: the popup shows `current + 1` once today is active, otherwise
  `current` with a calm "one break keeps it going".
- Activity on rest days counts (+1), but missing a rest day never matters.
- **Streak freezes**: earned automatically, one per 5 active workdays, 3 held at most, used
  automatically on a missed workday ("❄ A freeze kept your streak safe on Tuesday").
- Because the fold is a pure function of active days, day types and the rules, it is re-run after
  imports, merges or time-off edits, from the earliest affected date. Results are identical
  before and after rollups.

### 6.4 Coming back

When the fold used a freeze or reset the streak within the last 14 days, the popup shows a gentle
card: "Were you away? Mark these days as time off." Doing so adds time-off rows and re-folds:
freezes are refunded and the streak is restored. "Pause for today" offers two choices: _pause
reminders_ (the day is still evaluated) or _take the day off_ (a rest day).

### 6.5 Time edge cases (all unit-tested)

| Case                           | Rule                                                                                                           |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| DST spring forward / fall back | Reminders are computed on instants; wall times in a gap move forward; no duplicate reminder in a repeated hour |
| Time zone change (travel)      | Each break keeps the `localDate` where it happened; calendar dates skipped by the jump are rest days           |
| Clock moved backwards          | `evaluatedThrough` is monotonic; nothing is evaluated twice                                                    |
| Computer off for days          | The fold catches up on the next start (rest days and freezes apply normally, then §6.4)                        |
| Before install                 | The fold starts on the install date                                                                            |
| Rollups                        | The fold reads daily summaries: same result before and after                                                   |
| Merging overlapping backups    | Active days are united, then the fold re-runs                                                                  |

## 7. Quests

- **Daily**: 3 quests per workday, picked from `data/quests/daily.json` with a PRNG seeded by the
  date, filtered by eligibility (e.g. zones present in the active programs), never repeating
  yesterday's. Everyone gets the same quests on the same day ("today's quest" is shareable),
  and the user's devices agree. One free reroll per day.
- **Weekly**: 2 quests per ISO week, seeded by the week.
- Progress is a pure function of the period's daily summaries, so it survives rollups and merges.
- Rewards: daily 30 XP, weekly 120 XP. Expired quests quietly disappear: no penalty, no "failed".
- **Challenges** (imported files) become quests from acceptance until `endsOn` or completion.
  Reward = min(300, 20 × goal count) XP, computed by the app, never read from the file.

Examples:

| Daily                                        | Weekly                                       |
| -------------------------------------------- | -------------------------------------------- |
| Do 6 lower-body exercises                    | Reach your goal on 4 days                    |
| Answer 3 reminders within 2 minutes          | Move 30 minutes in total                     |
| Take a discreet break before 11:00           | Cover 6 different body zones                 |
| Do 30 squats                                 | Try a program someone shared with you        |
| Reach your daily goal                        | Take a break after 14:00 on 3 different days |
| Try an exercise you haven't done for 30 days | Complete 2 quests every day for 3 days       |
| Give your eyes 2 breaks                      | Do the Stretch & Posture program 3 times     |

### Condition language (shared by quests and achievements)

```json
{ "metric": "breaks.counted", "gte": 100 }
{ "metric": "tag.reps", "tag": "squat", "gte": 100 }
{ "metric": "zone.exercises", "zones": ["legs", "hips", "ankles-feet"], "gte": 6 }
{ "metric": "days.matching", "predicate": "early-bird", "gte": 5 }
{ "metric": "streak.current", "gte": 30 }
{ "metric": "milestone", "id": "first-share" }
{ "all": [ { "...": "..." } ] }
```

Achievements evaluate conditions over lifetime aggregates; quests over their period. Metrics are
a typed registry in `core/gamification/metrics.ts`: a new badge or quest that uses existing
metrics is a **data-only pull request**.

## 8. Achievements (58 badges)

Rarity tiers: common, uncommon, rare, epic, legendary. Hidden badges show as "???" until
unlocked. Visuals: a medal shape drawn in SVG, coloured by rarity, with a lucide icon.

| Group             | Badges (rarity)                                                                                                                                                                                                                   |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Getting started   | First break (C) · Goal getter: first goal (C) · Flawless: first perfect day (C) · First week: 5 active workdays (C) · All the way: a ≥ 6-step break with no skip (C)                                                              |
| Consistency       | Streak 3 (C) · 7 (U) · 30 (R) · 100 (E) · 365 (L) · Goal days 20 (U) · 100 (R) · 250 (E) · Perfect days 10 (U) · 50 (R)                                                                                                           |
| Volume            | Breaks 10 (C) · 100 (U) · 500 (R) · 1,000 (E) · 5,000 (L) · Moved 1 h (C) · 10 h (R) · 50 h (E)                                                                                                                                   |
| Body              | 100 squats (U) · 1,000 squats (R) · 200 stretches (R) · Eye care: 50 eye exercises (U) · Wrist guardian: 100 (U) · Neck saver: 100 (U) · Well-rounded: every zone in one week (R) · Leg day: 10 lower-body exercises in a day (U) |
| Discreet          | Office ninja: 7 discreet breaks (C) · Shadow master: 100 (R)                                                                                                                                                                      |
| Timing            | Early bird: before 9:00 on 5 days (U) · Afternoon-slump hero: 14:00–16:00 on 10 days (U) · Friday finisher: after 16:00 on a Friday (C, hidden) · Night owl: after 21:00 (C, hidden)                                              |
| Reflex & combos   | Quick reflex ×10 (C) · ×100 (R) · Combo 5 (U) · Combo 8 (E)                                                                                                                                                                       |
| Library & sharing | Creator: your own exercise (C) · Architect: your own program (C) · Generous: export a program (C) · Friendship: import a friend's program (C) · Challenge accepted (C) · Challenge completed (U) · First share (C, **0 XP**)      |
| Durability        | First backup (C) · Safety net: automatic backups on (C)                                                                                                                                                                           |
| Levels            | Level 10 (U) · 25 (R) · 50 (E) · 100 (L)                                                                                                                                                                                          |
| Hidden extras     | Welcome back: active again after 14 quiet days (U) · New-year mover: a break on the first workday of the year (U) · Explorer: 25 different exercises (U) · Quester: 50 quests (R)                                                 |

## 9. The mascot: "Sprout" (name open to discussion)

A little desk plant in a pot, drawn as a pure SVG tree (`core/mascot/svg-tree.ts`), rendered by
React in the UI and serialised into share cards.

| Growth stage | Levels |     | Mood    | Rule                                                                         |
| ------------ | ------ | --- | ------- | ---------------------------------------------------------------------------- |
| Seed         | 1–4    |     | Radiant | Goal reached today (sparkles, leaves up)                                     |
| Sprout       | 5–14   |     | Happy   | At least one counted break today                                             |
| Seedling     | 15–29  |     | Calm    | No break yet today (default)                                                 |
| Young plant  | 30–49  |     | Sleepy  | No counted break on the last 2 workdays (closed eyes, "z z", relaxed leaves) |
| Bushy        | 50–74  |     |         | Never sad, wilted or dead                                                    |
| Blooming     | 75–99  |     |         |                                                                              |
| Grand        | 100    |     |         |                                                                              |

Gentle idle animations (sway, blink) are disabled with reduced motion. Clicking the mascot makes
it wiggle and say a short, kind tip.

## 10. Cosmetics

Unlocked by level or badge (`data/cosmetics.json`); equipped in Settings → Appearance.
Accessibility features (dark mode, high contrast, reduced motion) are never gated.

| Kind                     | Examples (unlock)                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Pots                     | Terracotta (default) · Coffee mug (L5) · Blue ceramic (L15) · Golden pot (L100)                                          |
| Accessories              | Cap (L10) · Headband (First week) · Tiny glasses (Eye care) · Sunglasses (Streak 30) · Bow tie (L25) · Crown (Level 100) |
| Share-card themes        | Classic (default) · Sunrise (L8) · Paper (Generous) · Forest (Streak 30) · Neon (L40) · Night (Night owl)                |
| Confetti                 | Classic · Leaves (L20) · Stars (Combo 5)                                                                                 |
| Sound sets (synthesised) | Chime (default) · Wood (L12) · Bubbles (L30)                                                                             |

## 11. Feedback and delight

- Ring fill and XP tick-up animations; level-up and goal celebrations with confetti (static
  celebration with reduced motion).
- Optional synthesised sounds (off by default).
- Completion screen: XP breakdown lines appearing one by one, goal ring, streak, mascot reaction,
  then **"Share today's wins"** when the goal is reached or after the last break of the day.

## 12. Seasonal events

`data/events/<yyyy>-<slug>.json`: a local-date range plus quests, limited badges and cosmetics,
all translated. Events ship with releases (no remote config, by design), are evaluated in the
user's local time, and missing one has no consequence. Limited badges stay forever once earned.
Example: `2027-new-year-reset.json` (Jan 1–31: two weekly quests, the "New-year mover" badge, a
party-hat accessory).

## 13. Ethical share nudges

A small, dismissible prompt may appear after a perfect day, a rare-or-better badge, a level-up, a
streak milestone or a completed challenge — at most once a day, and never again if the user
turns suggestions off.

## 14. Configuration (`data/rules/gamification.json`)

```json
{
  "version": 1,
  "xp": {
    "perMinute": 12,
    "difficulty": { "1": 1, "2": 1.25, "3": 1.5 },
    "minPerExercise": 2,
    "maxPerExercise": 30,
    "completionBonus": 10,
    "countedThreshold": 0.5,
    "pace": { "minGapMinutes": 10, "factor": 0.5 },
    "maxXpBreaksPerDay": 24
  },
  "bonuses": {
    "quickReflex": { "withinSeconds": 120, "xp": 10, "afterSnooze": false },
    "combo": { "xpPerStep": 5, "maxSteps": 4 },
    "dailyGoal": 25,
    "perfectDay": 25
  },
  "levels": { "base": 100, "exponent": 2.2, "max": 100, "starEveryXp": 250000 },
  "streak": { "minCountedBreaks": 1, "freezeEvery": 5, "maxFreezes": 3, "retroTimeOffDays": 14 },
  "quests": {
    "dailyCount": 3,
    "weeklyCount": 2,
    "dailyXp": 30,
    "weeklyXp": 120,
    "rerollsPerDay": 1
  },
  "challenges": { "xpPerUnit": 20, "maxXp": 300 },
  "badgeXp": { "common": 20, "uncommon": 40, "rare": 80, "epic": 150, "legendary": 300 },
  "dayPredicates": {
    "early-bird": { "startBefore": "09:00" },
    "afternoon-hero": { "startBetween": ["14:00", "16:00"] },
    "night-owl": { "startAfter": "21:00" }
  },
  "mascot": { "sleepyAfterInactiveWorkdays": 2 }
}
```
