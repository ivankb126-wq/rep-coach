# Rep Coach: build spec for Claude Code

You are building a personal gym and running coach web app for Ivan (Croatia, iPhone, English UI). It runs his **12-Week Muscle Gain Program** (a Claude doc of that name; Ivan can share it or its content). Every day it tells him what to do, guides each set with pictures and form cues, runs the rest timer, reminds him to drink, logs what he lifted, and decides the next weight for him. It also tracks body weight, runs and the simple food targets.

Ivan's starting point: 28 years old, 173 cm, 66-67 kg, new to lifting, goal is muscle gain plus some running fitness. His **right arm is weaker** after two fractures with long casts, so the app has special one-arm rules (section 3e).

Work in milestones (section 13). After each milestone, stop, summarise what works, and wait for Ivan's go-ahead. Ivan is not a developer: explain anything he must click or configure in plain, step-by-step language. Never use em dashes in text written for Ivan or in the app UI.

---

## 1. Platform and hosting (same as Pantry Planner and Trophy Room)

- **Progressive Web App**, installed on the iPhone home screen from Safari (Share, then Add to Home Screen). Mobile-first, iOS safe areas, works fully offline after first load (the gym may have bad signal). The service worker caches the app, the program and every exercise picture once viewed.
- **Static site, no backend, no accounts, no secrets.** All logs live on the device (IndexedDB), with **Export backup / Import backup** (JSON) in Settings, because iOS can clear website storage. Show a gentle reminder to export once a week.
- **Hosting: GitHub Pages**, deployed by GitHub Actions (`actions/deploy-pages`). Public repo, suggested name `rep-coach`.
- **Stack:** Vite + TypeScript + Preact (or React), plain CSS. Keep dependencies small.
- **Screen on during a workout:** use the Screen Wake Lock API while a workout or run is active. Test it on Ivan's iOS version as an installed app; if it does not hold, tell him and suggest setting Auto-Lock longer during workouts.
- **Timers must survive the phone locking.** Store the start timestamp and compute the remaining time from the clock, never by counting ticks. A PWA cannot reliably sound an alarm while the phone is locked, so: keep the screen on, play a short sound and show a full-screen "Time for set 3" when the app is visible, and show the correct state immediately when reopened. Say this limitation plainly in the app's help page.

## 2. The program as data

The plan lives in `data/program.json`, validated by a JSON schema in CI, so it can be changed or replaced by a new 12-week block later without code changes.

- `weeks`: 12. `schedule`: Mon Gym A, Tue Run, Wed Gym B, Thu Rest, Fri Gym C, Sat Run, Sun Rest. Ivan can move days in the app; the only rule is at least one day between gym sessions (warn, don't block).
- `phases`:

| Weeks | Sets | Target reps in reserve (RIR) | Focus |
|---|---|---|---|
| 1-2 | 2 sets on every exercise | 3 | Learn technique, find starting weights |
| 3-8 | As written below | 1-2; last set of small exercises to 0 | Add reps or weight each session |
| 9-12 | +1 set on every exercise that has 3 | Same as 3-8 | More volume |

- `workouts` (sets for weeks 3-8; `type` is compound or isolation; `side` is both or oneArm; `noFailure` marks lifts where RIR 0 is never allowed):

**Workout A**

| # | Exercise | Sets x reps | Rest | Flags |
|---|---|---|---|---|
| 1 | Back squat (Smith machine allowed) | 3 x 6-10 | 120 s | compound, noFailure, lower |
| 2 | Dumbbell bench press | 3 x 8-12 | 120 s | compound, upper, dumbbell |
| 3 | Lat pulldown | 3 x 8-12 | 120 s | compound, upper |
| 4 | Seated leg curl | 2 x 10-15 | 90 s | isolation, lower |
| 5 | Dumbbell lateral raise | 2 x 12-20 | 90 s | isolation, upper, dumbbell |
| 6 | Incline dumbbell curl | 2 x 10-15 | 90 s | isolation, oneArm, dumbbell |
| 7 | Standing calf raise | 2 x 10-15 | 90 s | isolation, lower |

**Workout B**

| # | Exercise | Sets x reps | Rest | Flags |
|---|---|---|---|---|
| 1 | Romanian deadlift | 3 x 6-10 | 120 s | compound, noFailure, lower |
| 2 | Incline dumbbell press (bench about 30 degrees) | 3 x 8-12 | 120 s | compound, upper, dumbbell |
| 3 | Seated cable row | 3 x 8-12 | 120 s | compound, upper |
| 4 | Bulgarian split squat (dumbbells) | 2 x 8-12 per leg | 90 s | compound, lower, perLeg |
| 5 | Dumbbell lateral raise | 2 x 12-20 | 90 s | isolation, upper, dumbbell |
| 6 | Overhead cable triceps extension | 2 x 10-15 | 90 s | isolation, oneArm |
| 7 | Standing calf raise | 2 x 10-15 | 90 s | isolation, lower |

Calf raise in A and lateral raise in B were added on 2026-12-26 (approved by Ivan), so calves and side shoulders get 4 sets a week. The same exercise in two workouts is written the same in both and shares one history.

**Workout C**

| # | Exercise | Sets x reps | Rest | Flags |
|---|---|---|---|---|
| 1 | Leg press | 3 x 8-12 | 120 s | compound, noFailure, lower |
| 2 | Seated dumbbell shoulder press | 3 x 8-12 | 120 s | compound, upper, dumbbell |
| 3 | Assisted pull-up (or neutral-grip pulldown) | 3 x 6-10 | 120 s | compound, upper, assisted |
| 4 | Machine chest press | 2 x 8-12 | 120 s | compound, upper |
| 5 | Lying leg curl | 2 x 10-15 | 90 s | isolation, lower |
| 6 | Hammer curl | 2 x 10-15 | 90 s | isolation, oneArm, dumbbell |
| 7 | Single-arm cable triceps pushdown | 2 x 10-15 | 90 s | isolation, oneArm |

- `runs`: per week band (both runs the same):

| Weeks | Each run | Total |
|---|---|---|
| 1-3 | 5 min brisk walk, 6 x (2 min jog + 1 min walk), 2 min walk | 25 min |
| 4-6 | 5 min brisk walk, 5 x (4 min jog + 1 min walk) | 30 min |
| 7-9 | 5 min brisk walk, 12 min jog, 2 min walk, 12 min jog | 31 min |
| 10-12 | 5 min brisk walk, 25-30 min continuous easy jog | 30-35 min |

  From week 10, the Saturday run can optionally be 6 x (1 min faster + 2 min easy).
- `nutrition`: 2,800 kcal, protein 120-160 g, fat about 70-80 g, carbs about 400 g, target gain 0.15-0.35 kg per week, creatine 3-5 g daily, sleep 7-9 h.

## 3. Training engine (exact rules; unit-test all of them)

**3a. Effort.** After every set Ivan taps reps in reserve: 0, 1, 2 or 3+. Targets come from the phase. On `noFailure` exercises the 0 chip shows a warning ("Stop 1-2 short on this lift"). On isolation exercises the last set may be 0.

**3b. Double progression.** Each exercise has a rep range. When every working set in a session reaches the top of the range at or above the target RIR, the next session's suggested weight goes up by one step:
- dumbbells: the next dumbbell Ivan's gym has (Settings holds his gym's dumbbell list; default steps of 2 kg),
- barbell, Smith and machines, upper body: +2.5 kg,
- lower body: +5 kg,
- assisted pull-up: 5 kg less assistance.
Otherwise keep the weight and aim for one more rep. Show the rule on the rest screen ("Get 10 reps on all 3 sets and next time is 62.5 kg").

**3c. Week 1 weight finding.** No history yet: ask for a light guess, then after each set suggest the next set's weight from the reps and RIR (too easy: RIR 3+ at the top of the range, go up a step; too hard: below the range, go down a step). Save the last weight as the starting point.

**3b and 3c, added 2026-12-23 (Ivan's OK).** A set is too heavy when it would not reach the bottom of the range at the target effort: reps + (RIR - target RIR, never above 0) is below the range's minimum. Then the next set goes down a step, in any week. When more than half the sets at the starting weight were too heavy, the next session starts a step lighter.

**3d. Stalls and lighter weeks.** If an exercise shows no improvement (same weight, no extra reps) for 3 sessions, show: "Check sleep and food first. If those are fine, drop about 10% and build back up," with a one-tap "Drop 10%". If 3 or more exercises stall in the same week, or Ivan marks joint pain, offer a lighter week with half the sets.

**3e. Right arm rules (oneArm exercises).**
- Every one-arm set starts with the right arm. The set screen shows "Right arm" first, then "Left arm".
- The left arm's rep target is capped at what the right arm just did ("Match the right arm: 11 reps"), even if it could do more.
- Weight is chosen from the right arm.
- Weeks 1-8: an optional extra right-arm-only set on the incline curl and the overhead triceps extension (Settings toggle, default on).
- Progress shows right vs left over time.
- Safety note on these exercises: pain at the old fracture sites, sharp joint pain, numbness or tingling in the hand means stop and see a doctor or physiotherapist.

**3f. Rest.** Default rest from the program: 120 s compounds, 90 s isolations. Buttons: +30 s and Skip. On squats and Romanian deadlifts, an extra "Still out of breath? Take up to 3 min" hint. The rest timer starts when Ivan taps "Done".

**3g. Warm-up.** Before the first exercise of each workout: 5 min easy bike, then two warm-up sets of that exercise at about 50% x 10 and 75% x 5, rounded to weights his gym has. Warm-up sets are logged but never count toward progression.

**3i. Rules added 2026-12-24 (Ivan's OK), from the books he found.** They replace 3b, 3c and 3d where they differ. Numbers live in `program.json` (`rules`).
- **The first set decides.** Only the first set at a weight can change it; fewer reps on later sets is normal tiredness. Too heavy: about 4% lighter per rep short of the range, at least one step, at most 40%. Assisted pull-up: 2.5 kg more help per rep. A first set above the range goes up the same way (at most 20%), not in a session that is light on purpose. Next session starts lighter only when the first set was too heavy.
- **Going up.** Bars, machines and cables: first set at the top of the range, the others at most one rep short, all at the target RIR. Dumbbells, and weights where one step costs more reps than the range is wide: every set at the top, as before.
- **Break.** 14 days or more without a gym workout: the first time back, each exercise is about 10% lighter with half the sets, then back at the old weight if the first set was fine. The 10% is our own careful number; the books only say that strength lasts about 4 weeks and returns fast.
- **Stuck** for 3 sessions: one session about 10% lighter, then back to the same weight.
- **Joint pain.** When finishing, Ivan marks which exercises hurt. Only those are about 10% lighter with half the sets next time. Then one step of 10% back. Hurt twice in a row: suggest a swap, and a doctor or physiotherapist if it lasts for weeks. "Not sure" offers a lighter week, as before.
- **Weekly questions.** Before the first workout of a week, five taps about last week (motivation, sleep, strength, stress, aches). Two or more: offer a lighter week.
- **Practice set.** About every 4 weeks from week 3, on the last set of a small two-sided machine exercise (never one-arm lifts or big lifts): he says at which rep 2 seemed left, then goes to the last good rep. The app shows how close he was. Optional.

**3h. Session estimate.** Show expected time on Today (warm-up + sets x (about 45 s work + rest)).

**3j. Training at home (approved by Ivan 2026-12-26).**

Ivan has no gym for now. Today has a switch, Gym or Home: from now on, or for one day. Data in `data/home.json` (own schema), rules in `src/lib/home.ts`.

- **Same days, same A, B and C**, with exercises for a backpack, bottles filled with sand and a chair. A band with a door anchor and a pull-up bar are optional (Settings, "Your home"); without them the pulldown becomes a row.
- **Calendar:** `segments` in the settings say from which Monday he trains where. In weeks at home the 12-week gym program waits. Runs, food, weigh-ins, lighter weeks and weekly questions keep counting from the start date. If nothing was done yet, the start date becomes this Monday. Days before a switch are never missed.
- **Back at the gym:** the last gym week again; week 1 after 2 gym weeks or fewer, more than 84 days away, or a finished program. From Wednesday on that week starts next Monday, and the days until then are extra. Only gym workouts count for the "14 days off" rule on gym weights, so the first time back is lighter (3i).
- **Versions instead of kilos:** each exercise has versions from easy to hard. The first set at the top of the range with the effort asked for, and the later sets at 80% of the top reps or more: more weight, or the next version after 2 such sessions in a row (1 if the first set had 3+ left). A first set at the top with 3+ left adds about 30% weight (at least 2 steps), also for the next set the same day. All sets on a version below the range: one step easier next time. While learning, one rep closer to the limit than asked is fine. The hardest version stays, with slower lowering.
- **First 6 workouts:** 2 sets, 3 reps in reserve, and the first set can change the version for the next one. Then the sets as written, 1 in reserve, and the extra right-arm set if that is on (curl on A and C, triceps on B).
- **After 24 workouts (about 8 weeks):** 4 sets on every exercise that has 3, like gym weeks 9-12. Not in short workouts.
- **Back of the thighs** starts with a two-leg backpack bend (8 kg); the hip lifts stay as easier versions. The one-leg chair sit has a high-seat version before the full one.
- **He can always pick** an easier or harder version himself before a set.
- **Short or full:** short keeps the first 3 exercises (about 25 minutes).
- **After pain, or 14 days without any workout:** one step easier with half the sets. After pain one step back up at a time.
- **Right arm:** as in 3c, right first and the left matches. Push-ups start on the kitchen counter, with a note about the wrist and the old fracture.
- **Kept apart:** home exercises have their own history and never touch gym weights, main lifts or practice sets. Backups with home workouts are version 2; versions 1 and 2 can be imported.
- Left out on purpose: rows under a table, a towel over a door, dips on a chair.

## 4. Exercise library and visuals

**Pictures.** Use the open **free-exercise-db** dataset (github.com/yuhonas/free-exercise-db): 870+ exercises in JSON, each with muscles, equipment, level and usually 2 photos (start and end position). Images are served from `https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/<id>/0.jpg` and `/1.jpg`.

Every exercise in the plan has a match with 2 photos (checked 5 Dec 2026):

| Plan exercise | Dataset id |
|---|---|
| Back squat | `Barbell_Squat` (Smith: `Smith_Machine_Squat`) |
| Dumbbell bench press | `Dumbbell_Bench_Press` |
| Lat pulldown | `Wide-Grip_Lat_Pulldown` |
| Seated leg curl | `Seated_Leg_Curl` |
| Dumbbell lateral raise | `Side_Lateral_Raise` |
| Incline dumbbell curl | `Incline_Dumbbell_Curl` |
| Romanian deadlift | `Romanian_Deadlift` |
| Incline dumbbell press | `Incline_Dumbbell_Press` |
| Seated cable row | `Seated_Cable_Rows` |
| Bulgarian split squat | `Split_Squat_with_Dumbbells` (closest; check for a rear-foot-elevated version) |
| Overhead cable triceps extension | `Cable_Rope_Overhead_Triceps_Extension` |
| Standing calf raise | `Standing_Calf_Raises` |
| Leg press | `Leg_Press` |
| Seated dumbbell shoulder press | `Dumbbell_Shoulder_Press` |
| Assisted pull-up | `Band_Assisted_Pull-Up` |
| Machine chest press | `Leverage_Chest_Press` |
| Lying leg curl | `Lying_Leg_Curls` |
| Hammer curl | `Hammer_Curls` |
| Single-arm triceps pushdown | `Triceps_Pushdown` |

- **Licensing caution:** the dataset is published as public domain (Unlicense), but an open issue on the repo questions where the photos originally came from. So: **hotlink the images, never copy them into Ivan's repo**, show a small credit line, and keep the app personal. The service worker may cache them on the phone. If an image fails, show "Open in exercise library" linking to the dataset's page.
- Show the two photos side by side; tap to view full screen, swipe between start and end. Later option: replace them with simple original illustrations.

**Written guides (our own words, not the dataset's).** Some dataset instructions are outdated (the squat text still says knees past the toes are harmful). For each of the 19 exercises write `guides/<id>.json`:
- `steps`: 3-5 short steps
- `cue`: one line shown on the set screen ("Big breath and brace, sit down between your heels, thighs to parallel")
- `mistakes`: 3-4 common mistakes
- `muscles`, `equipment`, `tempo` ("2-3 s down, no bounce, up with intent"), `stretchFocus` (where the stretched position is: bottom of a press, top of a pulldown)
- `video`: a YouTube link that Ivan approves (start with a YouTube search link; replace with a specific video once he picks one)
- `swaps`: 1-2 alternatives from the dataset for when a machine is busy

## 5. Hydration

What the research supports (ACSM position stand on exercise and fluid replacement, 2007): start training already hydrated; drinking during exercise is about avoiding a water loss above 2% of body weight (about 1.3 kg for Ivan); sweat rates differ a lot, so weighing before and after training is the way to learn your own needs. The older ACSM guidance suggests about 500 ml of fluid about 2 hours before exercise. No study prescribes drinking after a particular set; the in-workout cue is a convenience nudge, and the app should not present it as more than that.

What the app does:
- Today card: "About 500 ml of water in the 2 hours before training."
- Rest screen: a "few sips of water" chip on the first rest of each exercise, with a +250 ml button and a running total for the session. No fixed target.
- Optional monthly "sweat check": weigh before and after a session (dry, same clothes). Each kg lost is about 1 litre. If he often loses more than about 1% of body weight, suggest drinking more during training.

## 6. Runs

- Run screen: the week's run as a guided interval timer (Jog / Walk blocks with a big countdown, a sound and a large colour change at each switch). Timestamp-based like the rest timer.
- After the run: duration and how it felt (Easy, OK, Hard). If two runs in a row are Hard, suggest repeating the previous week's block.
- Hint: "Easy means you could talk in full sentences." If his legs feel beaten up, offer "Swap for 30 min bike".
- Runs go on non-gym days; if he moves one onto a gym day, remind him to lift first.

## 7. Body weight, food and recovery

- **Morning weigh-in**: one number a day. Show the 7-day average, not single days. Ignore week 1 in the trend (water from more food and creatine) and say so.
- **Every 2 weeks**, compare weekly averages and show one clear instruction:
  - gaining less than 0.15 kg a week: "Add about 200 kcal a day (for example a glass of milk and a slice of bread with peanut butter)", and raise the calorie target by 200,
  - 0.15-0.35 kg a week: "On target, keep going",
  - more than 0.4 kg a week: "Cut about 150-200 kcal a day".
- **Food**: daily checklist of Ivan's 4-meal template (breakfast shake, lunch, afternoon snack, dinner) with kcal and protein per meal from the program doc, plus an optional free entry for kcal and protein. Ring for protein (target 120-160 g) and calories (2,800 to start).
- **Creatine** daily tick (3-5 g). **Sleep** hours (optional), target 7-9.
- **Measurements and photos** every 4 weeks: waist, chest, both upper arms; photos stay on the phone and go in the backup.

## 8. Screens

Bottom tab bar: **Today, Plan, Progress, Exercises**, Settings from the Today header. Match the mockup (section 10).

- **Today**: date and week ("Week 3 of 12"), phase chip, the week strip (Mon to Sun with Gym A, Run, Rest), the day's card: exercise count, hard sets, estimated minutes, the pre-workout water card, the exercise list (sets x reps, rest, last time's best set), big "Start workout" button. On run days the run instead; on rest days: walk suggestion, weigh-in, food checklist.
- **Workout (active set)**: exercise name, muscles and equipment, two photos (tap opens the guide), set list with done sets and the current one, weight and reps steppers prefilled with the suggestion, RIR chips, the one-line cue, "Done, start 2:00 rest". One-arm exercises show Right arm, then Left arm with the matched target.
- **Rest**: dark full screen, large countdown ring, +30 s and Skip, the water chip, "Up next" with target, the progression hint, and a big button that turns amber when rest is over.
- **Exercise guide**: photos, tags, Watch video, tempo, steps, common mistakes, "In your plan" box (sets x reps, rest, failure rule), right-arm note where relevant, swaps.
- **Plan**: the 12 weeks with phases, each day's session, done or missed, moving a day.
- **Progress**: body weight weekly averages with the target band, main lifts since week 1, right vs left arm, sessions and runs done, measurements.
- **Exercises**: the 19 plan exercises, then search across the whole dataset.
- **Settings**: units (kg), gym equipment (dumbbell list, plate sizes, Smith machine yes or no), rest defaults, extra right-arm set toggle, backup export and import, credits (dataset, research list from the program doc), about.

## 9. Extras (after the core, in this order, check with Ivan first)

1. **Pantry Planner link**: share the daily kcal and protein target with Pantry Planner so meal plans hit them.
2. **Next block**: at week 12, export a summary (lifts, weights, body weight trend, stalls) as text Ivan can paste to Claude to plan weeks 13-24, then import the new `program.json`.
3. **Plate calculator** for barbell lifts.
4. **Personal records** celebration (heaviest weight x reps per exercise).
5. **Stats**: total sets per muscle per week, consistency streaks.

## 10. Design: "Deep Sea" (chosen)

Dark navy with a mint to blue gradient, and no pink or purple anywhere. It must not look like Pantry Planner (purple night, pink to orange) or Trophy Room (Neon Tide, dark teal with cyan to violet to pink). The approved screens are in Ivan's design canvas **"Gym app mockup"**, top row (Today, Active set, Rest timer, How to do it, Progress); the row below shows the palettes he compared, and "Deep Sea" is the one he picked. Ask Ivan to share the canvas link or screenshots, and match them.

| Token | Hex | Use |
|---|---|---|
| bg | #0D1424 | App background (deep navy) |
| bg-rest | #081020 | Rest timer and run timer background |
| surface | #152036 | Cards |
| surface-2 | #1B2740 | Photo frames, steppers, neutral chips, ring track |
| border | #22304A | Card borders, dividers, progress track |
| nav | #101A2E | Bottom tab bar |
| ink | #EAF1FF | Main text |
| muted | #9AA8C2 | Secondary text, idle tabs |
| sub | #C3CEE3 | Explanation text |
| gradient | #34E0A1 to #3B82F6 (135 degrees) | Mint to blue (see below) |
| on-gradient | #06121F | Text and icons on the gradient |
| accent | #4FE3B0 | Links, active tab, outline buttons, current set |
| soft | #13304A / #8FD8FF | Muscle tags, "On target" chip, plan box |
| cue | #2B2414 / #FFD9A0 | Form cue and common-mistakes cards (amber) |
| warning | #FFD07A | "Never to failure" text |
| water | #11283A / #A9DDF7, icon and button #6CC7F2 | Water cards and the +250 ml button |

- **Gradient** (mint to blue) is used on: the "REP COACH" wordmark (gradient text), the phase chip, today's day in the week strip, the 12-week progress bar, the Start workout and Done buttons, the selected RIR chip, the rest countdown ring (SVG linear gradient) and the "Time for set 3" button once rest ends, and the current week's bar in Progress. Nowhere else, so it stays special.
- Build the colours as one token set, so another theme could be added later with one setting.
- **Fonts:** Space Grotesk (700) for headings, big numbers, timers and buttons; Inter (400 to 600) for everything you read.
- Numbers you read mid-set (weight, reps, timer) are big: 24 px steppers, 60 px timer.
- Tap targets at least 44 px, one-handed use, high contrast so it reads in a bright gym.
- No emoji; simple stroke icons.

## 11. Quality

- CI: lint, type check, unit tests, schema validation for `program.json` and `guides/*.json`, check that every guide id exists in the dataset, image URL check (report, don't fail).
- Unit tests: phase rules (sets and RIR by week), double progression and increments, week 1 weight finding, stall detection, right-arm cap, timers from timestamps, weekly averages and the 2-week calorie rule, backup round trip.
- Lighthouse PWA check passes. Test at iPhone sizes (375 and 430 px wide), as an installed app, with the phone locking mid-rest.

## 12. What Ivan must do (explain step by step when you reach them)

1. Create an empty public repository (suggested name `rep-coach`) and start a Claude Code session on it.
2. In the repo: Settings, Pages, set Source to "GitHub Actions".
3. Install the app: open the site in Safari, Share, Add to Home Screen.
4. Tell you which dumbbells and plates his gym has, and whether it has a Smith machine.
5. Pick the YouTube videos he likes for each exercise (or keep the search links).

## 13. Milestones

1. **Skeleton and plan**: project setup, Pages deploy, `program.json` from the doc, Today and Plan screens showing the real 12 weeks.
2. **Workout flow**: active set screen, logging, rest timer, wake lock, progression engine, right-arm rules, warm-up sets, backup.
3. **Exercise library**: dataset photos, written guides for the 19 exercises, swaps, Exercises tab.
4. **Runs and water**: guided run timer, run log, water nudges and sweat check.
5. **Progress and food**: weigh-ins and the 2-week rule, food checklist, creatine and sleep, Progress screen, measurements and photos.
6. **Polish and install**: offline mode, iPhone testing, install guide, help page with the timer limitation.
7. **Extras** (section 9), one at a time.

## Research basis

The training and nutrition numbers come from the program doc's research table (Schoenfeld 2016 volume and frequency, Pelland 2025, Robinson 2024 and Refalo 2023 on effort, Schoenfeld 2017 load, Singer 2024 rest, Wolf 2023 range of motion, Schumann 2022 and Lundberg 2022 on cardio, Morton 2018 and Schoenfeld 2018 protein, Schoenfeld 2013 timing, Iraki 2019 and Helms 2023 surplus, ISSN creatine, Lamon 2021 sleep, WHO 2020). Hydration: ACSM position stand "Exercise and fluid replacement" (2007, https://pubmed.ncbi.nlm.nih.gov/17277604/). Keep that list in the app's credits.
