# Rep Coach

A personal gym and running coach for the **12-Week Muscle Gain Program**, installed on an iPhone as a web app (Safari, Share, Add to Home Screen). No account and no server: everything logged stays on the phone.

The full build spec is in [docs/SPEC.md](docs/SPEC.md).

## Where things are

- `data/program.json`: the 12-week plan (schedule, phases, workouts, runs, food targets, research list). Checked against `data/program.schema.json` by the tests, so a new block can replace it without code changes.
- `data/home.json`: the exercises for training at home, each with versions from easy to hard. Checked against `data/home.schema.json` by the tests.
- `src/lib/`: the rules (phases, set counts, session estimate, schedule and day moves, settings storage).
- `src/pages/`, `src/components/`: the screens.
- `tests/`: unit tests for the rules and the program file.

## Commands

```
npm install
npm run dev      # local preview
npm run check    # lint, type check, tests (includes the program.json schema check)
npm run build
```

Every push to `main` runs the checks and publishes the site to GitHub Pages (`.github/workflows/deploy.yml`).

## Milestones

1. Skeleton and plan (done): Today and Plan screens, moving days, settings for start date, weekly days and colours (Deep Sea, or Deep Sea Bloom).
2. Workout flow (done): set screen, logging, rest timer, progression, right-arm rules, warm-up, lighter weeks, gym equipment, backup.
3. Exercise library (done): photos, written guides for the 19 exercises (data/guides), swaps for busy machines, search across free-exercise-db, your own video links.
4. Runs and water (done): guided run timer with colour changes and beeps, run log with how it felt, bike swap, water nudges on rest, monthly sweat check.
5. Progress and food (done): daily log with morning weigh-in, the 4-meal checklist, extra food, creatine and sleep; weekly weight averages with the 2-week calorie check; Progress screen with lifts, right vs left arm, sessions, measurements and photos.
6. Polish and install (offline mode, install guide, help page). Done. The service worker is `sw/sw.js`; the build fills in its file list.
7. Extras. Done so far: the Pantry Planner link (`src/lib/pantry.ts`, `#/meals`): copy the targets there, paste the week's meals here, and log any of its recipes (read from `/pantry-planner/meals.json`). Past workouts to look back at, correct or delete (`#/history`), a note per exercise, missed workouts offered on a free day, and a lighter weight after a set that was too heavy.

## Credits

Training rules and numbers come from the program's research list (shown in the app under Settings). Hydration: ACSM position stand "Exercise and fluid replacement" (2007).
