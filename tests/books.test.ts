// The six rules added on 2026-12-24 from the books Ivan found (spec 3i).
import { describe, expect, it } from 'vitest';
import { DEFAULT_GYM as gym, nextSetWeight, planFromLastSession, progressSlack, type LoadKind, type WorkSet } from '../src/lib/engine';
import { program as p } from '../src/lib/program';
import { cleanSettings, defaultSettings } from '../src/lib/settings';
import { lighterOffer, recoveryCheckDue } from '../src/lib/status';
import { currentStep, easierFor, exerciseById as ex, halfSets, historyFor, longestGap, newSession, painStreak, planForNext, practiceDue, practiceResult, progressionHint, suggestFor, type GymSessionExercise, type SessionExercise, type StartOptions, type SuggestContext, type WorkoutSession } from '../src/lib/workout';

const set = (weightKg: number, reps: number, rir: number): WorkSet => ({ weightKg, reps, rir });
const opts = (sessions: WorkoutSession[] = []): StartOptions => ({ extraRightArm: true, lighter: false, gym, rest: { compound: null, isolation: null }, sessions });
const [SQUAT, BENCH, PULLDOWN, LEGCURL] = [0, 1, 2, 3];

/** A Workout A on a date, with the given sets on some exercises; the rest is skipped. */
function doA(date: string, week: number, before: WorkoutSession[], sets: Record<number, WorkSet[]>, change: (s: WorkoutSession) => void = () => {}): WorkoutSession {
  const s = newSession(p, 'A', date, week, opts(before), Date.parse(date), `a-${date}`);
  s.exercises.forEach((e, i) => {
    for (const w of sets[i] ?? []) {
      while (currentStep(e) && currentStep(e)!.kind !== 'work') e.sets.push({ kind: currentStep(e)!.kind, at: 0 });
      e.sets.push({ kind: 'work', at: 0, ...w });
    }
  });
  change(s);
  s.finishedAt = Date.parse(date) + 1;
  return s;
}
const start = (date: string, week: number, before: WorkoutSession[]) => newSession(p, 'A', date, week, opts(before), Date.parse(date), 'now');
const context = (s: WorkoutSession, i: number, before: WorkoutSession[]): SuggestContext => {
  const se = s.exercises[i] as GymSessionExercise;
  return { p, ex: ex(p, se.exerciseId), se, week: s.week, gym, history: historyFor(before, se.key), lighter: halfSets(s, se) };
};
const work = (se: SessionExercise) => se.steps.filter((x) => x.kind === 'work').length;

describe('the first set decides, by about 4% a rep', () => {
  const press = ex(p, 'leg-press'); // 8-12, +5 kg
  const next = (done: WorkSet[], up: 'finding' | 'normal' | 'no' = 'normal', e = press, kind: LoadKind = 'machine') => nextSetWeight(p, e, kind, gym, done, 1, up);
  it('far off: more than one step', () => {
    expect(next([set(160, 3, 1)])).toEqual({ weightKg: 127.5, change: 'down' }); // 5 short: 20%
    expect(next([set(160, 7, 1)])).toEqual({ weightKg: 152.5, change: 'down' }); // 1 short: 4%
    expect(next([set(50, 7, 1)])).toEqual({ weightKg: 45, change: 'down' }); // at least one step
    expect(next([set(100, 1, 0)], 'normal')).toEqual({ weightKg: 67.5, change: 'down' }); // 8 short: 32%
  });
  it('later sets never change the weight', () => {
    expect(next([set(160, 10, 1), set(160, 6, 0)]).change).toBe('same');
    expect(next([set(160, 10, 1), set(160, 15, 3)], 'finding').change).toBe('same');
  });
  it('after a change, the first set at the new weight decides again', () => {
    expect(next([set(160, 3, 1), set(127.5, 6, 1)]).change).toBe('down');
    expect(next([set(160, 3, 1), set(127.5, 9, 1), set(127.5, 6, 0)]).change).toBe('same');
  });
  it('a first set above the range goes up, but not on a light day and never into too heavy', () => {
    expect(next([set(100, 15, 2)])).toEqual({ weightKg: 112.5, change: 'up' });
    expect(next([set(100, 15, 2)], 'no').change).toBe('same');
    expect(next([set(100, 12, 3)]).change).toBe('same');
    expect(next([set(4, 21, 2)], 'normal', ex(p, 'dumbbell-lateral-raise'), 'dumbbell').change).toBe('same'); // 6 kg is 50% more
  });
  it('week 1: very easy goes up by more, at most 20%', () => {
    expect(next([set(100, 20, 3)], 'finding')).toEqual({ weightKg: 120, change: 'up' });
    expect(next([set(100, 12, 3)], 'finding')).toEqual({ weightKg: 105, change: 'up' });
  });
  it('assisted pull-ups: more help, about 2.5 kg a rep', () => {
    expect(next([set(30, 2, 1)], 'normal', ex(p, 'assisted-pull-up'), 'assisted')).toEqual({ weightKg: 40, change: 'down' });
  });
  it('never offers 0 kg dumbbells', () => {
    expect(next([set(2, 5, 0)], 'normal', ex(p, 'dumbbell-lateral-raise'), 'dumbbell')).toEqual({ weightKg: 2, change: 'same' });
  });
  it('tells him that fewer reps later on is normal', () => {
    const before = [doA('2027-01-04', 5, [], { [PULLDOWN]: [set(50, 10, 2), set(50, 9, 2), set(50, 9, 1)] })];
    const s = start('2027-01-11', 6, before);
    s.exercises[PULLDOWN]!.sets.push({ kind: 'work', at: 0, ...set(50, 10, 1) }, { kind: 'work', at: 0, ...set(50, 7, 1) });
    expect(progressionHint(context(s, PULLDOWN, before))).toBe('Fewer reps now is normal tiredness. Stay at 50 kg.');
  });
});

describe('going up in weight', () => {
  it('the hint fits what is still possible today', () => {
    const before = [doA('2027-01-04', 5, [], { [PULLDOWN]: [set(50, 10, 2)] })];
    const hint = (w: WorkSet) => {
      const s = start('2027-01-11', 6, before);
      s.exercises[PULLDOWN]!.sets.push({ kind: 'work', at: 0, ...w });
      return progressionHint(context(s, PULLDOWN, before));
    };
    expect(hint(set(50, 12, 2))).toBe('The first set hit 12. Get at least 11 on the others and next time is 52.5 kg.');
    expect(hint(set(50, 10, 2))).toBe('Next step up is 52.5 kg: once the first set hits 12 reps and the others at least 11.');
  });
  const pull = ex(p, 'lat-pulldown'); // 8-12, +2.5 kg
  it('machines and bars: first set at the top, the others within one rep', () => {
    expect(planFromLastSession(p, pull, 'machine', gym, 5, [set(50, 12, 2), set(50, 11, 1), set(50, 11, 1)], 3)).toMatchObject({ weightKg: 52.5, increased: true });
    expect(planFromLastSession(p, pull, 'machine', gym, 5, [set(50, 12, 2), set(50, 11, 1), set(50, 10, 1)], 3)?.increased).toBe(false);
    expect(planFromLastSession(p, pull, 'machine', gym, 5, [set(50, 11, 2), set(50, 12, 1), set(50, 12, 1)], 3)?.increased).toBe(false);
  });
  it('dumbbells, and steps that are big for the weight: every set at the top', () => {
    expect(planFromLastSession(p, ex(p, 'dumbbell-bench-press'), 'dumbbell', gym, 5, [set(16, 12, 2), set(16, 11, 1), set(16, 12, 1)], 3)?.increased).toBe(false);
    expect(progressSlack(p, pull, 'cable', 10, gym)).toBe(0); // 2.5 kg on 10 kg is 25%
    expect(progressSlack(p, pull, 'cable', 40, gym)).toBe(1);
  });
});

describe('after a break of 2 weeks or more', () => {
  const before = [
    doA('2027-01-04', 5, [], { [SQUAT]: [set(60, 8, 2), set(60, 8, 2), set(60, 7, 1)], [BENCH]: [set(20, 12, 2), set(20, 12, 2), set(20, 12, 1)] }),
  ];
  it('starts about 10% lighter with half the sets, without the step up he had earned', () => {
    const s = start('2027-01-25', 8, before);
    expect(s.exercises[SQUAT]).toMatchObject({ easyFor: 'break', dropToKg: 55, returnKg: 60 });
    expect(work(s.exercises[SQUAT]!)).toBe(2);
    expect(s.exercises[BENCH]).toMatchObject({ dropToKg: 18, returnKg: 20 });
    expect(suggestFor(context(s, BENCH, before), currentStep(s.exercises[BENCH]!)!)).toMatchObject({ weightKg: 18, reps: 8 });
    expect(work(s.exercises[PULLDOWN]!)).toBe(3); // never done: find the weight as usual
  });
  it('is back at the old weight the time after', () => {
    const back = doA('2027-01-25', 8, before, { [SQUAT]: [set(55, 10, 3), set(55, 10, 3)] });
    const s = start('2027-02-01', 9, [...before, back]);
    expect(s.exercises[SQUAT]?.easyFor).toBeUndefined();
    const plan = planForNext(p, ex(p, 'back-squat'), 'smith', gym, historyFor([...before, back], 'back-squat@smith'), 9, false);
    expect(plan).toMatchObject({ weightKg: 60, returned: true, from: 55, targetReps: [9, 9, 8, 8] });
  });
  it('but not when even the lighter weight was too heavy', () => {
    const back = doA('2027-01-25', 8, before, { [SQUAT]: [set(55, 4, 0), set(55, 4, 0)] });
    expect(planForNext(p, ex(p, 'back-squat'), 'smith', gym, historyFor([...before, back], 'back-squat@smith'), 9, false)).toMatchObject({ lowered: true });
  });
  it('looks at gym workouts, so one missed Workout A is not a break', () => {
    const c = { ...doA('2027-01-15', 6, [], {}), id: 'c', workout: 'C' as const };
    expect(longestGap([...before, c], '2027-01-04', '2027-01-20')).toBe(11);
    expect(start('2027-01-20', 7, [...before, c]).exercises[SQUAT]?.easyFor).toBeUndefined();
    expect(start('2027-01-17', 6, before).exercises[SQUAT]?.easyFor).toBeUndefined(); // 13 days
    expect(start('2027-01-18', 7, before).exercises[SQUAT]?.easyFor).toBe('break'); // 14 days
  });
  it('B and C are also lighter the first time back', () => {
    const c = { ...doA('2027-01-25', 8, [], {}), id: 'back-with-another' };
    expect(easierFor(p, ex(p, 'back-squat'), 'smith', 'back-squat@smith', gym, [...before, c], '2027-01-27', 8)?.reason).toBe('break');
  });
});

describe('stuck: one lighter session, then the same weight', () => {
  it('goes back to the weight he was stuck at', () => {
    const stuck = ['2027-01-04', '2027-01-11'].map((d, i) => doA(d, 5 + i, [], { [SQUAT]: [set(60, 8, 1), set(60, 7, 1), set(60, 7, 1)] }));
    const easy = doA('2027-01-18', 7, stuck, { [SQUAT]: [set(55, 9, 3), set(55, 9, 3), set(55, 9, 3)] }, (s) => Object.assign(s.exercises[SQUAT]!, { easyFor: 'stall', dropToKg: 55, returnKg: 60 }));
    expect(planForNext(p, ex(p, 'back-squat'), 'smith', gym, historyFor([...stuck, easy], 'back-squat@smith'), 8, false)).toMatchObject({ weightKg: 60, returned: true, targetReps: [9, 8, 8] });
    // He ignored it and lifted the full weight: nothing to go back to.
    const full = { ...easy, exercises: easy.exercises.map((e, i) => (i === SQUAT ? { ...e, sets: e.sets.map((x) => ({ ...x, ...(x.kind === 'work' ? { weightKg: 60 } : {}) })) } : e)) };
    expect(planForNext(p, ex(p, 'back-squat'), 'smith', gym, historyFor([...stuck, full], 'back-squat@smith'), 8, false)?.returned).toBeUndefined();
  });
});

describe('joint pain lightens only what hurt', () => {
  const hurt = doA('2027-01-04', 5, [], { [SQUAT]: [set(60, 8, 2)], [PULLDOWN]: [set(50, 10, 2)] }, (s) => (s.exercises[SQUAT]!.pain = true));
  it('that exercise only', () => {
    const s = start('2027-01-11', 6, [hurt]);
    expect(s.exercises[SQUAT]).toMatchObject({ easyFor: 'pain', dropToKg: 55, returnKg: 60 });
    expect(work(s.exercises[SQUAT]!)).toBe(2);
    expect(s.exercises[PULLDOWN]?.easyFor).toBeUndefined();
    expect(work(s.exercises[PULLDOWN]!)).toBe(3);
  });
  it('hurts again: lighter again; then back in steps, not all at once', () => {
    const again = doA('2027-01-11', 6, [hurt], { [SQUAT]: [set(55, 8, 3)] }, (s) => (s.exercises[SQUAT]!.pain = true));
    const third = start('2027-01-18', 7, [hurt, again]);
    expect(third.exercises[SQUAT]).toMatchObject({ easyFor: 'pain', dropToKg: 50, returnKg: 60 });
    expect(painStreak(historyFor([hurt, again], 'back-squat@smith'))).toBe(2);
    const fine = doA('2027-01-18', 7, [hurt, again], { [SQUAT]: [set(50, 9, 3)] });
    expect(planForNext(p, ex(p, 'back-squat'), 'smith', gym, historyFor([hurt, again, fine], 'back-squat@smith'), 8, false)).toMatchObject({ weightKg: 55, returned: true });
  });
});

describe('the weekly questions', () => {
  const settings = { ...defaultSettings(p, '2026-12-05') }; // week 1 starts 7 Dec 2026
  const w1 = doA('2026-12-07', 1, [], { [SQUAT]: [set(40, 8, 3)] });
  it('asks about last week until the first workout of this week, once', () => {
    expect(recoveryCheckDue(p, settings, [w1], '2026-12-10')).toBeNull(); // week 1 itself
    expect(recoveryCheckDue(p, settings, [w1], '2026-12-14')).toBe(1);
    expect(recoveryCheckDue(p, settings, [], '2026-12-14')).toBeNull(); // did not train
    expect(recoveryCheckDue(p, settings, [w1, doA('2026-12-14', 2, [], {})], '2026-12-15')).toBeNull();
    expect(recoveryCheckDue(p, { ...settings, weekChecks: [{ week: 1, yes: [] }] }, [w1], '2026-12-14')).toBeNull();
  });
  it('two or more: offers this week lighter; one does not', () => {
    const with2 = { ...settings, weekChecks: [{ week: 1, yes: ['sleep' as const, 'stress' as const] }] };
    expect(lighterOffer(p, with2, [w1], '2026-12-14')).toMatchObject({ week: 2, reason: 'tired' });
    expect(lighterOffer(p, { ...with2, lighterDeclinedWeeks: [2] }, [w1], '2026-12-14')).toBeNull();
    expect(lighterOffer(p, with2, [w1], '2026-12-21')).toBeNull(); // old answers do not count
    expect(lighterOffer(p, { ...settings, weekChecks: [{ week: 1, yes: ['aches' as const] }] }, [w1], '2026-12-14')).toBeNull();
  });
  it('keeps good answers from a backup and drops broken ones', () => {
    const s = cleanSettings(p, { ...settings, weekChecks: [{ week: 2, yes: ['sleep', 'nonsense'] }, { week: 999, yes: [] }, null], practiceSkippedOn: 'x' });
    expect(s.weekChecks).toEqual([{ week: 2, yes: ['sleep'] }]);
    expect(s.practiceSkippedOn).toBeNull();
  });
});

describe('practice set', () => {
  const ready = (week: number, date: string, before: WorkoutSession[] = []) => {
    const s = start(date, week, before);
    s.exercises[LEGCURL]!.sets.push({ kind: 'work', at: 0, ...set(30, 12, 2) });
    return s;
  };
  it('only on the last set of a small machine exercise, from week 3', () => {
    const s = ready(5, '2027-01-04');
    expect(practiceDue(p, s, s.exercises[LEGCURL]!, [], null)).toBe(true);
    expect(practiceDue(p, s, s.exercises[SQUAT]!, [], null)).toBe(false);
    expect(practiceDue(p, start('2027-01-04', 5, []), start('2027-01-04', 5, []).exercises[LEGCURL]!, [], null)).toBe(false); // first set
    const early = ready(1, '2026-12-07');
    expect(practiceDue(p, early, early.exercises[LEGCURL]!, [], null)).toBe(false);
  });
  it('never with the arm exercises or dumbbells', () => {
    const s = start('2027-01-04', 5, []);
    for (const i of [BENCH, 4, 5]) {
      const e = s.exercises[i]!;
      while (e.sets.length < e.steps.length - 1) e.sets.push({ kind: 'work', at: 0, ...set(8, 12, 2) });
      expect(practiceDue(p, s, e, [], null)).toBe(false);
    }
  });
  it('about once a month, and "not today" waits a week', () => {
    const did = ready(5, '2027-01-04');
    did.exercises[LEGCURL]!.sets.push({ kind: 'work', at: 0, ...set(30, 14, 0), guess: 11 });
    Object.assign(did, { id: 'did', finishedAt: 1 });
    const soon = ready(6, '2027-01-11');
    const later = ready(9, '2027-02-01');
    expect(practiceDue(p, soon, soon.exercises[LEGCURL]!, [did], null)).toBe(false);
    expect(practiceDue(p, later, later.exercises[LEGCURL]!, [did], null)).toBe(true);
    expect(practiceDue(p, later, later.exercises[LEGCURL]!, [did], '2027-01-30')).toBe(false);
  });
  it('says how close the guess was', () => {
    const r = (reps: number, guess: number) => practiceResult({ kind: 'work', at: 0, reps, guess });
    expect(r(14, 12)).toContain('there were 2. Well judged');
    expect(r(17, 12)).toContain('you can usually do 3 more');
    expect(r(12, 12)).toContain('there were 0.');
    expect(r(12, 12)).toContain('already at your limit');
    expect(practiceResult({ kind: 'work', at: 0, reps: 12 })).toBeNull();
  });
});
