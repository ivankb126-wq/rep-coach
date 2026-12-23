// Workout sessions: what is stored, and the per-step suggestions built from history. Pure logic.
import type { ISODate } from './dates';
import {
  buildSteps,
  dropWeight,
  findNextSetWeight,
  historyKey,
  isStalled,
  loadKind,
  planFromLastSession,
  readyToProgress,
  restAfter,
  restSecFor,
  roundToGym,
  stepDown,
  stepUp,
  warmupWeight,
  weightText,
  workingSets,
  type GymSettings,
  type LoadKind,
  type NextPlan,
  type RestTimer,
  type SessionPerf,
  type Step,
  type WorkSet,
} from './engine';
import { phaseForWeek } from './program';
import type { Exercise, Program, WorkoutKey } from './types';

export interface LoggedSet {
  kind: Step['kind'];
  set?: number;
  side?: 'right' | 'left';
  weightKg?: number;
  reps?: number;
  rir?: number;
  at: number;
}

export interface SessionExercise {
  exerciseId: string;
  /** History key: exercise id, plus "@smith" on the Smith machine, or "~<dataset id>" for a swap. */
  key: string;
  kind: LoadKind;
  restSec: number;
  /** Planned steps, fixed when the workout starts. */
  steps: Step[];
  sets: LoggedSet[];
  skipped?: boolean;
  /** Weight after "Drop 10%" for this session. */
  dropToKg?: number;
  /** Swapped for today (machine busy): the swap's dataset id. Its history is kept apart. */
  swapId?: string;
}

/** History key for a swap, so a leg press never counts as a squat. */
export function swapHistoryKey(exerciseId: string, datasetId: string): string {
  return `${exerciseId}~${datasetId}`;
}

export interface WorkoutSession {
  id: string;
  date: ISODate;
  workout: WorkoutKey;
  week: number;
  lighter: boolean;
  startedAt: number;
  finishedAt?: number;
  jointPain?: boolean;
  /** Index of the exercise on screen. */
  current: number;
  rest?: RestTimer & { exercise: number };
  exercises: SessionExercise[];
  /** Water logged with the +250 ml button. */
  waterMl?: number;
  /** Optional monthly sweat check: weight before and after (spec 5). */
  sweat?: { beforeKg: number; afterKg?: number };
}

export interface StartOptions {
  extraRightArm: boolean;
  lighter: boolean;
  gym: GymSettings;
  rest: { compound: number | null; isolation: number | null };
}

export function newSession(p: Program, workout: WorkoutKey, date: ISODate, week: number, o: StartOptions, now: number, id: string): WorkoutSession {
  const exercises = p.workouts[workout].exercises.map((ex, i): SessionExercise => {
    const kind = loadKind(ex, o.gym);
    return {
      exerciseId: ex.id,
      key: historyKey(ex, kind),
      kind,
      restSec: restSecFor(ex, o.rest),
      steps: buildSteps(p, ex, week, { first: i === 0, extraRightArm: o.extraRightArm, lighter: o.lighter }),
      sets: [],
    };
  });
  return { id, date, workout, week, lighter: o.lighter, startedAt: now, current: 0, exercises };
}

export function exerciseById(p: Program, id: string): Exercise {
  for (const k of ['A', 'B', 'C'] as const) {
    const ex = p.workouts[k].exercises.find((e) => e.id === id);
    if (ex) return ex;
  }
  throw new Error(`Unknown exercise ${id}`);
}

export function isExerciseDone(se: SessionExercise): boolean {
  return se.skipped === true || se.sets.length >= se.steps.length;
}

export function isSessionComplete(s: WorkoutSession): boolean {
  return s.exercises.every(isExerciseDone);
}

/** The next exercise still to do, starting from the given index and wrapping around. */
export function nextOpenExercise(s: WorkoutSession, from: number): number | null {
  const n = s.exercises.length;
  for (let i = 0; i < n; i++) {
    const idx = (from + i) % n;
    if (!isExerciseDone(s.exercises[idx] as SessionExercise)) return idx;
  }
  return null;
}

export function currentStep(se: SessionExercise): Step | undefined {
  return se.steps[se.sets.length];
}

/** Working sets that count for progression: right arm (or both), never warm-ups or the extra right-arm set. */
export function progressionSets(se: SessionExercise): WorkSet[] {
  return se.sets
    .filter((s) => s.kind === 'work' && s.side !== 'left' && s.weightKg !== undefined && s.reps !== undefined)
    .map((s) => ({ weightKg: s.weightKg as number, reps: s.reps as number, rir: s.rir ?? 3 }));
}

export function totalSteps(s: WorkoutSession): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const e of s.exercises) {
    total += e.skipped ? e.sets.length : e.steps.length;
    done += e.sets.length;
  }
  return { done, total };
}

/** Rest to start after logging the step just done. */
export function restAfterLogging(p: Program, s: WorkoutSession, exIndex: number, step: Step): number {
  const se = s.exercises[exIndex] as SessionExercise;
  const exerciseFinished = se.sets.length >= se.steps.length;
  const others = s.exercises.some((e, i) => i !== exIndex && !isExerciseDone(e));
  const lastOfWorkout = exerciseFinished && !others;
  return restAfter(p, step, se.restSec, lastOfWorkout);
}

// ---------- History ----------

export interface ExerciseHistory {
  date: ISODate;
  week: number;
  sets: WorkSet[];
  leftSets: WorkSet[];
}

/** Finished sessions with at least one working set for this key, oldest first. */
export function historyFor(sessions: WorkoutSession[], key: string, beforeId?: string): ExerciseHistory[] {
  return sessions
    .filter((s) => s.finishedAt !== undefined && s.id !== beforeId)
    .sort((a, b) => a.startedAt - b.startedAt)
    .flatMap((s) => {
      const se = s.exercises.find((e) => e.key === key);
      if (!se) return [];
      const sets = progressionSets(se);
      if (sets.length === 0) return [];
      const leftSets = se.sets
        .filter((x) => x.kind === 'work' && x.side === 'left' && x.weightKg !== undefined && x.reps !== undefined)
        .map((x) => ({ weightKg: x.weightKg as number, reps: x.reps as number, rir: x.rir ?? 3 }));
      return [{ date: s.date, week: s.week, sets, leftSets }];
    });
}

export function perfOf(h: ExerciseHistory): SessionPerf {
  const last = h.sets[h.sets.length - 1] as WorkSet;
  return { weightKg: last.weightKg, reps: h.sets.filter((x) => x.weightKg === last.weightKg).map((x) => x.reps) };
}

export function stalledNow(p: Program, history: ExerciseHistory[], kind: LoadKind): boolean {
  return isStalled(history.map(perfOf), p.rules.stall.sessions, kind === 'assisted');
}

/** Last session's best set: heaviest weight (least assistance), then most reps. */
export function bestSet(h: ExerciseHistory, kind: LoadKind): WorkSet {
  return [...h.sets].sort((a, b) => (kind === 'assisted' ? a.weightKg - b.weightKg : b.weightKg - a.weightKg) || b.reps - a.reps)[0] as WorkSet;
}

export function planForNext(p: Program, ex: Exercise, kind: LoadKind, gym: GymSettings, history: ExerciseHistory[], week: number, lighter: boolean): NextPlan | null {
  const last = history[history.length - 1];
  if (!last) return null;
  const plan = planFromLastSession(p, ex, kind, gym, last.week, last.sets, workingSets(p, ex, week, lighter));
  if (!lighter || !plan?.increased) return plan;
  // A lighter week keeps the same weights. The step up comes after it.
  return { weightKg: (last.sets[last.sets.length - 1] as WorkSet).weightKg, increased: false, targetReps: plan.targetReps.map(() => ex.reps.max) };
}

// ---------- Suggestions for the step on screen ----------

export interface StepSuggestion {
  weightKg: number | null;
  reps: number;
  /** Highest reps allowed (left arm is capped at the right arm). */
  maxReps?: number;
  target: string;
  /** Week 1 weight finding is active: no history yet. */
  finding: boolean;
}

export interface SuggestContext {
  p: Program;
  ex: Exercise;
  se: SessionExercise;
  week: number;
  gym: GymSettings;
  history: ExerciseHistory[];
  /** Lighter week: half the sets. */
  lighter: boolean;
}

function rirText(p: Program, week: number): string {
  const r = phaseForWeek(p, week).rir;
  return r.min === r.max ? `about ${r.min}` : `${r.min}-${r.max}`;
}

function lastLogged(se: SessionExercise, pred: (s: LoggedSet) => boolean): LoggedSet | undefined {
  for (let i = se.sets.length - 1; i >= 0; i--) if (pred(se.sets[i] as LoggedSet)) return se.sets[i];
  return undefined;
}

/** The working weight planned for this session (before any sets). */
export function plannedWorkingWeight(c: SuggestContext): number | null {
  if (c.se.dropToKg !== undefined) return c.se.dropToKg;
  return planForNext(c.p, c.ex, c.se.kind, c.gym, c.history, c.week, c.lighter)?.weightKg ?? null;
}

export function suggestFor(c: SuggestContext, step: Step): StepSuggestion {
  const { p, ex, se } = c;
  const finding = c.history.length === 0;
  const range = `${ex.reps.min}-${ex.reps.max}`;
  if (step.kind === 'bike') return { weightKg: null, reps: 0, target: `${step.minutes} min easy on the bike to warm up.`, finding };

  if (step.kind === 'warmup') {
    const working = plannedWorkingWeight(c);
    if (working !== null) {
      return { weightKg: warmupWeight(se.kind, c.gym, working, step.percent), reps: step.reps, target: `Warm-up: about ${step.percent}% × ${step.reps}. Easy, no effort.`, finding };
    }
    const prev = lastLogged(se, (s) => s.kind === 'warmup');
    // Finding the weight: warm-up 2 goes one step above warm-up 1.
    const up = prev?.weightKg !== undefined ? stepUp(p, ex, se.kind, prev.weightKg, c.gym) : null;
    return {
      weightKg: up,
      reps: step.reps,
      target: `Warm-up ${step.index}: a light weight × ${step.reps}. ${step.index === 1 ? 'Start with something easy.' : 'A bit heavier than the last one.'}`,
      finding,
    };
  }

  if (step.kind === 'work' && step.side === 'left') {
    const right = lastLogged(se, (s) => s.kind === 'work' && s.side === 'right' && s.set === step.set);
    const reps = right?.reps ?? ex.reps.min;
    return { weightKg: right?.weightKg ?? null, reps, maxReps: reps, target: `Match the right arm: ${reps} reps`, finding };
  }

  if (step.kind === 'extraRight') {
    const right = lastLogged(se, (s) => s.kind === 'work' && s.side === 'right');
    return { weightKg: right?.weightKg ?? null, reps: right?.reps ?? ex.reps.min, target: `Extra set for the right arm only, ${range} reps.`, finding };
  }

  // Working set (both sides, or the right arm).
  const prevWork = lastLogged(se, (s) => s.kind === 'work' && s.side !== 'left');
  const base = `Target ${range} reps, ${rirText(p, c.week)} in reserve.`;
  if (!finding) {
    const plan = planForNext(p, ex, se.kind, c.gym, c.history, c.week, c.lighter);
    const lastH = c.history[c.history.length - 1];
    const lastReps = lastH?.sets[step.set - 1]?.reps ?? lastH?.sets[lastH.sets.length - 1]?.reps;
    const weight = prevWork?.weightKg ?? se.dropToKg ?? plan?.weightKg ?? null;
    const reps = se.dropToKg !== undefined ? ex.reps.min : (plan?.targetReps[step.set - 1] ?? ex.reps.min);
    const lastText = lastReps !== undefined && !plan?.increased && se.dropToKg === undefined ? ` Last time: ${lastReps} reps.` : '';
    return { weightKg: weight, reps, target: base + lastText, finding };
  }
  if (prevWork && prevWork.weightKg !== undefined && prevWork.reps !== undefined) {
    const next = findNextSetWeight(p, ex, se.kind, c.gym, { weightKg: prevWork.weightKg, reps: prevWork.reps, rir: prevWork.rir ?? 3 });
    return { weightKg: next.weightKg, reps: Math.min(ex.reps.max, Math.max(ex.reps.min, prevWork.reps)), target: base, finding };
  }
  // First working set ever: start from the last warm-up (75%) if there was one, else a light guess.
  const warm = lastLogged(se, (s) => s.kind === 'warmup');
  const fromWarm = warm?.weightKg !== undefined ? roundToGym(se.kind, warm.weightKg / 0.75, c.gym) : null;
  return { weightKg: fromWarm, reps: ex.reps.min, target: `First time: pick a light weight you could lift about ${ex.reps.max} times. ${base}`, finding };
}

// ---------- Hints for the rest screen ----------

/** "Get 10 reps on all 3 sets and next time is 62.5 kg" (spec 3b), or the week 1 weight-finding hint (3c). */
export function progressionHint(c: SuggestContext): string | null {
  const { p, ex, se } = c;
  const done = progressionSets(se);
  if (done.length === 0) return null;
  const last = done[done.length - 1] as WorkSet;
  const n = workingSets(p, ex, c.week, c.lighter);
  const workStepsLeft = se.steps.slice(se.sets.length).some((s) => s.kind === 'work');
  const arm = ex.side === 'oneArm' ? ' with the right arm' : '';
  const up = stepUp(p, ex, se.kind, last.weightKg, c.gym);
  if (c.history.length === 0 && workStepsLeft) {
    const next = findNextSetWeight(p, ex, se.kind, c.gym, last);
    if (next.change === 'up') return `That looked easy: try ${weightText(se.kind, next.weightKg)} on the next set.`;
    if (next.change === 'down') return `Below the range: go down to ${weightText(se.kind, next.weightKg)} on the next set.`;
    return `Good weight: stay at ${weightText(se.kind, next.weightKg)}.`;
  }
  if (!workStepsLeft) {
    return readyToProgress(p, ex, c.week, done)
      ? `Every set hit ${ex.reps.max} reps${arm}. Next time: ${weightText(se.kind, up)}.`
      : `Next time: stay at ${weightText(se.kind, last.weightKg)} and aim for one more rep.`;
  }
  return `Get ${ex.reps.max} reps on all ${n} sets${arm} and next time is ${weightText(se.kind, up)}.`;
}

export function dropSuggestion(c: SuggestContext): number | null {
  const w = plannedWorkingWeight(c);
  if (w === null) return null;
  const drop = dropWeight(c.p, c.se.kind, w, c.gym);
  if (drop !== w) return drop;
  // With small weights 10% rounds back to the same weight: go one step lighter, if there is one.
  const step = stepDown(c.p, c.ex, c.se.kind, w, c.gym);
  return step !== w && step > 0 ? step : null;
}

/** Label for a step in the set list and on the rest screen. */
export function stepLabel(step: Step): string {
  switch (step.kind) {
    case 'bike':
      return 'Bike';
    case 'warmup':
      return `Warm-up ${step.index}`;
    case 'work':
      return step.side ? `Set ${step.set} ${step.side}` : `Set ${step.set}`;
    case 'extraRight':
      return 'Extra right';
  }
}
