// Training engine (spec section 3). Pure functions only, so every rule is unit-tested.
import { lastSetToFailureAllowed, phaseForWeek, setsForWeek, hasExtraRightArmSet } from './program';
import type { Exercise, Program } from './types';

// ---------- Gym equipment and weight steps ----------

export interface GymSettings {
  /** Dumbbells on the rack, kg per dumbbell. */
  dumbbellsKg: number[];
  /** Plate sizes, kg per plate. */
  platesKg: number[];
  /** Empty barbell. */
  barbellKg: number;
  smithMachine: boolean;
  /** Do back squats on the Smith machine (spec 2: allowed to start). */
  squatOnSmith: boolean;
}

export const DEFAULT_GYM: GymSettings = {
  dumbbellsKg: Array.from({ length: 20 }, (_, i) => (i + 1) * 2), // 2 to 40 kg in 2 kg steps
  platesKg: [1.25, 2.5, 5, 10, 15, 20, 25],
  barbellKg: 20,
  smithMachine: true,
  squatOnSmith: true,
};

/**
 * How the weight is counted:
 * dumbbell = one dumbbell; barbell = bar and plates; smith = plates only (Smith bars differ);
 * machine and cable = the stack; assisted = the assistance (less is harder).
 */
export type LoadKind = 'dumbbell' | 'barbell' | 'smith' | 'machine' | 'cable' | 'assisted';

export function loadKind(ex: Exercise, gym: GymSettings): LoadKind {
  if (ex.id === 'back-squat' && gym.smithMachine && gym.squatOnSmith) return 'smith';
  return ex.equipment;
}

/** Key used to keep history apart when the same exercise is done on different equipment. */
export function historyKey(ex: Exercise, kind: LoadKind): string {
  return kind === 'smith' ? `${ex.id}@smith` : ex.id;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function plateStep(gym: GymSettings): number {
  const smallest = Math.min(...gym.platesKg.filter((p) => p > 0));
  return Number.isFinite(smallest) ? smallest * 2 : 2.5;
}

/** Smallest change the +/- buttons make. */
export function fineStep(kind: LoadKind, gym: GymSettings): number {
  return kind === 'barbell' || kind === 'smith' ? plateStep(gym) : 2.5;
}

function sortedDumbbells(gym: GymSettings): number[] {
  return [...new Set(gym.dumbbellsKg.filter((d) => d > 0))].sort((a, b) => a - b);
}

/** Nearest weight the gym can actually make (spec 3g: "rounded to weights his gym has"). */
export function roundToGym(kind: LoadKind, kg: number, gym: GymSettings): number {
  if (kind === 'dumbbell') {
    const list = sortedDumbbells(gym);
    if (list.length === 0) return r2(Math.max(0, kg));
    let best = list[0] as number;
    for (const d of list) if (Math.abs(d - kg) < Math.abs(best - kg) - 1e-9) best = d;
    return best;
  }
  if (kind === 'barbell') {
    const step = plateStep(gym);
    return r2(Math.max(gym.barbellKg, gym.barbellKg + Math.round((kg - gym.barbellKg) / step) * step));
  }
  const step = fineStep(kind, gym);
  return r2(Math.max(0, Math.round(kg / step) * step));
}

/** One progression step heavier (spec 3b). For assisted pull-ups that means less assistance. */
export function stepUp(p: Program, ex: Exercise, kind: LoadKind, kg: number, gym: GymSettings): number {
  const inc = p.rules.increments;
  if (kind === 'dumbbell') {
    const next = sortedDumbbells(gym).find((d) => d > kg + 1e-9);
    return next ?? r2(kg + inc.dumbbellStepKg);
  }
  if (kind === 'assisted') return r2(Math.max(0, kg - inc.assistedKg));
  return r2(kg + (ex.region === 'lower' ? inc.lowerKg : inc.upperKg));
}

/** One progression step lighter (more assistance for assisted pull-ups). */
export function stepDown(p: Program, ex: Exercise, kind: LoadKind, kg: number, gym: GymSettings): number {
  const inc = p.rules.increments;
  if (kind === 'dumbbell') {
    const smaller = sortedDumbbells(gym).filter((d) => d < kg - 1e-9);
    return smaller.length ? (smaller[smaller.length - 1] as number) : r2(Math.max(0, kg - inc.dumbbellStepKg));
  }
  if (kind === 'assisted') return r2(kg + inc.assistedKg);
  const min = kind === 'barbell' ? gym.barbellKg : 0;
  return r2(Math.max(min, kg - (ex.region === 'lower' ? inc.lowerKg : inc.upperKg)));
}

/** The +/- buttons on the set screen: the next weight the gym has. */
export function nudge(kind: LoadKind, kg: number, dir: 1 | -1, gym: GymSettings): number {
  if (kind === 'dumbbell') {
    const list = sortedDumbbells(gym);
    if (dir > 0) return list.find((d) => d > kg + 1e-9) ?? r2(kg + 2);
    const smaller = list.filter((d) => d < kg - 1e-9);
    return smaller.length ? (smaller[smaller.length - 1] as number) : kg;
  }
  const min = kind === 'barbell' ? gym.barbellKg : 0;
  return r2(Math.max(min, kg + dir * fineStep(kind, gym)));
}

export function formatKg(kg: number): string {
  return Number.isInteger(kg) ? String(kg) : String(r2(kg));
}

export function weightText(kind: LoadKind, kg: number): string {
  return kind === 'assisted' ? `${formatKg(kg)} kg assistance` : `${formatKg(kg)} kg`;
}

// ---------- Effort and progression ----------

export type Rir = 0 | 1 | 2 | 3; // 3 means "3 or more"

export interface WorkSet {
  weightKg: number;
  reps: number;
  rir: number;
}

/**
 * Double progression (spec 3b): every working set at the top of the range and at or above the
 * target RIR. The last set of an isolation exercise may go to failure when the phase allows it
 * (spec 3a), so that set only needs the reps.
 */
export function readyToProgress(p: Program, ex: Exercise, week: number, sets: WorkSet[]): boolean {
  if (sets.length === 0) return false;
  const target = phaseForWeek(p, week).rir.min;
  const failureOk = lastSetToFailureAllowed(p, ex, week);
  return sets.every((s, i) => s.reps >= ex.reps.max && (s.rir >= target || (failureOk && i === sets.length - 1)));
}

/**
 * Too heavy: at the target effort this set would not reach the bottom of the rep range. 7 reps with 0 left,
 * when the target is 3 left, is really a 4-rep weight.
 */
export function tooHeavy(ex: Exercise, set: WorkSet, targetRir: number): boolean {
  return set.reps + Math.min(0, set.rir - targetRir) < ex.reps.min;
}

export interface NextPlan {
  weightKg: number;
  increased: boolean;
  /** A step lighter, because most sets last time were too heavy. */
  lowered?: boolean;
  /** Last time's weight, when it changes. */
  from?: number;
  /** Target reps per working set (index 0 = set 1). */
  targetReps: number[];
}

/** What to do next session, from last session's working sets (right arm only on one-arm lifts). */
export function planFromLastSession(p: Program, ex: Exercise, kind: LoadKind, gym: GymSettings, lastWeek: number, last: WorkSet[], sets: number): NextPlan | null {
  if (last.length === 0) return null;
  const first = last[0] as WorkSet;
  const end = last[last.length - 1] as WorkSet;
  if (readyToProgress(p, ex, lastWeek, last)) {
    return { weightKg: stepUp(p, ex, kind, end.weightKg, gym), increased: true, from: end.weightKg, targetReps: Array(sets).fill(ex.reps.min) };
  }
  const target = phaseForWeek(p, lastWeek).rir.min;
  // Went lighter only because he got tired: start at the first set's weight again, it was fine.
  const wentLighter = kind === 'assisted' ? end.weightKg > first.weightKg : end.weightKg < first.weightKg;
  const base = wentLighter && !tooHeavy(ex, first, target) ? first.weightKg : end.weightKg;
  const atBase = last.filter((s) => s.weightKg === base);
  if (atBase.filter((s) => tooHeavy(ex, s, target)).length > atBase.length / 2) {
    const down = stepDown(p, ex, kind, base, gym);
    if (down !== base) return { weightKg: down, increased: false, lowered: true, from: base, targetReps: Array(sets).fill(ex.reps.min) };
  }
  // Keep the weight and aim for one more rep on each set (capped at the top of the range).
  const targetReps = Array.from({ length: sets }, (_, i) => {
    const prev = last[i] ?? last[last.length - 1];
    const reps = prev && prev.weightKg === base ? prev.reps + 1 : ex.reps.min;
    return Math.min(ex.reps.max, Math.max(ex.reps.min, reps));
  });
  return { weightKg: base, increased: false, targetReps };
}

/** Week 1 weight finding (spec 3c): next set's weight from the set just done. */
export function findNextSetWeight(p: Program, ex: Exercise, kind: LoadKind, gym: GymSettings, last: WorkSet, targetRir: number): { weightKg: number; change: 'up' | 'down' | 'same' } {
  if (last.reps >= ex.reps.max && last.rir >= 3) return { weightKg: stepUp(p, ex, kind, last.weightKg, gym), change: 'up' };
  return lighterNextSet(p, ex, kind, gym, last, targetRir);
}

/** A step lighter for the next set when this one was too heavy, else the same weight. */
export function lighterNextSet(p: Program, ex: Exercise, kind: LoadKind, gym: GymSettings, last: WorkSet, targetRir: number): { weightKg: number; change: 'down' | 'same' } {
  const down = tooHeavy(ex, last, targetRir) ? stepDown(p, ex, kind, last.weightKg, gym) : last.weightKg;
  return { weightKg: down, change: down === last.weightKg ? 'same' : 'down' };
}

// ---------- Stalls (spec 3d) ----------

export interface SessionPerf {
  weightKg: number;
  reps: number[];
}

function improved(a: SessionPerf, b: SessionPerf, lowerIsBetter: boolean): boolean {
  const heavier = lowerIsBetter ? b.weightKg < a.weightKg : b.weightKg > a.weightKg;
  const lighter = lowerIsBetter ? b.weightKg > a.weightKg : b.weightKg < a.weightKg;
  if (heavier) return true;
  // A deliberate drop (for example after "Drop 10%") starts a new build-up, not a stall.
  if (lighter) return true;
  const k = Math.min(a.reps.length, b.reps.length);
  const sum = (r: number[]) => r.slice(0, k).reduce((s, x) => s + x, 0);
  return sum(b.reps) > sum(a.reps);
}

/** No improvement (same weight, no extra reps) for the last `sessions` sessions. Oldest first. */
export function isStalled(history: SessionPerf[], sessions: number, lowerIsBetter = false): boolean {
  if (history.length < sessions + 1) return false;
  const recent = history.slice(-(sessions + 1));
  for (let i = 1; i < recent.length; i++) if (improved(recent[i - 1] as SessionPerf, recent[i] as SessionPerf, lowerIsBetter)) return false;
  return true;
}

export function dropWeight(p: Program, kind: LoadKind, kg: number, gym: GymSettings): number {
  const factor = 1 - p.rules.stall.dropPercent / 100;
  // For assisted pull-ups "lighter" means more assistance.
  const target = kind === 'assisted' ? kg / factor : kg * factor;
  return roundToGym(kind, target, gym);
}

/** Lighter week: half the sets, at least one. */
export function lighterSets(p: Program, sets: number): number {
  return Math.max(1, Math.round(sets * p.rules.lighterWeekSetsFactor));
}

// ---------- Right arm (spec 3e) ----------

/** The left arm may not do more reps than the right arm just did. */
export function capLeftReps(leftReps: number, rightReps: number): number {
  return Math.min(leftReps, rightReps);
}

// ---------- Warm-up (spec 3g) ----------

export function warmupWeight(kind: LoadKind, gym: GymSettings, workingKg: number, percent: number): number {
  if (kind === 'assisted') return roundToGym(kind, workingKg + (workingKg * (100 - percent)) / 100, gym);
  return roundToGym(kind, (workingKg * percent) / 100, gym);
}

// ---------- Workout steps ----------

export type Step =
  | { kind: 'bike'; minutes: number }
  | { kind: 'warmup'; index: number; percent: number; reps: number }
  | { kind: 'work'; set: number; of: number; side?: 'right' | 'left' }
  | { kind: 'extraRight' };

export interface StepOptions {
  /** First exercise of the workout gets the bike and warm-up sets. */
  first: boolean;
  extraRightArm: boolean;
  lighter: boolean;
}

export function workingSets(p: Program, ex: Exercise, week: number, lighter: boolean): number {
  const sets = setsForWeek(p, ex, week);
  return lighter ? lighterSets(p, sets) : sets;
}

export function buildSteps(p: Program, ex: Exercise, week: number, o: StepOptions): Step[] {
  const steps: Step[] = [];
  if (o.first) {
    steps.push({ kind: 'bike', minutes: p.warmup.bikeMin });
    p.warmup.sets.forEach((w, i) => steps.push({ kind: 'warmup', index: i + 1, percent: w.percent, reps: w.reps }));
  }
  const n = workingSets(p, ex, week, o.lighter);
  for (let set = 1; set <= n; set++) {
    if (ex.side === 'oneArm') {
      steps.push({ kind: 'work', set, of: n, side: 'right' });
      steps.push({ kind: 'work', set, of: n, side: 'left' });
    } else {
      steps.push({ kind: 'work', set, of: n });
    }
  }
  if (!o.lighter && hasExtraRightArmSet(p, ex, week, o.extraRightArm)) steps.push({ kind: 'extraRight' });
  return steps;
}

/** Rest after a step, in seconds (spec 3f). The rest timer starts when Ivan taps Done. */
export function restAfter(p: Program, step: Step, restSec: number, lastOfWorkout: boolean): number {
  if (lastOfWorkout) return 0;
  switch (step.kind) {
    case 'bike':
      return 0;
    case 'warmup':
      return p.rules.estimate.warmupRestSec;
    case 'work':
      return step.side === 'right' ? 0 : restSec; // left arm follows the right arm straight away
    case 'extraRight':
      return restSec;
  }
}

export function restSecFor(ex: Exercise, overrides: { compound: number | null; isolation: number | null }): number {
  const o = ex.type === 'compound' ? overrides.compound : overrides.isolation;
  return o ?? ex.restSec;
}

// ---------- Timers (spec 1: from timestamps, never by counting ticks) ----------

export interface RestTimer {
  startedAt: number;
  endsAt: number;
}

export function startRest(now: number, sec: number): RestTimer {
  return { startedAt: now, endsAt: now + sec * 1000 };
}

export function addRest(t: RestTimer, sec: number, now: number): RestTimer {
  // Adding time after the rest ended counts from now.
  return { ...t, endsAt: Math.max(t.endsAt, now) + sec * 1000 };
}

export function restRemainingSec(t: RestTimer, now: number): number {
  return Math.max(0, Math.ceil((t.endsAt - now) / 1000));
}

export function restTotalSec(t: RestTimer): number {
  return Math.round((t.endsAt - t.startedAt) / 1000);
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
