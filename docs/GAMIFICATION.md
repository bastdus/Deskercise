# Deskercise — Gamification rules

> **Status: validated design (2026-12-15), simplified in D75 and D77.** Every number below lives
> in `data/rules/gamification.json` (validated by a Zod schema), so rebalancing is a data-only
> change. Rule changes never rewrite XP already earned.

## 1. Ethics first

- **No guilt, no punishment**: XP and levels are never taken away. Missing a day is never called
  a failure. The mascot gets _sleepy_, never sad, sick or dead.
- **Pausing is safe**: days off never break the streak (§5).
- **No dark patterns**: no "streak at risk" alarms, no countdown pressure, no FOMO copy, no
  notifications other than the reminders.
- **Health over grind**: there is a daily XP cap (§3).
- Copy guidelines for contributors (tone, words to avoid) live in `docs/CONTENT_GUIDE.md`.

## 2. Counted sessions

A session **counts** (for the daily goal and the streak) if it is `completed`, or `partial` with
at least 50 % of its steps done (`xp.countedThreshold`).

## 3. Three sources of XP (D77)

| Source         | Rule                                                                                                                       | XP                             |
| -------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| **Session**    | `xp.perSession` split evenly between the session's exercises; a skipped exercise loses its share (a skipped rest does not) | 50 when every exercise is done |
| **Daily goal** | Today's counted sessions reach the goal (once per day, XP event `goal:<date>`)                                             | +25 (`bonuses.dailyGoal`)      |
| **Streak**     | The goal reached on the n-th workday in a row, n ≥ 3 (once per day, XP event `streak:<date>`, §5)                          | +10 × (n − 2), at most +100    |

```
exerciseXp(i of n)  = floor(50 × (i + 1) / n) − floor(50 × i / n) when done, 0 when skipped
sessionXp           = Σ exerciseXp (the shares add up to 50 exactly)
daily cap           = after 24 XP-earning sessions in a day, sessions still count but earn 0 XP
```

| Example                                      | XP                |
| -------------------------------------------- | ----------------- |
| 5 exercises, all done                        | 50                |
| 5 exercises, 1 skipped                       | 40                |
| 6th session of the day, goal 6, 4-day streak | 50 + 25 + 20 = 95 |

Bonuses are granted once and never taken back. Older histories may also hold `perfect-day` XP
events from before D77: they are still read and keep their XP, but no new ones are granted.

## 4. Levels and titles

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

Pacing: a typical user (6 sessions, goal and streak reached: ~425 XP per day, 220 days a year)
reaches level 5 in the first week, 8 after a month, 23 after a year, 47 after 5 years and 64 after
10. A power user (16 sessions: ~925 XP per day, 300 days a year) reaches 37 after a year and 100
after about 9 years. Beyond level 100, XP keeps counting and earns a ★ every 250,000 XP.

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

## 5. Daily goal and streak

### 5.1 Daily goal

- "Sessions per day", default **6**, 1–16, chosen in the welcome and in Profile, "My day". It also spaces
  the reminders out (D76).
- Home and Profile show a progress ring with "3 of 6"; the toolbar badge shows `3/6`, then `✓`
  once reached.
- Today's target is frozen at the first counted session of the day; a new value applies from the
  next day, so lowering it mid-day can't trigger the bonus.

### 5.2 Streak (D75)

- **Streak**: workdays in a row with the daily goal reached, counted back from today (or from
  yesterday while today's goal is not reached yet: today never breaks it). Workdays are the
  working weekdays set in the settings; other days are skipped, whatever was done on them. A
  workday without the goal resets it to 0. Vacations are not recorded.
- **Bonus**: reaching the goal on the n-th workday in a row earns `streak.xpPerDay × (n −
  streak.fromDay + 1)` XP from `streak.fromDay` on, at most `streak.maxXp` a day: day 3 +10,
  day 5 +30, day 10 +80, day 12 and later +100.
- Nothing is stored: the streak is derived from the `goal:<date>` XP events and the working
  weekdays, so it survives rollups and merges, and changing the goal never rewrites the past.

### 5.3 Time edge cases (all unit-tested)

| Case                           | Rule                                                                                                           |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| DST spring forward / fall back | Reminders are computed on instants; wall times in a gap move forward; no duplicate reminder in a repeated hour |
| Time zone change (travel)      | Each session keeps the `localDate` where it happened                                                           |
| Rollups                        | The streak reads XP events, which rollups keep: same result before and after                                   |
| Merging overlapping backups    | Goal and streak events merge by id                                                                             |

## 6. The mascot: "Sprout"

A little desk plant in a pot, drawn as a pure SVG tree (`core/mascot/svg-tree.ts`) and rendered
by React (`ui/gamification/Mascot.tsx`). It grows with the level and shows today's mood
(`core/gamification/mascot.ts`).

| Growth stage | Levels |     | Mood    | Rule                                                                             |
| ------------ | ------ | --- | ------- | -------------------------------------------------------------------------------- |
| Seed         | 1–4    |     | Radiant | Goal reached today                                                               |
| Sprout       | 5–14   |     | Happy   | At least one counted session today                                               |
| Seedling     | 15–29  |     | Calm    | No session yet today (default)                                                   |
| Young plant  | 30–49  |     | Sleepy  | No counted session on the last 2 workdays (`mascot.sleepyAfterInactiveWorkdays`) |
| Bushy        | 50–74  |     |         | Never sad, wilted or dead                                                        |
| Blooming     | 75–99  |     |         |                                                                                  |
| Grand        | 100    |     |         |                                                                                  |

The plant sways gently, except with reduced motion.

## 7. Feedback

- The completion screen shows the XP earned (one line per source when there is more than one),
  the level bar, the goal ring and the streak. Reaching the goal or a new level brings a short
  burst of confetti (none with reduced motion).
- Profile has a folded "How it works" panel (`ui/profile/GamificationHelp.tsx`) that explains XP,
  the daily goal, the streak and levels in four lines, with the numbers read from the rules file.

## 8. Configuration (`data/rules/gamification.json`)

```json
{
  "version": 1,
  "xp": {
    "perSession": 50,
    "countedThreshold": 0.5,
    "maxXpBreaksPerDay": 24
  },
  "bonuses": {
    "dailyGoal": 25
  },
  "levels": { "base": 100, "exponent": 2.2, "max": 100, "starEveryXp": 250000 },
  "streak": { "fromDay": 3, "xpPerDay": 10, "maxXp": 100 },
  "mascot": { "sleepyAfterInactiveWorkdays": 2 }
}
```
