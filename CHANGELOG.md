# Changelog

## 0.1.0 (2026-12-17)


### ⚠ BREAKING CHANGES

* the `reminders` settings section is gone.
* `workday.start` leaves the settings, and reminders wait for the new `schedule.startDay` command.
* the settings schema drops the fields above; stored settings and older backups still load, without them. The `schedule.discreetFor` command no longer exists.
* backups, the mirror, daily summaries and exercise logs no longer contain badges, milestones, quests, challenges or summary details; database version 4 deletes those tables.
* the `#/share` route and the `share` settings section no longer exist.
* sessions store only `xp.exercises` and `xp.total` (D77).
* the share page and the `share.recorded` command no longer exist.
* the reminder interval is no longer a setting (D76).
* per-minute exercise XP, `week` XP events and the `fullWeek` rules are replaced (D75).
* time off and streak freezes no longer exist; backups no longer contain time off.
* share and backup files no longer carry the removed fields; files written before are still read.

### Features

* a simpler exercise model, emoji programs and a gamification guide ([1a35b7d](https://github.com/bastdus/Deskercise/commit/1a35b7d7a075282555590d09b4cead3b298e4b5f))
* **background:** reward breaks, keep daily summaries and the streak, show the toolbar badge ([14cbb13](https://github.com/bastdus/Deskercise/commit/14cbb13d68e30ee3f96ac2e6bde0dd03ca9044bd))
* **background:** roll up detail older than the retention ([e89f251](https://github.com/bastdus/Deskercise/commit/e89f251db8d1ed38145954a13c40b581b14c4d34))
* **background:** schedule reminders with alarms, idle detection and notifications ([992f088](https://github.com/bastdus/Deskercise/commit/992f088c1ef290519e61618e93ca27e8f02e621b))
* **backup:** automatic backups into Downloads/Deskercise ([461e7bd](https://github.com/bastdus/Deskercise/commit/461e7bd30a0b3cf9613966d536d3dc009f6881da))
* **backup:** download full and incremental backup files ([9b021ed](https://github.com/bastdus/Deskercise/commit/9b021eddaa6e360c335762df7487b4c32239e404))
* **backup:** merge a backup file, batch by batch ([5220365](https://github.com/bastdus/Deskercise/commit/5220365143bd0773b9929a20b035435133c6d8c9))
* **backup:** replace everything with a backup, after a safety backup ([19e1456](https://github.com/bastdus/Deskercise/commit/19e14561fa9438df937d93123b3e715850f0ee66))
* **core:** add exchange-format schemas and built-in content ([dd676e5](https://github.com/bastdus/Deskercise/commit/dd676e58044b7135ec014f7eb0df4f9ee9572942))
* **core:** add share-file import and export, and library commands ([1c11a1b](https://github.com/bastdus/Deskercise/commit/1c11a1b544de8d43f7b43dd909204bda68e3e327))
* **core:** add the reminder scheduler and the session model ([c6479e1](https://github.com/bastdus/Deskercise/commit/c6479e1acec480fda14b2c5c913af85fb0c92e5a))
* **core:** add XP, bonuses, levels, the streak fold and the daily summary ([89ceedc](https://github.com/bastdus/Deskercise/commit/89ceedc5b68d9b6b77cc291da14af2ef50a30a1f))
* **db:** add the database, write units and critical-state mirror ([761d73d](https://github.com/bastdus/Deskercise/commit/761d73d830424179e2628c7072e957953668fd60))
* drop badges, quests, challenges and unused summary details ([3bb0961](https://github.com/bastdus/Deskercise/commit/3bb09613776b3253cd6c419e81aaa3587aec3f2b))
* explain lunch, and always skip reminders when away (D82) ([507bffb](https://github.com/bastdus/Deskercise/commit/507bffbdb1ae3f12c83c836ca5c0d0a70bbc621f))
* fewer settings and a shorter welcome (D79) ([d5eee32](https://github.com/bastdus/Deskercise/commit/d5eee322d7461ae2b31b7fce6869ba7687fa3695))
* flat session XP, a goal streak with a growing bonus, and "session" wording ([68e9e3d](https://github.com/bastdus/Deskercise/commit/68e9e3df783cf2215f7637b28c5ed5810f7e8f3c))
* four tabs: Home, Programs, Profile and Settings ([3d3e616](https://github.com/bastdus/Deskercise/commit/3d3e616583789bf08196af4eac4099bc5e956ebe))
* **home:** open and close each program freely ([1458eea](https://github.com/bastdus/Deskercise/commit/1458eea2ab6b41894a9eef7eec64712bbe6a6099))
* one "sessions per day" setting spaces the reminders out ([609a849](https://github.com/bastdus/Deskercise/commit/609a849e064837dc9310ee3804566b91a16fcb5d))
* **perf:** generate a deterministic synthetic history ([425bac2](https://github.com/bastdus/Deskercise/commit/425bac22b362c1bad62ecf5aacbac08a0223f961))
* **popup:** drafts, files chosen in a tab, and the share card in the popup ([19e6f51](https://github.com/bastdus/Deskercise/commit/19e6f51b860bb654cf5fcc453b0a710cffa80380))
* **popup:** the whole app lives in the toolbar popup ([3daac27](https://github.com/bastdus/Deskercise/commit/3daac274047793db4a0931f76839b400ad3d954d))
* **popup:** welcome in the popup, no tab at install ([bcebb4c](https://github.com/bastdus/Deskercise/commit/bcebb4c3a628d9d53414be3d263f7399e7013235))
* remove the "today's wins" share card ([240f9b4](https://github.com/bastdus/Deskercise/commit/240f9b4343a7258d9a40b480b6cc2409ad17e0b4))
* remove the start button from Home's program list ([fa93dce](https://github.com/bastdus/Deskercise/commit/fa93dce000a8c62ce9fb4dc9b0987526ac578224))
* scaffold the extension and its open-source foundation ([0cf46e9](https://github.com/bastdus/Deskercise/commit/0cf46e9df2a077b6a5e0ab2f1ff32aa3d7f49e37))
* **session:** add the guided break page ([c304780](https://github.com/bastdus/Deskercise/commit/c30478080146d7f183f1355035f65f62edd72985))
* **share:** add the "Today's wins" share card ([5d7507c](https://github.com/bastdus/Deskercise/commit/5d7507cf4dab443072e4260f47eb0ef2143deab3))
* the user starts each day with "Start my day" (D81) ([17f9964](https://github.com/bastdus/Deskercise/commit/17f996456556700705fd2f86de604c1decc6be1a))
* the workday moves to Profile as "My day" (D83) ([7ad87e4](https://github.com/bastdus/Deskercise/commit/7ad87e465c4ed01ccce348235f3ef54493035811))
* three sources of XP: sessions, the daily goal and the streak ([82c52d0](https://github.com/bastdus/Deskercise/commit/82c52d05b2518883e3d030c816702c5d60d1af0e))
* **ui:** add share-file import and export screens ([f48f40f](https://github.com/bastdus/Deskercise/commit/f48f40f3570b7fb3bcf247075c4e2c111b107d8e))
* **ui:** add the exercise and program library to the options page ([be36b0c](https://github.com/bastdus/Deskercise/commit/be36b0cf03df17022997415935521045562011fe))
* **ui:** add the recovery screen, restore notice and storage status ([dc66279](https://github.com/bastdus/Deskercise/commit/dc6627971ce408d8e6a3ed0a715b8b8349db784c))
* **ui:** row menus, one list UI, icon filters, start from the program ([6286323](https://github.com/bastdus/Deskercise/commit/6286323fdda7ccbbf65ef8fbb4c2ee4255bf9953))
* **ui:** set up the workday, reminders and time off, and act from the popup ([0cf5b1a](https://github.com/bastdus/Deskercise/commit/0cf5b1a0bd0db2c989e097ebc40fd659e816b244))
* **ui:** show XP, levels, the goal ring, the streak and the mascot ([a34b8ae](https://github.com/bastdus/Deskercise/commit/a34b8aeb75e915547e3c8324342737570ef825bd))
* **ui:** split the options page into Home, Programs and Exercises tabs ([7171c1d](https://github.com/bastdus/Deskercise/commit/7171c1da6aea39b8d097921997eefe15f7306ba8))
* **ui:** start button and Profile tab, foldable programs, less text ([2cc196f](https://github.com/bastdus/Deskercise/commit/2cc196f672fcc4c3e2487d2f5847eaf6e43a9b06))
* weekly streaks and a full-week bonus, without time off ([98f3388](https://github.com/bastdus/Deskercise/commit/98f3388da670490302b7ab257687e1cbc51d2ffb))


### Bug Fixes

* **background:** write the streak only when days are left to settle ([8e4d218](https://github.com/bastdus/Deskercise/commit/8e4d218dbc35f8a068cd460a33d7ac15ca4e06e2))
* say each thing once on the session summary and the profile ([3552f39](https://github.com/bastdus/Deskercise/commit/3552f39d93bf3c204b0b8d853d70756edc3dbee7))
* short absences no longer push reminders back (D84) ([6eae9df](https://github.com/bastdus/Deskercise/commit/6eae9dfcc8a36fa77154ba8d3838ad0cfd6d71f8))
* **ui:** long program names, a quieter Home and fewer settings ([d30e839](https://github.com/bastdus/Deskercise/commit/d30e8399f79f7546958f1b165ab66c8f5ea68510))


### Performance Improvements

* read only the latest goal events for the streak ([36366e7](https://github.com/bastdus/Deskercise/commit/36366e776feacf9b961edb8abd5d97ffa5d66ffe))

## Changelog

All notable changes to this project are documented here. This file is maintained by
[release-please](https://github.com/googleapis/release-please) from
[Conventional Commits](https://www.conventionalcommits.org), and versions follow
[Semantic Versioning](https://semver.org).
