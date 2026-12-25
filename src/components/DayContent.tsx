import { addDays, formatLong, type ISODate } from '../lib/dates';
import { dayTitle } from '../lib/labels';
import { describeRun, phaseForWeek, runForWeek, summarizeWorkout } from '../lib/program';
import { home, homeEasier, homeHistory, homeItems, homeStage, levelOf, planHome, summarizeHome, type HomeItem, type HomeKit, type HomeLevel } from '../lib/home';
import { lighterSets } from '../lib/engine';
import { getSessions } from '../lib/sessions';
import { runIndexInWeek, sessionsOn, trainingOn, weekNumber, type PlanSettings } from '../lib/schedule';
import type { Program, SessionKey, WorkoutKey } from '../lib/types';
import { ExerciseRow } from './ExerciseRow';
import { HomeRow } from './HomeParts';
import { IconDrop, IconWalk } from './icons';

interface Props {
  p: Program;
  settings: PlanSettings & { extraRightArmSet: boolean; lighterWeeks: number[]; homeKit: HomeKit; homeShort: boolean };
  date: ISODate;
  /** Today, with the run still to do while the main button is for the gym: show a link to the run timer. */
  runLink?: boolean;
  easy?: EasyMap;
}

/** Exercises that are lighter today, by id: first time after a break, or it hurt last time. */
export type EasyMap = Record<string, 'break' | 'pain'>;

export interface DayStats {
  exercises: number;
  hardSets: number;
  minutes: number;
  minutesMax?: number;
}

/** The home workout as it would be done on a date: exercises, sets after halving, and the version he is on. */
function homeDay(p: Program, settings: Props['settings'], k: WorkoutKey, date: ISODate, lighter: boolean, short = settings.homeShort) {
  const sessions = getSessions();
  const stage = homeStage(sessions);
  const levels: Record<string, HomeLevel> = {};
  const items = homeItems(k, settings.homeKit, stage.learning, short, stage.volume).map((it): HomeItem => {
    const easy = homeEasier(p, it.ex, settings.homeKit, sessions, date);
    const pos = easy?.pos ?? planHome(it.ex, settings.homeKit, homeHistory(sessions, it.ex.id), it.sets).pos;
    levels[it.ex.id] = levelOf(it.ex, pos.level);
    const half = lighter || easy !== null;
    return { ex: it.ex, sets: half ? lighterSets(p, it.sets) : it.sets, extraRight: it.extraRight === true && settings.extraRightArmSet && !half && !stage.learning };
  });
  return { stage, items, sum: summarizeHome(p, items, levels, settings.extraRightArmSet, false, stage.learning || lighter) };
}

/** Minutes of the full and the short home workout, for the choice on Today. */
export function homeMinutes(p: Program, settings: Props['settings'], k: WorkoutKey, date: ISODate): { full: number; short: number } {
  const lighter = settings.lighterWeeks.includes(weekNumber(settings, date));
  return { full: homeDay(p, settings, k, date, lighter, false).sum.minutes, short: homeDay(p, settings, k, date, lighter, true).sum.minutes };
}

/** Totals for the day's sessions, for the stats line (spec 8 Today). */
export function dayStats(p: Program, settings: Props['settings'], date: ISODate, easy: EasyMap = {}): DayStats | null {
  const week = Math.max(1, weekNumber(settings, date));
  const training = trainingOn(settings, date);
  const list = sessionsOn(settings, date);
  if (list.length === 0) return null;
  let exercises = 0;
  let hardSets = 0;
  let minutes = 0;
  let minutesMax = 0;
  for (const k of list) {
    if (k === 'run') {
      const run = runForWeek(p, week);
      minutes += run.totalMin.min;
      minutesMax += run.totalMin.max;
    } else {
      const s =
        training.place === 'home'
          ? homeDay(p, settings, k, date, settings.lighterWeeks.includes(week)).sum
          : summarizeWorkout(p, p.workouts[k], training.week, settings.extraRightArmSet, settings.lighterWeeks.includes(week), Object.keys(easy));
      exercises += s.exercises;
      hardSets += s.hardSets;
      minutes += s.minutes;
      minutesMax += s.minutes;
    }
  }
  return { exercises, hardSets, minutes, ...(minutesMax !== minutes ? { minutesMax } : {}) };
}

export function DayContent({ p, settings, date, runLink, easy = {} }: Props) {
  const week = Math.max(1, weekNumber(settings, date));
  const training = trainingOn(settings, date);
  const isHome = training.place === 'home';
  const lighter = settings.lighterWeeks.includes(week);
  const stage = homeStage(getSessions());
  const list = sessionsOn(settings, date);
  const gym = list.filter((k): k is WorkoutKey => k !== 'run');
  const hasRun = list.includes('run');
  const multi = list.length > 1;

  if (list.length === 0) return <RestContent p={p} settings={settings} date={date} />;

  return (
    <>
      {gym.length > 0 && (
        <>
          <div class="water-card">
            <IconDrop />
            <div>
              <b>{isHome ? 'Before you start:' : 'Before you go:'}</b> {p.hydration.beforeTraining.replace(/^About/, 'about')}
            </div>
          </div>
          <div class="soft-card">
            <b>{isHome ? 'Effort:' : 'Effort this week:'}</b> {lighter ? 'easier than usual. Stop every set with a few reps to spare.' : isHome ? (stage.learning ? home.learn : home.build).effort : phaseForWeek(p, training.week).effort}
          </div>
        </>
      )}
      {gym.map((k) => (
        isHome ? (
          <HomeList key={k} p={p} settings={settings} k={k} date={date} lighter={lighter} showTitle={multi} />
        ) : (
          <WorkoutList key={k} p={p} k={k} week={training.week} extraRightArm={settings.extraRightArmSet} lighter={lighter} easy={easy} showTitle={multi} />
        )
      ))}
      {hasRun && <RunCard p={p} settings={settings} date={date} week={week} showSameDay={gym.length > 0} runLink={runLink === true} />}
    </>
  );
}

function HomeList({ p, settings, k, date, lighter, showTitle }: { p: Program; settings: Props['settings']; k: WorkoutKey; date: ISODate; lighter: boolean; showTitle: boolean }) {
  const { items } = homeDay(p, settings, k, date, lighter);
  return (
    <>
      {showTitle && <h2 class="section">{p.workouts[k].name}</h2>}
      {lighter && <div class="soft-card"><b>Lighter week:</b> half the sets, same exercises. Then carry on as normal.</div>}
      <div class="card small sub">
        <b class="muted" style="display:block;margin-bottom:2px">Warm-up</b>
        About {home.warmup.minutes} minutes: marching, arm and wrist circles, easy squats and wall push-ups.
      </div>
      <div class="ex-list">
        {items.map((it, i) => (
          <HomeRow key={it.ex.id} ex={it.ex} sets={it.sets} extraRight={it.extraRight === true} n={i + 1} kit={settings.homeKit} date={date} />
        ))}
      </div>
    </>
  );
}

function WorkoutList({ p, k, week, extraRightArm, lighter, easy, showTitle }: { p: Program; k: WorkoutKey; week: number; extraRightArm: boolean; lighter: boolean; easy: EasyMap; showTitle: boolean }) {
  const w = p.workouts[k];
  const first = w.exercises[0];
  return (
    <>
      {showTitle && <h2 class="section">{w.name}</h2>}
      {lighter && <div class="soft-card"><b>Lighter week:</b> half the sets, same weights. Then carry on as normal.</div>}
      <div class="card small sub">
        <b class="muted" style="display:block;margin-bottom:2px">Warm-up</b>
        {p.warmup.bikeMin} min easy bike, then {p.warmup.sets.length} lighter sets of {first?.name.toLowerCase()} (
        {p.warmup.sets.map((s) => `${s.percent}% × ${s.reps}`).join(', ')}).
      </div>
      <div class="ex-list">
        {w.exercises.map((ex, i) => (
          <ExerciseRow key={ex.id} p={p} ex={ex} n={i + 1} week={week} extraRightArm={extraRightArm} lighter={lighter} easy={easy[ex.id]} />
        ))}
      </div>
    </>
  );
}

function RunCard({ p, settings, date, week, showSameDay, runLink }: { p: Program; settings: PlanSettings; date: ISODate; week: number; showSameDay: boolean; runLink: boolean }) {
  const band = runForWeek(p, week);
  const { index, count } = runIndexInWeek(settings, date);
  const showAlt = band.alternative && count > 0 && index === count - 1;
  const isHome = trainingOn(settings, date).place === 'home';
  return (
    <>
      <div class="card">
        <div class="card-title">Week {Math.min(week, p.weeks)} run</div>
        <ul class="run-steps">
          {describeRun(band.blocks).map((line) => (
            <li>
              <span class="dot" />
              <span>{capitalize(line)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div class="soft-card">{p.runNotes.easy}</div>
      {showSameDay && <div class="cue-card">{isHome ? p.runNotes.sameDay.replace('with the gym, lift first and run afterwards', 'with a workout, do the workout first and run afterwards') : p.runNotes.sameDay}</div>}
      {runLink && (
        <a class="btn-outline" style="align-self:flex-start" href="#/run">
          Open the run timer
        </a>
      )}
      {showAlt && band.alternative && (
        <div class="card small sub">
          <b class="muted" style="display:block;margin-bottom:2px">Optional faster run</b>
          {band.alternative.summary}.
        </div>
      )}
      <p class="small muted" style="margin:0">
        {p.runNotes.snack} {p.runNotes.bikeSwap}
      </p>
    </>
  );
}

function RestContent({ p, settings, date }: { p: Program; settings: PlanSettings; date: ISODate }) {
  const next = nextSession(settings, date);
  return (
    <>
      <div class="card" style="display:flex;gap:12px;align-items:center">
        <span class="muted">
          <IconWalk size={28} />
        </span>
        <div>
          <div class="card-title">Recover</div>
          <div class="sub small">{p.restDay.suggestion} Rest is when the muscle grows.</div>
        </div>
      </div>
      {next && (
        <div class="card small">
          <span class="muted">Next up: </span>
          <b>{dayTitle(p, next.list)}</b>
          <span class="muted"> on {formatLong(next.date)}</span>
        </div>
      )}
    </>
  );
}

function nextSession(settings: PlanSettings, date: ISODate): { date: ISODate; list: SessionKey[] } | null {
  for (let i = 1; i <= 7; i++) {
    const d = addDays(date, i);
    const list = sessionsOn(settings, d);
    if (list.length) return { date: d, list };
  }
  return null;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

