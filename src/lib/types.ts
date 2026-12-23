// Types for data/program.json. The JSON schema in data/program.schema.json is the source of truth
// for the file format; keep these in step with it.

export type WorkoutKey = 'A' | 'B' | 'C';
export type SessionKey = WorkoutKey | 'run';
export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export const DAY_KEYS: readonly DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export interface Range {
  min: number;
  max: number;
}

export type SetsRule = { rule: 'fixed'; count: number } | { rule: 'asWritten' } | { rule: 'addOneIfThree' };

export interface Phase {
  id: string;
  name: string;
  fromWeek: number;
  toWeek: number;
  sets: SetsRule;
  rir: Range;
  isolationLastSetToFailure: boolean;
  focus: string;
  effort: string;
}

export interface Exercise {
  id: string;
  name: string;
  nameNote?: string;
  /** Sets as written (weeks 3-8). */
  sets: number;
  reps: Range;
  perLeg?: boolean;
  restSec: number;
  type: 'compound' | 'isolation';
  side: 'both' | 'oneArm';
  region: 'upper' | 'lower';
  equipment: 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'assisted';
  noFailure?: boolean;
  longRestOk?: boolean;
  note: string;
  datasetId: string;
  altDatasetIds?: string[];
}

export interface Workout {
  name: string;
  exercises: Exercise[];
}

export type RunBlock = { kind: 'walk' | 'jog' | 'fast'; label?: string; sec: number; maxSec?: number } | { repeat: number; blocks: RunBlock[] };

export interface RunPlan {
  summary: string;
  totalMin: Range;
  blocks: RunBlock[];
}

export interface RunBand extends RunPlan {
  fromWeek: number;
  toWeek: number;
  alternative?: RunPlan;
}

export interface Meal {
  id: string;
  name: string;
  example: string;
  kcal: number;
  proteinG: number;
}

export interface Program {
  id: string;
  name: string;
  summary?: string;
  weeks: number;
  schedule: Record<DayKey, SessionKey[]>;
  restDay: { title: string; suggestion: string };
  phases: Phase[];
  warmup: { bikeMin: number; sets: { percent: number; reps: number }[] };
  extraRightArmSet: { untilWeek: number; exerciseIds: string[] };
  rules: {
    increments: { dumbbellStepKg: number; upperKg: number; lowerKg: number; assistedKg: number };
    stall: { sessions: number; dropPercent: number; lighterWeekExercises: number };
    /** How far to change a wrong weight: about `percentPerRep` for each rep outside the range. */
    loadChange: { percentPerRep: number; maxDownPercent: number; maxUpPercent: number; assistedKgPerRep: number };
    /** Days without a gym workout that count as a break, and how much lighter the first session back is. */
    break: { days: number; dropPercent: number };
    weeklyCheck: { yesForLighter: number };
    practiceEveryDays: number;
    lighterWeekSetsFactor: number;
    estimate: { workSec: number; warmupRestSec: number; setupSec: number };
  };
  workouts: Record<WorkoutKey, Workout>;
  runs: RunBand[];
  runNotes: { easy: string; snack: string; sameDay: string; bikeSwap: string };
  nutrition: {
    kcal: number;
    proteinG: Range;
    fatG: Range;
    carbsG: number;
    gainKgPerWeek: { min: number; max: number; target: number };
    cutAboveKgPerWeek: number;
    creatineG: Range;
    sleepH: Range;
    meals: Meal[];
  };
  hydration: { beforeTraining: string };
  research: { topic: string; study: string; finding: string; url?: string }[];
}
