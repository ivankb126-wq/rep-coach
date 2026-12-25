import { describe, expect, it } from 'vitest';
import { DEFAULT_GYM, type Step } from '../src/lib/engine';
import { program as p } from '../src/lib/program';
import {
  bestSet,
  currentStep,
  dropSuggestion,
  exerciseById,
  historyFor,
  isSessionComplete,
  newSession,
  nextOpenExercise,
  plannedWorkingWeight,
  progressionHint,
  progressionSets,
  restAfterLogging,
  stalledNow,
  suggestFor,
  type LoggedSet,
  type GymSessionExercise,
  type SessionExercise,
  type SuggestContext,
  type WorkoutSession,
} from '../src/lib/workout';

const opts = { extraRightArm: true, lighter: false, gym: DEFAULT_GYM, rest: { compound: null, isolation: null } };

function logStep(se: SessionExercise, v: Partial<LoggedSet>) {
  const step = currentStep(se) as Step;
  se.sets.push({ kind: step.kind, ...('set' in step ? { set: step.set } : {}), ...('side' in step && step.side ? { side: step.side } : {}), at: Date.now(), ...v });
}

function finishedA(week: number, date: string, sets: [number, number, number][], id: string): WorkoutSession {
  const s = newSession(p, 'A', date, week, opts, Date.parse(date), id);
  const bench = s.exercises[1] as SessionExercise;
  for (const [w, r, rir] of sets) logStep(bench, { weightKg: w, reps: r, rir });
  s.finishedAt = Date.parse(date) + 3_600_000;
  return s;
}

const ctx = (s: WorkoutSession, i: number, history: SuggestContext['history']): SuggestContext => ({
  p,
  ex: exerciseById(p, (s.exercises[i] as SessionExercise).exerciseId),
  se: s.exercises[i] as GymSessionExercise,
  week: s.week,
  gym: DEFAULT_GYM,
  history,
  lighter: s.lighter,
});

describe('sessions', () => {
  it('starts Workout A with the Smith squat, warm-up first, and the right rests', () => {
    const s = newSession(p, 'A', '2026-12-07', 1, opts, 0, 's1');
    const squat = s.exercises[0] as SessionExercise;
    expect(squat.key).toBe('back-squat@smith');
    expect(squat.steps.map((x) => x.kind)).toEqual(['bike', 'warmup', 'warmup', 'work', 'work']);
    expect(squat.restSec).toBe(120);
    expect((s.exercises[5] as SessionExercise).steps).toHaveLength(5); // 2 sets x 2 arms + extra right
  });

  it('moves through exercises, allows skipping, and knows when the workout is complete', () => {
    const s = newSession(p, 'A', '2026-12-07', 1, opts, 0, 's1');
    expect(nextOpenExercise(s, 0)).toBe(0);
    s.exercises.forEach((e, i) => {
      if (i === 2) e.skipped = true;
      else while (currentStep(e)) logStep(e, { weightKg: 10, reps: 10, rir: 2 });
    });
    expect(nextOpenExercise(s, 0)).toBeNull();
    expect(isSessionComplete(s)).toBe(true);
  });

  it('no rest after the very last set of the workout', () => {
    const s = newSession(p, 'A', '2026-12-07', 3, opts, 0, 's1');
    s.exercises.forEach((e, i) => {
      if (i !== 5) e.skipped = true;
    });
    const curl = s.exercises[5] as SessionExercise;
    logStep(curl, { weightKg: 8, reps: 11, rir: 2 }); // right
    expect(restAfterLogging(p, s, 5, curl.steps[0] as Step)).toBe(0);
    logStep(curl, { weightKg: 8, reps: 11, rir: 2 }); // left
    expect(restAfterLogging(p, s, 5, curl.steps[1] as Step)).toBe(90);
    while (currentStep(curl)) logStep(curl, { weightKg: 8, reps: 11, rir: 2 });
    expect(restAfterLogging(p, s, 5, curl.steps[4] as Step)).toBe(0);
  });
});

describe('history and suggestions', () => {
  const s1 = finishedA(1, '2026-12-07', [[16, 12, 3], [16, 12, 3]], 'a1');
  const s2 = finishedA(3, '2026-12-21', [[18, 10, 2], [18, 9, 2], [18, 8, 1]], 'a2');

  it('keeps history per exercise, oldest first, and finds the best set', () => {
    const h = historyFor([s2, s1], 'dumbbell-bench-press');
    expect(h.map((x) => x.date)).toEqual(['2026-12-07', '2026-12-21']);
    expect(bestSet(h[1]!, 'dumbbell')).toEqual({ weightKg: 18, reps: 10, rir: 2 });
    expect(historyFor([s1, s2], 'lat-pulldown')).toEqual([]);
  });

  it('prefills the next session from last time: same weight, one more rep', () => {
    const today = newSession(p, 'A', '2026-12-23', 3, opts, Date.parse('2026-12-23'), 'a3');
    const c = ctx(today, 1, historyFor([s1, s2], 'dumbbell-bench-press'));
    const sug = suggestFor(c, currentStep(c.se) as Step);
    expect(sug).toMatchObject({ weightKg: 18, reps: 11, finding: false });
    expect(sug.target).toContain('Last time: 10 reps');
  });

  it('after all sets at the top: the next dumbbell, from the bottom of the range', () => {
    const today = newSession(p, 'A', '2026-12-14', 2, opts, Date.parse('2026-12-14'), 'a3');
    const c = ctx(today, 1, historyFor([s1], 'dumbbell-bench-press'));
    expect(suggestFor(c, currentStep(c.se) as Step)).toMatchObject({ weightKg: 18, reps: 8 });
  });

  it('week 1 weight finding: from the warm-up, then from each set', () => {
    const today = newSession(p, 'A', '2026-12-07', 1, opts, 0, 'w1');
    const c = ctx(today, 0, []);
    logStep(c.se, {}); // bike
    expect(suggestFor(c, currentStep(c.se) as Step).weightKg).toBeNull(); // first warm-up: light guess
    logStep(c.se, { weightKg: 20, reps: 10 });
    expect(suggestFor(c, currentStep(c.se) as Step).weightKg).toBe(25); // one step above warm-up 1
    logStep(c.se, { weightKg: 30, reps: 5 });
    expect(suggestFor(c, currentStep(c.se) as Step)).toMatchObject({ weightKg: 40, reps: 6, finding: true });
    logStep(c.se, { weightKg: 40, reps: 10, rir: 3 }); // top of range, easy
    expect(suggestFor(c, currentStep(c.se) as Step).weightKg).toBe(45);
    expect(progressionHint(c)).toBe('That looked easy: try 45 kg on the next set.');
  });

  it('left arm: same weight and capped at the right arm reps', () => {
    const today = newSession(p, 'A', '2026-12-07', 3, opts, 0, 'w1');
    const c = ctx(today, 5, []);
    logStep(c.se, { weightKg: 8, reps: 11, rir: 2 });
    const left = suggestFor(c, currentStep(c.se) as Step);
    expect(left).toMatchObject({ weightKg: 8, reps: 11, maxReps: 11, target: 'Match the right arm: 11 reps' });
    logStep(c.se, { weightKg: 8, reps: 11, rir: 2 });
    expect(progressionSets(c.se)).toHaveLength(1); // left arm sets never drive progression
  });

  it('rest screen hint: the rule, then the result', () => {
    const today = newSession(p, 'A', '2026-12-23', 3, opts, 0, 'a3');
    const c = ctx(today, 1, historyFor([s1, s2], 'dumbbell-bench-press'));
    logStep(c.se, { weightKg: 18, reps: 12, rir: 2 });
    expect(progressionHint(c)).toBe('Get 12 reps on all 3 sets and next time is 20 kg.');
    logStep(c.se, { weightKg: 18, reps: 12, rir: 1 });
    logStep(c.se, { weightKg: 18, reps: 12, rir: 1 });
    expect(progressionHint(c)).toBe('Every set hit 12 reps. Next time: 20 kg.');
  });

  it('detects a stall from finished sessions', () => {
    const sessions = [1, 2, 3, 4].map((i) => finishedA(3, `2026-12-0${i}`, [[18, 10, 2], [18, 9, 2], [18, 8, 2]], `x${i}`));
    expect(stalledNow(p, historyFor(sessions, 'dumbbell-bench-press'), 'dumbbell')).toBe(true);
    expect(stalledNow(p, historyFor(sessions.slice(0, 3), 'dumbbell-bench-press'), 'dumbbell')).toBe(false);
  });
});

describe('lighter weights', () => {
  const plan = (sets: [number, number, number][], lighter: boolean) => {
    const done = finishedA(4, '2026-12-28', sets, 'l1');
    const s = newSession(p, 'A', '2027-01-04', 5, { ...opts, lighter }, 0, 'l2');
    return ctx(s, 1, historyFor([done], (s.exercises[1] as SessionExercise).key, 'l2'));
  };
  const top = exerciseById(p, 'dumbbell-bench-press').reps.max;

  it('a lighter week keeps the weight, the step up comes after it', () => {
    const sets: [number, number, number][] = [[14, top, 3], [14, top, 3], [14, top, 3]];
    expect(plannedWorkingWeight(plan(sets, false))).toBe(16);
    expect(plannedWorkingWeight(plan(sets, true))).toBe(14);
  });

  it('Drop 10% always drops, also with small dumbbells', () => {
    const c = plan([[6, 8, 1]], false);
    const drop = dropSuggestion(c);
    expect(drop?.returnKg).toBe(6);
    expect(drop?.dropToKg).toBeLessThan(6);
  });
});
