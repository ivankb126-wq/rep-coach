import { describe, expect, it } from 'vitest';
import { DEFAULT_GYM } from '../src/lib/engine';
import { program as p } from '../src/lib/program';
import { drinkMoreAdvice, isFirstRestOfExercise, sweatCheckDue, sweatResult } from '../src/lib/water';
import { newSession, type SessionExercise, type WorkoutSession } from '../src/lib/workout';

const opts = { extraRightArm: true, lighter: false, gym: DEFAULT_GYM, rest: { compound: null, isolation: null } };

function logN(se: SessionExercise, n: number) {
  for (let i = 0; i < n; i++) se.sets.push({ kind: se.steps[se.sets.length]!.kind, at: 0 });
}

describe('water chip', () => {
  it('shows on the first rest of each exercise only', () => {
    const s = newSession(p, 'A', '2026-12-07', 3, opts, 0, 'a');
    const squat = s.exercises[0] as SessionExercise; // bike, warm-up 1, warm-up 2, sets
    logN(squat, 1); // bike: no rest follows, but no earlier rest either
    logN(squat, 1); // warm-up 1: first rest
    expect(isFirstRestOfExercise(p, squat)).toBe(true);
    logN(squat, 1); // warm-up 2
    expect(isFirstRestOfExercise(p, squat)).toBe(false);
  });

  it('for one-arm exercises, the first rest comes after the left arm', () => {
    const s = newSession(p, 'A', '2026-12-07', 3, opts, 0, 'a');
    const curl = s.exercises[5] as SessionExercise; // right 1, left 1, ...
    logN(curl, 1);
    expect(isFirstRestOfExercise(p, curl)).toBe(true); // nothing rested yet (the right arm has no rest)
    logN(curl, 1);
    expect(isFirstRestOfExercise(p, curl)).toBe(true);
    logN(curl, 2);
    expect(isFirstRestOfExercise(p, curl)).toBe(false);
  });
});

describe('sweat check', () => {
  it('turns weight lost into litres and a share of body weight', () => {
    expect(sweatResult(70, 69.4, 500)).toEqual({ lossKg: 0.6, percent: 0.9, sweatL: 1.1, drinkMore: false });
    expect(sweatResult(70, 69.2, 0)).toMatchObject({ lossKg: 0.8, percent: 1.1, drinkMore: true });
  });

  const withCheck = (date: string, before: number, after?: number): WorkoutSession => ({
    ...newSession(p, 'A', date, 3, opts, Date.parse(date), date),
    finishedAt: Date.parse(date) + 1,
    sweat: after === undefined ? { beforeKg: before } : { beforeKg: before, afterKg: after },
  });

  it('is offered about once a month, and waits a week after "Not today"', () => {
    expect(sweatCheckDue([], '2026-12-07', null)).toBe(true);
    expect(sweatCheckDue([withCheck('2026-12-01', 70, 69.5)], '2026-12-20', null)).toBe(false);
    expect(sweatCheckDue([withCheck('2026-12-01', 70, 69.5)], '2026-12-29', null)).toBe(true);
    expect(sweatCheckDue([withCheck('2026-12-01', 70)], '2026-12-07', null)).toBe(true); // never finished
    expect(sweatCheckDue([], '2026-12-07', '2026-12-03')).toBe(false);
    expect(sweatCheckDue([], '2026-12-10', '2026-12-03')).toBe(true);
  });

  it('advises drinking more when 2 of the last 3 checks lost over 1%', () => {
    expect(drinkMoreAdvice([withCheck('2026-10-01', 70, 69), withCheck('2026-11-01', 70, 69.8)])).toBe(false);
    expect(drinkMoreAdvice([withCheck('2026-10-01', 70, 69), withCheck('2026-11-01', 70, 69.8), withCheck('2026-12-01', 70, 69.1)])).toBe(true);
  });
});
