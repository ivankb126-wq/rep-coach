// Numbers for the Progress screen (spec 8). Pure logic.
import { addDays, type ISODate } from './dates';
import { formatKg, historyKey, loadKind, type GymSettings, type WorkSet } from './engine';
import { allExercises } from './program';
import type { RunSession } from './run';
import { beforeSwitch, isGym, programEnd, sessionsOn, type PlanSettings } from './schedule';
import { home, homeHistory, homeSetText, type HomeEntry, type HomeSet } from './home';
import { isRunDone, isWorkoutDone } from './status';
import type { Program, WorkoutKey } from './types';
import { bestSet, historyFor, type WorkoutSession } from './workout';

export interface LiftRow {
  id: string;
  name: string;
  from: string;
  to: string;
  sessions: number;
}

function setText(s: WorkSet, assisted: boolean, withReps: boolean): string {
  const w = assisted ? `${formatKg(s.weightKg)} kg help` : `${formatKg(s.weightKg)} kg`;
  return withReps ? `${w} × ${s.reps}` : w;
}

/** First and latest best set of each compound lift (spec: "main lifts since week 1"). Swapped sessions are kept apart. */
export function mainLifts(p: Program, gym: GymSettings, sessions: WorkoutSession[]): LiftRow[] {
  const out: LiftRow[] = [];
  for (const ex of allExercises(p)) {
    if (ex.type !== 'compound') continue;
    const kind = loadKind(ex, gym);
    const h = historyFor(sessions, historyKey(ex, kind));
    const first = h[0];
    const last = h[h.length - 1];
    if (!first || !last) continue;
    const a = bestSet(first, kind);
    const b = bestSet(last, kind);
    const sameWeight = a.weightKg === b.weightKg;
    out.push({ id: ex.id, name: ex.name, from: setText(a, kind === 'assisted', sameWeight), to: setText(b, kind === 'assisted', sameWeight), sessions: h.length });
  }
  return out;
}

export interface ArmRow {
  id: string;
  name: string;
  /** Right arm: first and latest best set. */
  rightFrom: string;
  rightTo: string;
  /** Left arm, latest best set (it follows the right arm). */
  leftTo: string | null;
}

/** Right vs left arm on the one-arm exercises (spec 3e: the right arm leads, the left is matched). */
export function armRows(p: Program, gym: GymSettings, sessions: WorkoutSession[]): ArmRow[] {
  const out: ArmRow[] = [];
  for (const ex of allExercises(p)) {
    if (ex.side !== 'oneArm') continue;
    const kind = loadKind(ex, gym);
    const h = historyFor(sessions, historyKey(ex, kind));
    const first = h[0];
    const last = h[h.length - 1];
    if (!first || !last) continue;
    const left = last.leftSets.length ? bestSet({ ...last, sets: last.leftSets }, kind) : null;
    out.push({
      id: ex.id,
      name: ex.name,
      rightFrom: setText(bestSet(first, kind), false, true),
      rightTo: setText(bestSet(last, kind), false, true),
      leftTo: left ? setText(left, false, true) : null,
    });
  }
  return out;
}

export interface Counts {
  gymDone: number;
  gymPlanned: number;
  runsDone: number;
  runsPlanned: number;
}

/** Sessions done against sessions planned from the start up to `today` (a day still to come today counts only once done). */
export function sessionCounts(p: Program, s: PlanSettings, sessions: WorkoutSession[], runs: RunSession[], today: ISODate): Counts {
  const c: Counts = { gymDone: 0, gymPlanned: 0, runsDone: 0, runsPlanned: 0 };
  const end = programEnd(p, s);
  for (let d = s.startDate; d <= today && d <= end; d = addDays(d, 1)) {
    const list = sessionsOn(s, d);
    const counts = d < today && !beforeSwitch(s, d);
    for (const k of list.filter(isGym) as WorkoutKey[]) {
      const done = isWorkoutDone(sessions, d, k);
      if (counts || done) c.gymPlanned++;
      if (done) c.gymDone++;
    }
    if (list.includes('run')) {
      const done = isRunDone(runs, d);
      if (counts || done) c.runsPlanned++;
      if (done) c.runsDone++;
    }
  }
  return c;
}

const homeText = (id: string, x: HomeSet) => {
  const ex = home.exercises.find((e) => e.id === id);
  return ex ? homeSetText(ex, { level: x.level, weightKg: x.kg, reps: x.reps }) : '';
};

/** The set that shows the session: most reps on the hardest version he used. */
function homeBest(id: string, sets: HomeSet[]): HomeSet {
  const levels = home.exercises.find((e) => e.id === id)?.levels.map((l) => l.id) ?? [];
  return [...sets].sort((a, b) => levels.indexOf(b.level) - levels.indexOf(a.level) || b.kg - a.kg || b.reps - a.reps)[0] as HomeSet;
}

/** First and latest best set of each home exercise. Never compared with the gym weights. */
export function homeRows(sessions: WorkoutSession[]): LiftRow[] {
  return home.exercises.flatMap((ex): LiftRow[] => {
    const h = homeHistory(sessions, ex.id);
    const first = h[0];
    const last = h[h.length - 1];
    if (!first || !last) return [];
    return [{ id: ex.id, name: ex.name, from: homeText(ex.id, homeBest(ex.id, first.sets)), to: homeText(ex.id, homeBest(ex.id, last.sets)), sessions: h.length }];
  });
}

/** Right vs left arm on the one-arm home exercises. */
export function homeArmRows(sessions: WorkoutSession[]): ArmRow[] {
  return home.exercises
    .filter((e) => e.side === 'oneArm')
    .flatMap((ex): ArmRow[] => {
      const h = homeHistory(sessions, ex.id);
      const first = h[0];
      const last = h[h.length - 1] as HomeEntry;
      if (!first) return [];
      return [{ id: ex.id, name: ex.name, rightFrom: homeText(ex.id, homeBest(ex.id, first.sets)), rightTo: homeText(ex.id, homeBest(ex.id, last.sets)), leftTo: last.leftSets.length ? homeText(ex.id, homeBest(ex.id, last.leftSets)) : null }];
    });
}
