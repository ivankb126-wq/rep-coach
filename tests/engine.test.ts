import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GYM,
  addRest,
  buildSteps,
  capLeftReps,
  dropWeight,
  formatClock,
  historyKey,
  isStalled,
  nextSetWeight,
  lighterSets,
  loadKind,
  nudge,
  planFromLastSession,
  readyToProgress,
  restAfter,
  restRemainingSec,
  restSecFor,
  restTotalSec,
  roundToGym,
  startRest,
  stepDown,
  stepUp,
  tooHeavy,
  warmupWeight,
  type GymSettings,
} from '../src/lib/engine';
import { program as p } from '../src/lib/program';
import { exerciseById } from '../src/lib/workout';

const ex = (id: string) => exerciseById(p, id);
const gym: GymSettings = { ...DEFAULT_GYM };
const set = (weightKg: number, reps: number, rir: number) => ({ weightKg, reps, rir });

describe('equipment and rounding', () => {
  it('uses the Smith machine for squats when the gym has one and Ivan chose it', () => {
    expect(loadKind(ex('back-squat'), gym)).toBe('smith');
    expect(loadKind(ex('back-squat'), { ...gym, squatOnSmith: false })).toBe('barbell');
    expect(loadKind(ex('back-squat'), { ...gym, smithMachine: false })).toBe('barbell');
    expect(historyKey(ex('back-squat'), 'smith')).toBe('back-squat@smith');
    expect(historyKey(ex('back-squat'), 'barbell')).toBe('back-squat');
    expect(loadKind(ex('dumbbell-bench-press'), gym)).toBe('dumbbell');
  });

  it('rounds to weights the gym has', () => {
    expect(roundToGym('dumbbell', 13, gym)).toBe(12); // tie goes to the lighter dumbbell
    expect(roundToGym('dumbbell', 13.2, gym)).toBe(14);
    expect(roundToGym('dumbbell', 100, gym)).toBe(40);
    expect(roundToGym('barbell', 31, gym)).toBe(30);
    expect(roundToGym('barbell', 10, gym)).toBe(20); // never below the empty bar
    expect(roundToGym('smith', 31, gym)).toBe(30);
    expect(roundToGym('machine', 33.7, gym)).toBe(32.5);
    expect(roundToGym('dumbbell', 11, { ...gym, dumbbellsKg: [10, 12.5, 15] })).toBe(10);
  });

  it('+/- buttons move to the next weight the gym has', () => {
    expect(nudge('dumbbell', 12, 1, gym)).toBe(14);
    expect(nudge('dumbbell', 12, -1, gym)).toBe(10);
    expect(nudge('dumbbell', 2, -1, gym)).toBe(2);
    expect(nudge('barbell', 20, -1, gym)).toBe(20);
    expect(nudge('barbell', 20, 1, gym)).toBe(22.5);
    expect(nudge('machine', 0, -1, gym)).toBe(0);
  });
});

describe('double progression increments (spec 3b)', () => {
  it('dumbbells: the next dumbbell the gym has', () => {
    expect(stepUp(p, ex('dumbbell-bench-press'), 'dumbbell', 16, gym)).toBe(18);
    expect(stepUp(p, ex('dumbbell-bench-press'), 'dumbbell', 10, { ...gym, dumbbellsKg: [10, 12.5, 15] })).toBe(12.5);
    expect(stepUp(p, ex('dumbbell-bench-press'), 'dumbbell', 40, gym)).toBe(42); // past the rack: default step
    expect(stepDown(p, ex('dumbbell-bench-press'), 'dumbbell', 18, gym)).toBe(16);
  });

  it('barbell, Smith and machines: +2.5 kg upper body, +5 kg lower body', () => {
    expect(stepUp(p, ex('lat-pulldown'), 'machine', 45, gym)).toBe(47.5);
    expect(stepUp(p, ex('seated-cable-row'), 'cable', 40, gym)).toBe(42.5);
    expect(stepUp(p, ex('back-squat'), 'smith', 60, gym)).toBe(65);
    expect(stepUp(p, ex('romanian-deadlift'), 'barbell', 60, gym)).toBe(65);
    expect(stepUp(p, ex('leg-press'), 'machine', 100, gym)).toBe(105);
    expect(stepDown(p, ex('romanian-deadlift'), 'barbell', 22.5, gym)).toBe(20);
  });

  it('assisted pull-up: 5 kg less assistance', () => {
    expect(stepUp(p, ex('assisted-pull-up'), 'assisted', 30, gym)).toBe(25);
    expect(stepUp(p, ex('assisted-pull-up'), 'assisted', 3, gym)).toBe(0);
    expect(stepDown(p, ex('assisted-pull-up'), 'assisted', 30, gym)).toBe(35);
  });

  it('goes up only when every working set reaches the top of the range at the target RIR', () => {
    const bench = ex('dumbbell-bench-press'); // 8-12, compound
    expect(readyToProgress(p, bench, 5, [set(16, 12, 2), set(16, 12, 1), set(16, 12, 1)])).toBe(true);
    expect(readyToProgress(p, bench, 5, [set(16, 12, 2), set(16, 11, 1), set(16, 12, 1)])).toBe(false);
    expect(readyToProgress(p, bench, 5, [set(16, 12, 2), set(16, 12, 1), set(16, 12, 0)])).toBe(false); // compound to failure does not count
    expect(readyToProgress(p, bench, 1, [set(16, 12, 2), set(16, 12, 3)])).toBe(false); // weeks 1-2 target RIR 3
    expect(readyToProgress(p, bench, 1, [set(16, 12, 3), set(16, 12, 3)])).toBe(true);
    expect(readyToProgress(p, bench, 5, [])).toBe(false);
  });

  it('isolation: the last set may go to failure from week 3', () => {
    const raise = ex('dumbbell-lateral-raise'); // 12-20
    expect(readyToProgress(p, raise, 5, [set(6, 20, 1), set(6, 20, 0)])).toBe(true);
    expect(readyToProgress(p, raise, 5, [set(6, 20, 0), set(6, 20, 1)])).toBe(false);
  });

  it('the doc example: 16 kg, 12/11/10 stay; 12/12/12 go to 18 kg', () => {
    const bench = ex('dumbbell-bench-press');
    const stay = planFromLastSession(p, bench, 'dumbbell', gym, 5, [set(16, 12, 2), set(16, 11, 2), set(16, 10, 2)], 3);
    expect(stay).toEqual({ weightKg: 16, increased: false, targetReps: [12, 12, 11] });
    const up = planFromLastSession(p, bench, 'dumbbell', gym, 5, [set(16, 12, 2), set(16, 12, 1), set(16, 12, 1)], 3);
    expect(up).toEqual({ weightKg: 18, increased: true, from: 16, targetReps: [8, 8, 8] });
  });

  it('plans one more rep per set, and covers an added set in weeks 9-12', () => {
    const squat = ex('back-squat'); // 6-10
    const plan = planFromLastSession(p, squat, 'smith', gym, 8, [set(60, 9, 2), set(60, 8, 2), set(60, 7, 2)], 4);
    expect(plan?.targetReps).toEqual([10, 9, 8, 8]);
    expect(planFromLastSession(p, squat, 'smith', gym, 8, [], 3)).toBeNull();
  });
});

describe('week 1 weight finding (spec 3c)', () => {
  const bench = ex('dumbbell-bench-press'); // 8-12
  it('too easy (RIR 3+ at the top of the range): up a step', () => {
    expect(nextSetWeight(p, bench, 'dumbbell', gym, [set(10, 12, 3)], 3, 'finding')).toEqual({ weightKg: 12, change: 'up' });
  });
  it('too hard (below the range): down a step', () => {
    expect(nextSetWeight(p, bench, 'dumbbell', gym, [set(10, 6, 0)], 3, 'finding')).toEqual({ weightKg: 8, change: 'down' });
  });
  it('in the range: keep the weight', () => {
    expect(nextSetWeight(p, bench, 'dumbbell', gym, [set(10, 10, 2)], 3, 'finding')).toEqual({ weightKg: 10, change: 'same' });
    expect(nextSetWeight(p, bench, 'dumbbell', gym, [set(10, 12, 2)], 3, 'finding')).toEqual({ weightKg: 10, change: 'same' });
  });
});

describe('a set that was too heavy', () => {
  const bench = ex('dumbbell-bench-press'); // 8-12
  const squat = ex('back-squat'); // 6-10
  it('counts the effort, not only the reps', () => {
    expect(tooHeavy(squat, set(40, 7, 0), 3)).toBe(true); // 4 reps at the target effort
    expect(tooHeavy(squat, set(40, 10, 1), 3)).toBe(false);
    expect(tooHeavy(bench, set(14, 5, 0), 1)).toBe(true);
    expect(tooHeavy(bench, set(14, 9, 1), 1)).toBe(false);
  });
  it('week 1: close to the limit goes down, even inside the range', () => {
    expect(nextSetWeight(p, squat, 'smith', gym, [set(40, 7, 0)], 3, 'finding')).toEqual({ weightKg: 35, change: 'down' });
  });
  it('next session goes lighter when the first set was too heavy', () => {
    // 14 kg: 5 reps with 0 left is worth 2 reps at 3 left, so 6 short: about 24% lighter.
    expect(planFromLastSession(p, bench, 'dumbbell', gym, 2, [set(14, 5, 0), set(14, 5, 0)], 2)).toEqual({ weightKg: 10, increased: false, lowered: true, from: 14, targetReps: [8, 8] });
  });
  it('tired later sets change nothing', () => {
    expect(planFromLastSession(p, bench, 'dumbbell', gym, 5, [set(14, 10, 2), set(14, 7, 1), set(14, 6, 1)], 3)).toMatchObject({ weightKg: 14, increased: false });
  });
  it('after going lighter mid-workout: back to a first weight that was fine, or stay on the lighter one', () => {
    expect(planFromLastSession(p, bench, 'dumbbell', gym, 5, [set(14, 9, 2), set(14, 7, 0), set(12, 10, 2)], 3)?.weightKg).toBe(14);
    expect(planFromLastSession(p, bench, 'dumbbell', gym, 5, [set(14, 5, 0), set(12, 9, 2), set(12, 8, 1)], 3)?.weightKg).toBe(12);
  });
  it('never goes below the lightest weight', () => {
    expect(nextSetWeight(p, squat, 'barbell', gym, [set(20, 3, 0)], 3, 'normal')).toEqual({ weightKg: 20, change: 'same' });
  });
});

describe('stalls and lighter weeks (spec 3d)', () => {
  const perf = (weightKg: number, ...reps: number[]) => ({ weightKg, reps });
  it('3 sessions with no extra reps at the same weight is a stall', () => {
    expect(isStalled([perf(60, 9, 8, 8), perf(60, 9, 8, 8), perf(60, 9, 8, 7), perf(60, 8, 8, 8)], 3)).toBe(true);
  });
  it('any extra rep or more weight is progress', () => {
    expect(isStalled([perf(60, 9, 8, 8), perf(60, 9, 8, 8), perf(60, 9, 9, 8), perf(60, 9, 9, 8)], 3)).toBe(false);
    expect(isStalled([perf(60, 9, 8, 8), perf(60, 9, 8, 8), perf(60, 9, 8, 8), perf(65, 6, 6, 6)], 3)).toBe(false);
  });
  it('needs enough sessions', () => {
    expect(isStalled([perf(60, 9), perf(60, 9), perf(60, 9)], 3)).toBe(false);
  });
  it('a deliberate drop starts a new build-up', () => {
    expect(isStalled([perf(60, 9), perf(60, 9), perf(54, 9), perf(54, 9)], 3)).toBe(false);
  });
  it('compares the same number of sets when the phase adds a set', () => {
    expect(isStalled([perf(60, 9, 9), perf(60, 9, 9, 9), perf(60, 9, 9, 9, 8), perf(60, 9, 9, 8, 9)], 3)).toBe(true);
  });
  it('assisted pull-ups: less assistance is progress', () => {
    expect(isStalled([perf(30, 8), perf(30, 8), perf(30, 8), perf(25, 8)], 3, true)).toBe(false);
    expect(isStalled([perf(30, 8), perf(30, 8), perf(30, 8), perf(30, 8)], 3, true)).toBe(true);
  });
  it('drops about 10%, rounded to the gym', () => {
    expect(dropWeight(p, 'smith', 60, gym)).toBe(55); // 54 rounds to 55 (2.5 kg steps)
    expect(dropWeight(p, 'dumbbell', 20, gym)).toBe(18);
    expect(dropWeight(p, 'assisted', 30, gym)).toBe(32.5); // more assistance
  });
  it('lighter week: half the sets, at least one', () => {
    expect(lighterSets(p, 4)).toBe(2);
    expect(lighterSets(p, 3)).toBe(2);
    expect(lighterSets(p, 2)).toBe(1);
  });
});

describe('right arm (spec 3e)', () => {
  it('caps the left arm at the right arm', () => {
    expect(capLeftReps(13, 11)).toBe(11);
    expect(capLeftReps(9, 11)).toBe(9);
  });

  it('one-arm sets go right then left, then the extra right-arm set in weeks 1-8', () => {
    const steps = buildSteps(p, ex('incline-dumbbell-curl'), 3, { first: false, extraRightArm: true, lighter: false });
    expect(steps).toEqual([
      { kind: 'work', set: 1, of: 2, side: 'right' },
      { kind: 'work', set: 1, of: 2, side: 'left' },
      { kind: 'work', set: 2, of: 2, side: 'right' },
      { kind: 'work', set: 2, of: 2, side: 'left' },
      { kind: 'extraRight' },
    ]);
    expect(buildSteps(p, ex('incline-dumbbell-curl'), 9, { first: false, extraRightArm: true, lighter: false }).some((s) => s.kind === 'extraRight')).toBe(false);
    expect(buildSteps(p, ex('hammer-curl'), 3, { first: false, extraRightArm: true, lighter: false }).some((s) => s.kind === 'extraRight')).toBe(false);
  });
});

describe('warm-up and rest (spec 3f, 3g)', () => {
  it('first exercise: bike, then 50% x 10 and 75% x 5', () => {
    const steps = buildSteps(p, ex('back-squat'), 3, { first: true, extraRightArm: true, lighter: false });
    expect(steps.slice(0, 3)).toEqual([
      { kind: 'bike', minutes: 5 },
      { kind: 'warmup', index: 1, percent: 50, reps: 10 },
      { kind: 'warmup', index: 2, percent: 75, reps: 5 },
    ]);
    expect(steps.filter((s) => s.kind === 'work')).toHaveLength(3);
  });

  it('warm-up weights are rounded to the gym', () => {
    expect(warmupWeight('smith', gym, 60, 50)).toBe(30);
    expect(warmupWeight('smith', gym, 65, 75)).toBe(50); // 48.75 rounds to 50
    expect(warmupWeight('barbell', gym, 30, 50)).toBe(20);
  });

  it('lighter week halves the working sets', () => {
    const steps = buildSteps(p, ex('back-squat'), 5, { first: false, extraRightArm: true, lighter: true });
    expect(steps.filter((s) => s.kind === 'work')).toHaveLength(2);
  });

  it('rest: 120 s compounds, 90 s isolations, none between arms, none after the last set', () => {
    expect(restSecFor(ex('back-squat'), { compound: null, isolation: null })).toBe(120);
    expect(restSecFor(ex('hammer-curl'), { compound: null, isolation: null })).toBe(90);
    expect(restSecFor(ex('hammer-curl'), { compound: 150, isolation: 60 })).toBe(60);
    expect(restAfter(p, { kind: 'work', set: 1, of: 2, side: 'right' }, 90, false)).toBe(0);
    expect(restAfter(p, { kind: 'work', set: 1, of: 2, side: 'left' }, 90, false)).toBe(90);
    expect(restAfter(p, { kind: 'warmup', index: 1, percent: 50, reps: 10 }, 120, false)).toBe(60);
    expect(restAfter(p, { kind: 'bike', minutes: 5 }, 120, false)).toBe(0);
    expect(restAfter(p, { kind: 'work', set: 3, of: 3 }, 120, true)).toBe(0);
  });
});

describe('timers from timestamps (spec 1)', () => {
  it('computes the remaining time from the clock, also after the phone was locked', () => {
    const t = startRest(1_000_000, 120);
    expect(restRemainingSec(t, 1_000_000)).toBe(120);
    expect(restRemainingSec(t, 1_000_000 + 30_500)).toBe(90);
    expect(restRemainingSec(t, 1_000_000 + 600_000)).toBe(0); // locked for 10 minutes
    expect(restTotalSec(t)).toBe(120);
  });

  it('+30 s extends the end, counting from now when rest is already over', () => {
    const t = startRest(0, 120);
    expect(restRemainingSec(addRest(t, 30, 10_000), 10_000)).toBe(140);
    expect(restRemainingSec(addRest(t, 30, 200_000), 200_000)).toBe(30);
  });

  it('formats the clock', () => {
    expect(formatClock(120)).toBe('2:00');
    expect(formatClock(65)).toBe('1:05');
    expect(formatClock(0)).toBe('0:00');
  });
});
