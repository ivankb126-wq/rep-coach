import { describe, expect, it } from 'vitest';
import {
  describeRun,
  flattenRun,
  hasExtraRightArmSet,
  lastSetToFailureAllowed,
  phaseForWeek,
  runForWeek,
  runTotalSec,
  setsForWeek,
  summarizeWorkout,
} from '../src/lib/program';
import { program as p } from '../src/lib/program';
import type { Exercise } from '../src/lib/types';

const ex = (id: string): Exercise => {
  for (const k of ['A', 'B', 'C'] as const) {
    const found = p.workouts[k].exercises.find((e) => e.id === id);
    if (found) return found;
  }
  throw new Error(id);
};

describe('phase rules (sets and RIR by week)', () => {
  it('weeks 1-2: 2 sets on every exercise, RIR 3', () => {
    for (const w of [1, 2]) {
      expect(phaseForWeek(p, w).rir).toEqual({ min: 3, max: 3 });
      expect(setsForWeek(p, ex('back-squat'), w)).toBe(2);
      expect(setsForWeek(p, ex('seated-leg-curl'), w)).toBe(2);
    }
  });

  it('weeks 3-8: sets as written, RIR 1-2', () => {
    for (const w of [3, 5, 8]) {
      expect(phaseForWeek(p, w).rir).toEqual({ min: 1, max: 2 });
      expect(setsForWeek(p, ex('back-squat'), w)).toBe(3);
      expect(setsForWeek(p, ex('seated-leg-curl'), w)).toBe(2);
    }
  });

  it('weeks 9-12: +1 set on exercises that have 3, others unchanged', () => {
    for (const w of [9, 12]) {
      expect(setsForWeek(p, ex('back-squat'), w)).toBe(4);
      expect(setsForWeek(p, ex('assisted-pull-up'), w)).toBe(4);
      expect(setsForWeek(p, ex('machine-chest-press'), w)).toBe(2);
      expect(setsForWeek(p, ex('hammer-curl'), w)).toBe(2);
    }
  });

  it('clamps weeks outside the program', () => {
    expect(phaseForWeek(p, 0).id).toBe('learn');
    expect(phaseForWeek(p, 20).id).toBe('volume');
  });

  it('last set to failure only on isolation exercises from week 3, never on noFailure lifts', () => {
    expect(lastSetToFailureAllowed(p, ex('dumbbell-lateral-raise'), 1)).toBe(false);
    expect(lastSetToFailureAllowed(p, ex('dumbbell-lateral-raise'), 3)).toBe(true);
    expect(lastSetToFailureAllowed(p, ex('back-squat'), 5)).toBe(false);
    expect(lastSetToFailureAllowed(p, ex('dumbbell-bench-press'), 5)).toBe(false);
  });
});

describe('extra right-arm set (spec 3e)', () => {
  it('applies weeks 1-8 on the incline curl and overhead triceps extension, when switched on', () => {
    expect(hasExtraRightArmSet(p, ex('incline-dumbbell-curl'), 1, true)).toBe(true);
    expect(hasExtraRightArmSet(p, ex('overhead-cable-triceps-extension'), 8, true)).toBe(true);
    expect(hasExtraRightArmSet(p, ex('incline-dumbbell-curl'), 9, true)).toBe(false);
    expect(hasExtraRightArmSet(p, ex('incline-dumbbell-curl'), 3, false)).toBe(false);
    expect(hasExtraRightArmSet(p, ex('hammer-curl'), 3, true)).toBe(false);
  });
});

describe('session estimate (spec 3h)', () => {
  it('counts exercises and hard sets per phase', () => {
    expect(summarizeWorkout(p, p.workouts.A, 1, false)).toMatchObject({ exercises: 7, hardSets: 14 });
    expect(summarizeWorkout(p, p.workouts.A, 3, false)).toMatchObject({ exercises: 7, hardSets: 17 });
    expect(summarizeWorkout(p, p.workouts.A, 3, true)).toMatchObject({ hardSets: 18, extraRightArmSets: 1 });
    expect(summarizeWorkout(p, p.workouts.A, 9, true)).toMatchObject({ hardSets: 20, extraRightArmSets: 0 });
    expect(summarizeWorkout(p, p.workouts.C, 3, false)).toMatchObject({ exercises: 7, hardSets: 17 });
  });

  it('adds warm-up + sets x (45 s work + rest), with one-arm sets worked twice', () => {
    // Workout A, week 3, no extra set:
    // warm-up 5 min bike + 2 x (45 + 60) = 510 s
    // squat 60 + 3 x (45 + 120) = 555; bench 555; pulldown 555
    // leg curl 60 + 2 x (45 + 90) = 330; lateral raise 330; calf raise 330
    // incline curl (one arm) 60 + 2 x (90 + 90) = 420
    const sec = 510 + 555 * 3 + 330 * 3 + 420;
    expect(summarizeWorkout(p, p.workouts.A, 3, false).minutes).toBe(Math.round(sec / 60));
  });

  it('gets longer as sets are added', () => {
    const w1 = summarizeWorkout(p, p.workouts.B, 1, false).minutes;
    const w3 = summarizeWorkout(p, p.workouts.B, 3, false).minutes;
    const w9 = summarizeWorkout(p, p.workouts.B, 9, false).minutes;
    expect(w1).toBeLessThan(w3);
    expect(w3).toBeLessThan(w9);
  });
});

describe('runs', () => {
  it('weeks 1-3 total 25 minutes of 2 min jog / 1 min walk', () => {
    const r = runForWeek(p, 2);
    expect(runTotalSec(r)).toBe(25 * 60);
    expect(flattenRun(r.blocks).filter((s) => s.kind === 'jog')).toHaveLength(6);
    expect(describeRun(r.blocks)).toEqual(['5 min brisk walk', '6 rounds: 2 min jog + 1 min walk', '2 min walk']);
  });

  it('every band adds up to its stated total', () => {
    for (const r of p.runs) {
      expect(runTotalSec(r) / 60).toBe(r.totalMin.min);
      if (r.alternative) expect(runTotalSec(r.alternative) / 60).toBe(r.alternative.totalMin.min);
    }
  });

  it('weeks 10-12 have an optional faster run', () => {
    expect(runForWeek(p, 9).alternative).toBeUndefined();
    expect(runForWeek(p, 10).alternative).toBeDefined();
    expect(describeRun(runForWeek(p, 11).blocks)).toEqual(['5 min brisk walk', '25-30 min continuous easy jog']);
  });
});
