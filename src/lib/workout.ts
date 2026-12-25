// Workout sessions: what is stored, and the per-step suggestions built from history. Pure logic.
import { daysBetween, type ISODate } from './dates';
import {
  buildSteps,
  dropWeight,
  formatClock,
  historyKey,
  isStalled,
  loadKind,
  nextSetWeight,
  planFromLastSession,
  progressSlack,
  readyToProgress,
  restAfter,
  restSecFor,
  roundToGym,
  stepDown,
  stepUp,
  tooHeavy,
  warmupWeight,
  weightText,
  workingSets,
  type GymSettings,
  type LoadKind,
  type NextPlan,
  type NextSet,
  type RestTimer,
  type SessionPerf,
  type Step,
  type WorkSet,
} from './engine';
import type { HomeState } from './home';
import { lastSetToFailureAllowed, phaseForWeek } from './program';
import type { Exercise, Program, WorkoutKey } from './types';

export interface LoggedSet {
  kind: Step['kind'];
  set?: number;
  side?: 'right' | 'left';
  weightKg?: number;
  reps?: number;
  rir?: number;
  /** Practice set: the rep at which he thought 2 were left. `reps` is where he really stopped. */
  guess?: number;
  /** At home: which version of the exercise. */
  level?: string;
  at: number;
}

/** Why an exercise is lighter on purpose today: first time after a break, it hurt last time, or it was stuck. */
export type EasyReason = 'break' | 'pain' | 'stall';

export interface SessionExercise {
  exerciseId: string;
  /** History key: exercise id, plus "@smith" on the Smith machine, or "~<dataset id>" for a swap. */
  key: string;
  /** How the weight is counted. 'home': a version from data/home.json, with its own rules (home.ts). */
  kind: LoadKind | 'home';
  restSec: number;
  /** Planned steps, fixed when the workout starts. */
  steps: Step[];
  sets: LoggedSet[];
  skipped?: boolean;
  /** Lighter on purpose for this session: the weight, why, and the weight to go back to. */
  dropToKg?: number;
  easyFor?: EasyReason;
  returnKg?: number;
  /** This exercise hurt (marked when finishing the workout). */
  pain?: boolean;
  /** He chose to do the last set as a practice set. */
  practice?: boolean;
  /** Swapped for today (machine busy): the swap's dataset id. Its history is kept apart. */
  swapId?: string;
  /** At home: the version planned for today. */
  home?: HomeState;
}

/** A gym exercise: its weight comes from the gym rules. */
export type GymSessionExercise = SessionExercise & { kind: LoadKind };

export const isGymExercise = (se: SessionExercise): se is GymSessionExercise => se.kind !== 'home';

/** History key for a swap, so a leg press never counts as a squat. */
export function swapHistoryKey(exerciseId: string, datasetId: string): string {
  return `${exerciseId}~${datasetId}`;
}

export interface WorkoutSession {
  id: string;
  date: ISODate;
  workout: WorkoutKey;
  /** Done at home. Without it: in the gym. */
  place?: 'home';
  /** Home: only the first exercises. */
  short?: boolean;
  /** Home: reps in reserve asked for that day. */
  targetRir?: number;
  /** Week of the gym program. At home: the week on the calendar. */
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
  /** Earlier workouts, to start lighter after a break or after pain. */
  sessions?: WorkoutSession[];
}

/** Half the sets: a lighter week, the first time back after a break, or an exercise that hurt. */
export const halfSets = (s: { lighter: boolean }, se: SessionExercise) => s.lighter || se.easyFor === 'break' || se.easyFor === 'pain';

export function newSession(p: Program, workout: WorkoutKey, date: ISODate, week: number, o: StartOptions, now: number, id: string): WorkoutSession {
  const exercises = p.workouts[workout].exercises.map((ex, i): SessionExercise => {
    const kind = loadKind(ex, o.gym);
    const key = historyKey(ex, kind);
    const easy = o.sessions ? easierFor(p, ex, kind, key, o.gym, o.sessions, date, week) : null;
    return {
      exerciseId: ex.id,
      key,
      kind,
      restSec: restSecFor(ex, o.rest),
      steps: buildSteps(p, ex, week, { first: i === 0, extraRightArm: o.extraRightArm, lighter: o.lighter || easy !== null }),
      sets: [],
      ...(easy ? { easyFor: easy.reason, dropToKg: easy.dropToKg, returnKg: easy.returnKg } : {}),
    };
  });
  return { id, date, workout, week, lighter: o.lighter, startedAt: now, current: 0, exercises };
}

/** "52:10", then "1 h 05 min". A workout left open for hours has no useful time. */
export function elapsedText(ms: number): string {
  const min = Math.floor(Math.max(0, ms) / 60_000);
  if (min >= 300) return 'over 5 h';
  if (min >= 60) return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
  return formatClock(ms / 1000);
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

/**
 * The bike and warm-up sets belong to whichever exercise is done first. Moves them (with a bike already
 * done) to that exercise, as long as no other set has been logged. Changes `s`: pass a copy.
 */
export function moveWarmup(s: WorkoutSession, to: number) {
  if (s.exercises.some((e) => e.sets.some((x) => x.kind !== 'bike'))) return;
  const from = s.exercises.findIndex((e) => e.steps.some((x) => x.kind === 'bike' || x.kind === 'warmup'));
  const a = s.exercises[from];
  const b = s.exercises[to];
  if (!a || !b || a === b) return;
  const isWarm = (x: Step) => x.kind === 'bike' || x.kind === 'warmup';
  b.steps = [...a.steps.filter(isWarm), ...b.steps];
  a.steps = a.steps.filter((x) => !isWarm(x));
  b.sets = [...a.sets, ...b.sets];
  a.sets = [];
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
  easyFor?: EasyReason;
  returnKg?: number;
  pain?: boolean;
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
      return [
        {
          date: s.date,
          week: s.week,
          sets,
          leftSets,
          ...(se.easyFor && se.returnKg !== undefined ? { easyFor: se.easyFor, returnKg: se.returnKg } : {}),
          ...(se.pain ? { pain: true } : {}),
        },
      ];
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
  const back = returnPlan(p, ex, kind, gym, history, workingSets(p, ex, week, lighter));
  if (back) return back;
  const plan = planFromLastSession(p, ex, kind, gym, last.week, last.sets, workingSets(p, ex, week, lighter));
  if (!lighter || !plan?.increased) return plan;
  // A lighter week keeps the same weights. The step up comes after it.
  return { weightKg: (last.sets[last.sets.length - 1] as WorkSet).weightKg, increased: false, targetReps: plan.targetReps.map(() => ex.reps.max) };
}

/**
 * After a session that was lighter on purpose and went fine: back to the usual weight. After pain only one
 * drop is undone, so he does not jump back to the full weight after several lighter sessions.
 */
function returnPlan(p: Program, ex: Exercise, kind: LoadKind, gym: GymSettings, history: ExerciseHistory[], sets: number): NextPlan | null {
  const last = history[history.length - 1] as ExerciseHistory;
  const first = last.sets[0] as WorkSet;
  const to = last.returnKg;
  if (to === undefined || last.pain || tooHeavy(ex, first, phaseForWeek(p, last.week).rir.min)) return null;
  const lighterThan = (a: number, b: number) => (kind === 'assisted' ? a > b : a < b);
  if (!lighterThan(first.weightKg, to)) return null;
  let kg = to;
  if (last.easyFor === 'pain') {
    const factor = 1 - p.rules.stall.dropPercent / 100;
    const undone = roundToGym(kind, kind === 'assisted' ? first.weightKg * factor : first.weightKg / factor, gym);
    kg = lighterThan(first.weightKg, undone) ? undone : stepUp(p, ex, kind, first.weightKg, gym);
    if (lighterThan(to, kg)) kg = to;
  }
  const before = [...history].reverse().find((h) => h.sets[0]?.weightKg === kg);
  const targetReps = Array.from({ length: sets }, (_, i) => {
    const prev = before?.sets[i] ?? before?.sets[before.sets.length - 1];
    return Math.min(ex.reps.max, Math.max(ex.reps.min, prev ? prev.reps + 1 : ex.reps.min));
  });
  return { weightKg: kg, increased: false, returned: true, from: first.weightKg, targetReps };
}

/** About 10% lighter. With small weights that rounds back to the same weight: then one step, if there is one. */
function dropFrom(p: Program, ex: Exercise, kind: LoadKind, kg: number, gym: GymSettings, percent: number): number | null {
  const drop = dropWeight(p, kind, kg, gym, percent);
  if (kind === 'assisted' ? drop > kg : drop < kg) return drop;
  const step = stepDown(p, ex, kind, kg, gym);
  return step !== kg && step > 0 ? step : null;
}

/** Strength at home does not keep him used to the gym weights, so for those only gym workouts count. */
export const gymOnly = (sessions: WorkoutSession[]) => sessions.filter((s) => s.place !== 'home');

/** The longest gap without a finished workout between two dates, in days. */
export function longestGap(sessions: WorkoutSession[], from: ISODate, to: ISODate): number {
  const dates = sessions.filter((s) => s.finishedAt !== undefined && s.date > from && s.date < to).map((s) => s.date);
  const all = [from, ...dates.sort(), to];
  return Math.max(...all.slice(1).map((d, i) => daysBetween(all[i] as ISODate, d)));
}

export interface Easier {
  reason: 'break' | 'pain';
  dropToKg: number;
  returnKg: number;
  /** Days without a gym workout, for a break. */
  days: number;
}

/** Lighter with half the sets: it hurt last time, or this is the first time since a break of 2 weeks or more. */
export function easierFor(p: Program, ex: Exercise, kind: LoadKind, key: string, gym: GymSettings, sessions: WorkoutSession[], date: ISODate, week: number): Easier | null {
  const h = historyFor(sessions, key);
  const last = h[h.length - 1];
  if (!last) return null;
  const days = longestGap(gymOnly(sessions), last.date, date);
  if (last.pain) {
    const used = (last.sets[0] as WorkSet).weightKg;
    return { reason: 'pain', dropToKg: dropFrom(p, ex, kind, used, gym, p.rules.stall.dropPercent) ?? used, returnKg: last.returnKg ?? used, days };
  }
  if (days < p.rules.break.days) return null;
  const plan = planForNext(p, ex, kind, gym, h, week, false) as NextPlan;
  // The step up he earned before the break can wait until he is back.
  const usual = plan.increased ? (plan.from as number) : plan.weightKg;
  return { reason: 'break', dropToKg: dropFrom(p, ex, kind, usual, gym, p.rules.break.dropPercent) ?? usual, returnKg: usual, days };
}

/** How many times in a row this exercise hurt. */
export function painStreak(history: { pain?: boolean }[]): number {
  let n = 0;
  for (let i = history.length - 1; i >= 0 && history[i]?.pain; i--) n++;
  return n;
}

// ---------- Practice set ----------

/** Machine exercises that are safe to take to the last rep: small, both sides, not in a session that is light on purpose. */
export function practiceDue(p: Program, s: WorkoutSession, se: SessionExercise, sessions: WorkoutSession[], skippedOn: ISODate | null): boolean {
  if (!isGymExercise(se)) return false;
  const ex = exerciseById(p, se.exerciseId);
  const step = currentStep(se);
  if (step?.kind !== 'work' || step.set !== step.of || step.of < 2) return false;
  if (se.kind !== 'machine' || ex.side !== 'both' || !lastSetToFailureAllowed(p, ex, s.week)) return false;
  if (halfSets(s, se) || se.easyFor || s.exercises.some((e) => e !== se && (e.practice || e.sets.some((x) => x.guess !== undefined)))) return false;
  if (skippedOn !== null && daysBetween(skippedOn, s.date) < 7) return false;
  const done = sessions.filter((x) => x.id !== s.id && x.exercises.some((e) => e.sets.some((y) => y.guess !== undefined))).map((x) => x.date);
  return done.every((d) => daysBetween(d, s.date) >= p.rules.practiceEveryDays);
}

/** What the practice set showed: how many reps were really left when he thought 2 were. */
export function practiceResult(set: LoggedSet | undefined): string | null {
  if (set?.guess === undefined || set.reps === undefined) return null;
  const left = Math.max(0, set.reps - set.guess);
  const said = `Practice set: you thought 2 were left, and there ${left === 1 ? 'was' : 'were'} ${left}.`;
  if (left >= 1 && left <= 3) return `${said} Well judged, so trust that feeling.`;
  if (left > 3) return `${said} When it feels like 2 left, you can usually do ${left - 2} more.`;
  return `${said} When it feels like 2 left, you are already at your limit, so stop a little earlier.`;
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
  se: GymSessionExercise;
  week: number;
  gym: GymSettings;
  history: ExerciseHistory[];
  /** Half the sets: a lighter week, or this exercise is lighter on purpose. */
  lighter: boolean;
}

function rirText(p: Program, week: number): string {
  const r = phaseForWeek(p, week).rir;
  return r.min === r.max ? `about ${r.min}` : `${r.min}-${r.max}`;
}

const targetRir = (c: SuggestContext) => phaseForWeek(c.p, c.week).rir.min;

function lastLogged(se: SessionExercise, pred: (s: LoggedSet) => boolean): LoggedSet | undefined {
  for (let i = se.sets.length - 1; i >= 0; i--) if (pred(se.sets[i] as LoggedSet)) return se.sets[i];
  return undefined;
}

/** The next working set's weight, from the sets done so far in this session. */
function nextFrom(c: SuggestContext, done: WorkSet[]): NextSet {
  const up = c.history.length === 0 ? 'finding' : c.lighter || c.se.dropToKg !== undefined ? 'no' : 'normal';
  return nextSetWeight(c.p, c.ex, c.se.kind, c.gym, done, targetRir(c), up);
}

const EASY_TEXT: Record<EasyReason, string> = {
  break: ' Lighter on purpose: your first time back.',
  pain: ' Lighter on purpose: it hurt last time.',
  stall: ' Lighter on purpose today.',
};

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
  const done = progressionSets(se);
  const next = done.length ? nextFrom(c, done) : null;
  const base = `Target ${range} reps, ${rirText(p, c.week)} in reserve.`;
  if (!finding) {
    const plan = planForNext(p, ex, se.kind, c.gym, c.history, c.week, c.lighter);
    const lastH = c.history[c.history.length - 1];
    const lastReps = lastH?.sets[step.set - 1]?.reps ?? lastH?.sets[lastH.sets.length - 1]?.reps;
    const weight = next?.weightKg ?? se.dropToKg ?? plan?.weightKg ?? null;
    const changed = next !== null && next.change !== 'same';
    const reps = se.dropToKg !== undefined || changed ? ex.reps.min : (plan?.targetReps[step.set - 1] ?? ex.reps.min);
    let lastText = '';
    if (next?.change === 'down') lastText = ' A bit lighter, so you stay in the rep range.';
    else if (next?.change === 'up') lastText = ' A bit heavier: the last set was above the range.';
    else if (se.dropToKg !== undefined) lastText = se.easyFor && !next ? EASY_TEXT[se.easyFor] : '';
    else if (plan?.increased || plan?.lowered || plan?.returned) {
      if (!next && plan.from !== undefined) {
        const from = weightText(se.kind, plan.from);
        if (plan.increased) lastText = ` Up from ${from}: you reached ${ex.reps.max} reps.`;
        else lastText = plan.lowered ? ` Down from ${from}: last time was too heavy.` : ` Back up from ${from}, after the lighter day.`;
      }
    } else if (lastReps !== undefined) lastText = ` Last time: ${lastReps} reps.`;
    return { weightKg: weight, reps, target: base + lastText, finding };
  }
  if (next) {
    const prev = done[done.length - 1] as WorkSet;
    return { weightKg: next.weightKg, reps: Math.min(ex.reps.max, Math.max(ex.reps.min, prev.reps)), target: base, finding };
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
  const target = targetRir(c);
  const finding = c.history.length === 0;

  if (!workStepsLeft) {
    const now: ExerciseHistory = { date: '', week: c.week, sets: done, leftSets: [], ...(se.easyFor && se.returnKg !== undefined ? { easyFor: se.easyFor, returnKg: se.returnKg } : {}) };
    const plan = planForNext(p, ex, se.kind, c.gym, [...c.history, now], c.week, false);
    if (!plan) return null;
    const kg = weightText(se.kind, plan.weightKg);
    if (plan.returned) return `Next time: back up to ${kg}.`;
    if (plan.increased && done.every((s) => s.reps >= ex.reps.max)) return done.length > 1 ? `Every set hit ${ex.reps.max} reps${arm}. Next time: ${kg}.` : `You hit ${ex.reps.max} reps${arm}. Next time: ${kg}.`;
    if (plan.increased) return `The first set hit ${ex.reps.max} reps${arm} and the others were within one. Next time: ${kg}.`;
    if (plan.lowered) return `That was heavy. Next time: go down to ${kg} and build up from there.`;
    if (done.every((s) => s.reps >= ex.reps.max)) return `Next time: stay at ${kg} and finish each set with about ${target} left.`;
    return `Next time: stay at ${kg} and aim for one more rep.`;
  }
  const next = nextFrom(c, done);
  const kg = weightText(se.kind, next.weightKg);
  const onlyTired = next.change === 'same' && done.length > 1 && tooHeavy(ex, last, target);
  if (onlyTired) return `Fewer reps now is normal tiredness. Stay at ${kg}.`;
  if (finding) {
    if (next.change === 'up') return `That looked easy: try ${kg} on the next set.`;
    if (next.change === 'down') return `${last.reps < ex.reps.min ? 'Below the range' : 'Too close to your limit'}: go down to ${kg} on the next set.`;
    if (last.rir < target) return `Stay at ${kg}, but stop with about ${target} reps left.`;
    return `Good weight: stay at ${kg}.`;
  }
  if (next.change === 'down') return `Too heavy today: go down to ${kg} on the next set, so you stay in the rep range.`;
  if (next.change === 'up') return `That was light: go up to ${kg} on the next set.`;
  if (se.easyFor) return `Easy on purpose today. Stay at ${kg}.`;
  const up = weightText(se.kind, stepUp(p, ex, se.kind, last.weightKg, c.gym));
  const slack = progressSlack(p, ex, se.kind, last.weightKg, c.gym);
  const top = ex.reps.max;
  // Still possible today, or the rule for a next time.
  if (readyToProgress(p, ex, c.week, done, slack)) {
    return slack ? `The first set hit ${top}. Get at least ${top - slack} on the others${arm} and next time is ${up}.` : `Get ${top} reps on all ${n} sets${arm} and next time is ${up}.`;
  }
  return `Next step up is ${up}: ${slack ? `once the first set hits ${top} reps and the others at least ${top - slack}` : `once all ${n} sets hit ${top} reps`}${arm}.`;
}

/** What to do about a stall: one session about 10% lighter, then back to the same weight. */
export function dropSuggestion(c: SuggestContext): { dropToKg: number; returnKg: number } | null {
  const w = plannedWorkingWeight(c);
  if (w === null) return null;
  const drop = dropFrom(c.p, c.ex, c.se.kind, w, c.gym, c.p.rules.stall.dropPercent);
  return drop === null ? null : { dropToKg: drop, returnKg: w };
}

/** Label for a step in the set list and on the rest screen. */
export function stepLabel(step: Step): string {
  switch (step.kind) {
    case 'bike':
      return step.home ? 'Warm-up' : 'Bike';
    case 'warmup':
      return `Warm-up ${step.index}`;
    case 'work':
      return step.side ? `Set ${step.set} ${step.side}` : `Set ${step.set}`;
    case 'extraRight':
      return 'Extra right';
  }
}

export const setsText = (n: number) => `${n} ${n === 1 ? 'set' : 'sets'}`;

export const workSetCount = (s: WorkoutSession) => s.exercises.reduce((n, e) => n + e.sets.filter((x) => x.kind === 'work' || x.kind === 'extraRight').length, 0);
