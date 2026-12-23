import programJson from '../../data/program.json';
import type { Exercise, Phase, Program, RunBand, RunBlock, RunPlan, Workout, WorkoutKey } from './types';

// The JSON file is checked against data/program.schema.json by the tests and in CI.
export const program = programJson as unknown as Program;

export function phaseForWeek(p: Program, week: number): Phase {
  const w = clampWeek(p, week);
  const found = p.phases.find((ph) => w >= ph.fromWeek && w <= ph.toWeek);
  if (!found) throw new Error(`No phase covers week ${w}`);
  return found;
}

function clampWeek(p: Program, week: number): number {
  return Math.min(Math.max(1, week), p.weeks);
}

/** Working sets for an exercise in a given week (warm-up and extra right-arm sets not included). */
export function setsForWeek(p: Program, ex: Exercise, week: number): number {
  const rule = phaseForWeek(p, week).sets;
  switch (rule.rule) {
    case 'fixed':
      return rule.count;
    case 'asWritten':
      return ex.sets;
    case 'addOneIfThree':
      return ex.sets === 3 ? 4 : ex.sets;
  }
}

/** Whether the optional right-arm-only extra set applies to this exercise in this week. */
export function hasExtraRightArmSet(p: Program, ex: Exercise, week: number, enabled: boolean): boolean {
  return enabled && ex.side === 'oneArm' && week <= p.extraRightArmSet.untilWeek && p.extraRightArmSet.exerciseIds.includes(ex.id);
}

/** May the last set of this exercise go to failure (RIR 0) in this week? */
export function lastSetToFailureAllowed(p: Program, ex: Exercise, week: number): boolean {
  return !ex.noFailure && ex.type === 'isolation' && phaseForWeek(p, week).isolationLastSetToFailure;
}

export interface WorkoutSummary {
  exercises: number;
  /** Working sets, including extra right-arm sets. */
  hardSets: number;
  extraRightArmSets: number;
  minutes: number;
}

/**
 * Session estimate (spec 3h): warm-up (bike + warm-up sets) plus, per exercise, a short setup and
 * sets x (work + rest). One-arm and per-leg sets count the work twice, because each side is done
 * separately. The extra right-arm set adds one set of work and rest. `easyIds`: exercises that are
 * lighter today on their own (half the sets).
 */
export function summarizeWorkout(p: Program, workout: Workout, week: number, extraRightArm: boolean, lighterWeek = false, easyIds: string[] = []): WorkoutSummary {
  const e = p.rules.estimate;
  let sec = p.warmup.bikeMin * 60 + p.warmup.sets.length * (e.workSec + e.warmupRestSec);
  let hardSets = 0;
  let extraRightArmSets = 0;
  for (const ex of workout.exercises) {
    const lighter = lighterWeek || easyIds.includes(ex.id);
    const written = setsForWeek(p, ex, week);
    const sets = lighter ? Math.max(1, Math.round(written * p.rules.lighterWeekSetsFactor)) : written;
    const sides = ex.side === 'oneArm' || ex.perLeg ? 2 : 1;
    sec += e.setupSec + sets * (e.workSec * sides + ex.restSec);
    hardSets += sets;
    if (!lighter && hasExtraRightArmSet(p, ex, week, extraRightArm)) {
      sec += e.workSec + ex.restSec;
      extraRightArmSets += 1;
    }
  }
  return {
    exercises: workout.exercises.length,
    hardSets: hardSets + extraRightArmSets,
    extraRightArmSets,
    minutes: Math.round(sec / 60),
  };
}

export function workoutFor(p: Program, key: WorkoutKey): Workout {
  return p.workouts[key];
}

export function runForWeek(p: Program, week: number): RunBand {
  const w = clampWeek(p, week);
  const found = p.runs.find((r) => w >= r.fromWeek && w <= r.toWeek);
  if (!found) throw new Error(`No run plan covers week ${w}`);
  return found;
}

export interface FlatRunStep {
  kind: 'walk' | 'jog' | 'fast';
  label: string;
  sec: number;
  maxSec?: number;
}

const KIND_LABEL: Record<FlatRunStep['kind'], string> = { walk: 'Walk', jog: 'Jog', fast: 'Faster' };

/** Expands repeats into a flat list of timed steps (used by the run timer later). */
export function flattenRun(blocks: RunBlock[]): FlatRunStep[] {
  const out: FlatRunStep[] = [];
  for (const b of blocks) {
    if ('repeat' in b) {
      for (let i = 0; i < b.repeat; i++) out.push(...flattenRun(b.blocks));
    } else {
      out.push({ kind: b.kind, label: b.label ?? KIND_LABEL[b.kind], sec: b.sec, ...(b.maxSec ? { maxSec: b.maxSec } : {}) });
    }
  }
  return out;
}

export function runTotalSec(plan: RunPlan): number {
  return flattenRun(plan.blocks).reduce((s, b) => s + b.sec, 0);
}

/** Short lines describing the run, one per block: "5 min brisk walk", "6 rounds: 2 min jog + 1 min walk". */
export function describeRun(blocks: RunBlock[]): string[] {
  return blocks.map((b) => {
    if ('repeat' in b) return `${b.repeat} rounds: ${b.blocks.map(describeStep).join(' + ')}`;
    return describeStep(b);
  });
}

function describeStep(b: RunBlock): string {
  if ('repeat' in b) return describeRun([b])[0] ?? '';
  const label = (b.label ?? KIND_LABEL[b.kind]).toLowerCase();
  const mins = minutesText(b.sec, b.maxSec);
  return `${mins} ${label}`;
}

function minutesText(sec: number, maxSec?: number): string {
  const a = Math.round(sec / 60);
  if (maxSec && maxSec !== sec) return `${a}-${Math.round(maxSec / 60)} min`;
  return `${a} min`;
}

export function formatRest(sec: number): string {
  if (sec % 60 === 0) return `${sec / 60} min`;
  return `${sec} s`;
}

export function rangeText(r: { min: number; max: number }): string {
  return r.min === r.max ? String(r.min) : `${r.min}-${r.max}`;
}

/** Every exercise in the program, in workout order, without repeats. */
export function allExercises(p: Program): Exercise[] {
  const seen = new Set<string>();
  const out: Exercise[] = [];
  for (const key of ['A', 'B', 'C'] as const) {
    for (const ex of p.workouts[key].exercises) {
      if (!seen.has(ex.id)) {
        seen.add(ex.id);
        out.push(ex);
      }
    }
  }
  return out;
}
