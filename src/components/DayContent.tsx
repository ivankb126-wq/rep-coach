import { addDays, formatLong, type ISODate } from '../lib/dates';
import { dayTitle } from '../lib/labels';
import { describeRun, phaseForWeek, runForWeek, summarizeWorkout } from '../lib/program';
import { runIndexInWeek, sessionsOn, type PlanSettings } from '../lib/schedule';
import type { Program, SessionKey, WorkoutKey } from '../lib/types';
import { ExerciseRow } from './ExerciseRow';
import { IconDrop, IconWalk } from './icons';

interface Props {
  p: Program;
  settings: PlanSettings & { extraRightArmSet: boolean; lighterWeeks: number[] };
  date: ISODate;
  week: number;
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

/** Totals for the day's sessions, for the stats line (spec 8 Today). */
export function dayStats(p: Program, settings: Props['settings'], date: ISODate, week: number, easy: EasyMap = {}): DayStats | null {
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
      const s = summarizeWorkout(p, p.workouts[k], week, settings.extraRightArmSet, settings.lighterWeeks.includes(week), Object.keys(easy));
      exercises += s.exercises;
      hardSets += s.hardSets;
      minutes += s.minutes;
      minutesMax += s.minutes;
    }
  }
  return { exercises, hardSets, minutes, ...(minutesMax !== minutes ? { minutesMax } : {}) };
}

export function DayContent({ p, settings, date, week, runLink, easy = {} }: Props) {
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
              <b>Before you go:</b> {p.hydration.beforeTraining.replace(/^About/, 'about')}
            </div>
          </div>
          <div class="soft-card">
            <b>Effort this week:</b> {settings.lighterWeeks.includes(week) ? 'easier than usual. Stop every set with a few reps to spare.' : phaseForWeek(p, week).effort}
          </div>
        </>
      )}
      {gym.map((k) => (
        <WorkoutList key={k} p={p} k={k} week={week} extraRightArm={settings.extraRightArmSet} lighter={settings.lighterWeeks.includes(week)} easy={easy} showTitle={multi} />
      ))}
      {hasRun && <RunCard p={p} settings={settings} date={date} week={week} showSameDay={gym.length > 0} runLink={runLink === true} />}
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
  return (
    <>
      <div class="card">
        <div class="card-title">Week {week} run</div>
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
      {showSameDay && <div class="cue-card">{p.runNotes.sameDay}</div>}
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

