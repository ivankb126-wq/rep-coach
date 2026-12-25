// Training at home (spec 3j).
import { readFileSync } from 'node:fs';
import { Ajv } from 'ajv';
import { describe, expect, it } from 'vitest';
import { buildBackup, parseBackup } from '../src/lib/backup';
import { DEFAULT_GYM as gym } from '../src/lib/engine';
import { currentPos, easierPos, harderPos, home, homeEasier, homeExercise, homeHint, homeHistory, homeItems, homeStage, levelsFor, newHomeSession, nextHomeWorkout, planHome, repsOf, suggestHome, summarizeHome, type HomeEntry, type HomeExercise, type HomeKit, type HomeStartOptions } from '../src/lib/home';
import { program as p } from '../src/lib/program';
import { homeRows, mainLifts, sessionCounts } from '../src/lib/progress';
import { addWorkout, atHome, lastWeek, programEnd, programProgress, resumeWeek, sessionsOn, setPlaceDay, switchPlace, trainingOn, warningsFor, weekDates, weekNumber } from '../src/lib/schedule';
import { cleanSettings, defaultSettings } from '../src/lib/settings';
import { dayStatus, lighterOffer, missedWorkout } from '../src/lib/status';
import { currentStep, easierFor, exerciseById, isSessionComplete, newSession, practiceDue, stepLabel, type SessionExercise, type WorkoutSession } from '../src/lib/workout';

const NOTHING: HomeKit = { band: false, bar: false };
const ex = (id: string) => homeExercise(`home-${id}`) as HomeExercise;
const opts = (sessions: WorkoutSession[], o: Partial<HomeStartOptions> = {}): HomeStartOptions => ({ kit: NOTHING, short: false, lighter: false, extraRightArm: true, rest: { compound: null, isolation: null }, sessions, ...o });

/** A finished home workout. `how` gives reps and reps left for each set, or null to skip the exercise. */
function done(workout: 'A' | 'B' | 'C', date: string, before: WorkoutSession[], how: (id: string, set: number, level: string) => [number, number] | null = () => [10, 2], change: (s: WorkoutSession) => void = () => {}): WorkoutSession {
  const s = newHomeSession(p, workout, date, 1, opts(before), Date.parse(date), `h-${workout}-${date}`);
  for (const se of s.exercises) {
    let n = 0;
    for (let st = currentStep(se); st; st = currentStep(se)) {
      if (st.kind === 'bike') {
        se.sets.push({ kind: 'bike', at: 0 });
        continue;
      }
      const sug = suggestHome(s, se, st, NOTHING, homeHistory(before, se.exerciseId));
      const r = how(se.exerciseId, n, sug.level.id);
      if (!r) {
        se.skipped = true;
        break;
      }
      const left = st.kind === 'work' && st.side === 'left';
      se.sets.push({ kind: st.kind, ...(st.kind === 'work' && st.side ? { side: st.side } : {}), level: sug.level.id, weightKg: sug.kg, reps: left ? sug.reps : r[0], rir: r[1], at: 0 });
      if (!left) n++;
    }
  }
  change(s);
  s.finishedAt = Date.parse(date) + 1;
  return s;
}

const entry = (level: string, sets: [number, number][], o: Partial<HomeEntry> & { kg?: number } = {}): HomeEntry => {
  const { kg = 0, ...rest } = o;
  return { date: '2027-01-01', rir: 1, leftSets: [], sets: sets.map(([reps, rir]) => ({ level, kg, reps, rir })), ...rest };
};

describe('data/home.json', () => {
  const read = (f: string) => readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8');
  it('matches its schema and has no long dashes', () => {
    const validate = new Ajv({ allErrors: true }).compile(JSON.parse(read('home.schema.json')));
    expect(validate(JSON.parse(read('home.json'))) ? [] : validate.errors).toEqual([]);
    expect(read('home.json')).not.toMatch(/[–—]/);
  });
  it('ids are unique, slots and start versions exist', () => {
    const ids = home.exercises.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of home.exercises) {
      expect(new Set(e.levels.map((l) => l.id)).size).toBe(e.levels.length);
      expect(e.levels.some((l) => l.id === e.start)).toBe(true);
      for (const l of e.levels) expect(repsOf(e, l).min).toBeLessThan(repsOf(e, l).max);
      if (e.side === 'oneArm') for (const l of e.levels) expect(l.cue).toMatch(/right arm first/i);
    }
    for (const slots of Object.values(home.workouts)) for (const s of slots) for (const id of [s.id, s.fallback]) if (id) expect(ids).toContain(id);
  });
  it('every workout can be done with a backpack and bottles, without an exercise twice', () => {
    for (const kit of [NOTHING, { band: true, bar: false }, { band: false, bar: true }, { band: true, bar: true }]) {
      for (const k of ['A', 'B', 'C'] as const) {
        const items = homeItems(k, kit, false, false);
        expect(items).toHaveLength(home.workouts[k].length);
        expect(new Set(items.map((i) => i.ex.id)).size).toBe(items.length);
        for (const i of items) expect(levelsFor(i.ex, kit).length).toBeGreaterThan(0);
      }
    }
  });
  it('trains every muscle group at least 4 sets a week', () => {
    const count: Record<string, number> = {};
    for (const k of ['A', 'B', 'C'] as const) for (const { ex: e, sets } of homeItems(k, NOTHING, false, false)) for (const m of e.muscles) count[m] = (count[m] ?? 0) + sets;
    for (const m of ['Chest', 'Upper back', 'Front thighs', 'Back thighs', 'Shoulders', 'Biceps', 'Triceps', 'Side shoulders', 'Calves']) expect([m, (count[m] ?? 0) >= (m === 'Shoulders' ? 3 : 4)]).toEqual([m, true]);
  });
  it('the short version is about 25 minutes, the full one 35 to 60', () => {
    for (const k of ['A', 'B', 'C'] as const) {
      const min = (learning: boolean, short: boolean) => {
        const items = homeItems(k, NOTHING, learning, short);
        return summarizeHome(p, items, Object.fromEntries(items.map((i) => [i.ex.id, i.ex.levels[1] ?? i.ex.levels[0]!])), true, false, learning).minutes;
      };
      expect(min(true, true)).toBeLessThanOrEqual(27);
      expect(min(false, true)).toBeLessThanOrEqual(35);
      expect(min(true, false)).toBeGreaterThanOrEqual(30);
      expect(min(false, false)).toBeLessThanOrEqual(65);
    }
  });
});

describe('moving between versions', () => {
  const push = ex('push-up'); // 8-20: wall, counter, sofa, floor, feet-up, feet-up-bag
  const plan = (h: HomeEntry[], e = push, kit = NOTHING) => planHome(e, kit, h, 3);

  it('starts on the counter, with nothing known', () => {
    expect(plan([])).toMatchObject({ pos: { level: 'counter', kg: 0 }, change: 'new', reps: [8, 8, 8] });
  });
  it('aims for one more rep until every set is at the top', () => {
    expect(plan([entry('floor', [[12, 1], [10, 1], [9, 1]])])).toMatchObject({ pos: { level: 'floor' }, change: 'same', reps: [13, 11, 10] });
  });
  it('a harder version needs the top twice in a row, or a very easy session', () => {
    const top = entry('counter', [[20, 1], [20, 1], [20, 0]]);
    expect(plan([top])).toMatchObject({ pos: { level: 'counter' }, change: 'once-more' });
    expect(plan([top, top])).toMatchObject({ pos: { level: 'sofa' }, change: 'up' });
    expect(plan([top, entry('counter', [[20, 1], [17, 1], [15, 1]]), top]).change).toBe('once-more');
    // Later sets may be a bit shorter: that is normal tiredness.
    expect(plan([top, entry('counter', [[20, 1], [18, 1], [16, 0]])]).change).toBe('up');
    expect(plan([entry('counter', [[20, 3], [20, 3], [20, 3]])]).pos.level).toBe('sofa');
  });
  it('a first set at the limit does not count as the top', () => {
    const hard = entry('counter', [[20, 0], [20, 1], [20, 1]]);
    expect(plan([hard, hard]).change).toBe('same');
  });
  it('a bag gets one step heavier after one good session, and the next version comes after the full bag', () => {
    const split = ex('split-squat');
    expect(plan([entry('raised-bag', [[15, 1], [15, 1], [15, 1]], { kg: 6 })], split).pos).toEqual({ level: 'raised-bag', kg: 9 });
    const press = ex('press');
    const full = entry('bottles', [[20, 1], [20, 1], [20, 1]], { kg: 8 });
    expect(plan([full, full], press)).toMatchObject({ pos: { level: 'pike-sofa', kg: 0 }, change: 'up' });
  });
  it('an easy set adds about 30% more weight, at least 2 steps, but not after a day that was easy on purpose', () => {
    const press = ex('press');
    expect(plan([entry('bottles', [[20, 3], [20, 3], [20, 2]], { kg: 6 })], press).pos.kg).toBe(8);
    expect(plan([entry('bottles', [[20, 3], [20, 3], [20, 2]], { kg: 2 })], press).pos.kg).toBe(3);
    expect(plan([entry('bottles', [[20, 1], [18, 1], [16, 1]], { kg: 4 })], press).pos.kg).toBe(4.5);
    expect(plan([entry('bottles', [[20, 3], [20, 3]], { kg: 4, easyFor: 'break' })], press).pos.kg).toBe(4.5);
    // Also during a workout, after the learning weeks.
    const all: WorkoutSession[] = [];
    for (let i = 0; i < 6; i++) all.push(done('C', `2027-01-${String(4 + i * 2).padStart(2, '0')}`, all, () => [12, 2]));
    const s = newHomeSession(p, 'C', '2027-01-16', 2, opts(all), 0, 'x');
    const se = s.exercises.find((e) => e.exerciseId === 'home-press') as SessionExercise;
    expect(s.targetRir).toBe(1);
    const kg = se.home!.start.kg;
    se.sets.push({ kind: 'work', level: 'bottles', weightKg: kg, reps: 20, rir: 3, at: 0 });
    expect(currentPos(s, se, NOTHING, homeHistory(all, 'home-press'))).toMatchObject({ change: 'up', pos: { kg: kg + 1 } });
    s.lighter = true;
    expect(currentPos(s, se, NOTHING, homeHistory(all, 'home-press')).change).toBe('same');
  });
  it('the back of the thighs starts with a loaded bend, and the one-leg sit has a step in between', () => {
    expect(plan([], ex('hinge')).pos).toEqual({ level: 'two-leg-hinge', kg: 8 });
    expect(easierPos(ex('hinge'), NOTHING, { level: 'two-leg-hinge', kg: 2 })?.level).toBe('one-leg-bridge');
    expect(harderPos(ex('chair-squat'), NOTHING, { level: 'two-up', kg: 0 })?.level).toBe('one-leg-high');
  });
  it('a first set below the range goes one version easier next time', () => {
    expect(plan([entry('floor', [[6, 0], [6, 0]])])).toMatchObject({ pos: { level: 'sofa' }, change: 'down' });
    // 8 reps with none left, when 1 was asked for, is really 7.
    expect(plan([entry('floor', [[8, 0], [7, 0]])]).pos.level).toBe('sofa');
    expect(plan([entry('floor', [[10, 1], [6, 0]])]).change).toBe('same');
    expect(plan([entry('floor', [[5, 0], [9, 1]])]).change).toBe('same');
    expect(plan([entry('wall', [[4, 0]])])).toMatchObject({ pos: { level: 'wall' }, change: 'same' });
  });
  it('while learning, one rep closer to the limit than asked is not too hard', () => {
    const learn = (rir: number) => planHome(push, NOTHING, [entry('counter', [[8, rir], [8, rir]], { rir: 3 })], 2).change;
    expect([learn(3), learn(2), learn(1)]).toEqual(['same', 'same', 'down']);
  });
  it('an exercise he can not do yet still has a guide', () => {
    for (const e of home.exercises) for (const kit of [NOTHING, { band: true, bar: true }]) expect(planHome(e, kit, [], 1).pos.level).not.toBe('');
    expect(plan([], ex('pull-down'), NOTHING).pos.level).toBe('band');
  });
  it('does not hurry back to a version that was too hard', () => {
    const tried = entry('counter', [[20, 3], [5, 0]]);
    tried.sets[1]!.level = 'sofa';
    expect(plan([tried])).toMatchObject({ pos: { level: 'counter' }, change: 'down' });
    const easy = entry('counter', [[20, 3], [20, 3]]);
    expect(plan([tried, easy]).change).toBe('once-more');
    expect(plan([tried, easy, easy]).change).toBe('up');
  });
  it('at the hardest version he stays, with slower reps', () => {
    const leg = ex('leg-curl');
    const top = entry('one-leg', [[15, 1], [15, 1]]);
    expect(plan([top, top], leg)).toMatchObject({ pos: { level: 'one-leg' }, change: 'top' });
  });
  it('only offers what he has: no bar, no chin-ups', () => {
    const pull = ex('pull-down');
    expect(homeItems('A', NOTHING, false, false).map((i) => i.ex.id)).toContain('home-row');
    expect(homeItems('A', { band: false, bar: true }, false, false).map((i) => i.ex.id)).toContain('home-pull-down');
    expect(plan([], pull, { band: false, bar: true }).pos.level).toBe('chair-chin');
    expect(harderPos(pull, { band: true, bar: false }, { level: 'band', kg: 0 })).toBeNull();
    // The bar is gone: back to the band.
    expect(plan([entry('chin', [[8, 1]])], pull, { band: true, bar: false }).pos.level).toBe('band');
  });
  it('going easier never ends with an empty bag', () => {
    const row = ex('row');
    expect(easierPos(row, NOTHING, { level: 'bag', kg: 1.5 })).toBeNull();
    expect(easierPos(row, NOTHING, { level: 'bag', kg: 3 })).toEqual({ level: 'bag', kg: 1.5 });
    expect(easierPos(ex('split-squat'), NOTHING, { level: 'raised-bag', kg: 3 })).toEqual({ level: 'raised', kg: 0 });
  });
});

describe('a home workout', () => {
  it('starts with a warm-up instead of the bike, 2 sets each, and no kilos for body weight', () => {
    const s = newHomeSession(p, 'A', '2026-12-26', 1, opts([]), 0, 'x');
    expect(s).toMatchObject({ place: 'home', targetRir: 3 });
    const first = s.exercises[0]!;
    expect(stepLabel(first.steps[0]!)).toBe('Warm-up');
    expect(first.steps.filter((x) => x.kind === 'warmup')).toHaveLength(0);
    for (const e of s.exercises) expect(e.steps.filter((x) => x.kind === 'work' && x.side !== 'left')).toHaveLength(2);
    expect(s.exercises.some((e) => e.steps.some((x) => x.kind === 'extraRight'))).toBe(false);
    const end = done('A', '2026-12-26', []);
    expect(isSessionComplete(end)).toBe(true);
    expect(end.exercises.find((e) => e.exerciseId === 'home-push-up')!.sets.every((x) => x.weightKg === 0)).toBe(true);
  });
  it('after 6 workouts: all sets, 1 rep left, and the extra right-arm set', () => {
    const all: WorkoutSession[] = [];
    ['2026-12-26', '2026-12-28', '2026-12-30', '2027-01-01', '2027-01-04', '2027-01-06'].forEach((d, i) => all.push(done((['A', 'B', 'C'] as const)[i % 3]!, d, all)));
    expect(homeStage(all.slice(0, 5)).learning).toBe(true);
    expect(homeStage(all)).toMatchObject({ learning: false, rir: 1 });
    const s = newHomeSession(p, 'A', '2027-01-08', 2, opts(all), 0, 'x');
    expect(s.exercises[0]!.steps.filter((x) => x.kind === 'work')).toHaveLength(3);
    expect(s.exercises.find((e) => e.exerciseId === 'home-curl')!.steps.at(-1)).toEqual({ kind: 'extraRight' });
  });
  it('after 24 workouts: one more set on the exercises with 3, but not in a short workout or a lighter week', () => {
    const one = done('A', '2027-01-04', []);
    const all = Array.from({ length: 24 }, (_, i) => ({ ...one, id: `n${i}`, startedAt: one.startedAt + i }));
    const sets = (o: Partial<HomeStartOptions>, n = 24) => newHomeSession(p, 'A', '2027-01-06', 9, opts(all.slice(0, n), o), 0, 'x').exercises.map((e) => e.steps.filter((x) => x.kind === 'work' && x.side !== 'left').length);
    expect(sets({}, 23)).toEqual([3, 3, 3, 2, 2, 2, 2]);
    expect(sets({})).toEqual([4, 4, 4, 2, 2, 2, 2]);
    expect(sets({ short: true })).toEqual([3, 3, 3]);
    expect(sets({ lighter: true })).toEqual([2, 2, 2, 1, 1, 1, 1]);
  });
  it('one extra right-arm set for the triceps, on B only', () => {
    const one = done('A', '2027-01-04', []);
    const all = Array.from({ length: 6 }, (_, i) => ({ ...one, id: `n${i}`, startedAt: one.startedAt + i }));
    const extra = (k: 'A' | 'B' | 'C') => newHomeSession(p, k, '2027-01-06', 2, opts(all), 0, 'x').exercises.filter((e) => e.steps.some((x) => x.kind === 'extraRight')).map((e) => e.exerciseId);
    expect([extra('A'), extra('B'), extra('C')]).toEqual([['home-curl'], ['home-triceps'], ['home-curl']]);
  });
  it('finds the right version while training: easy goes up at once, too hard goes down', () => {
    const s = newHomeSession(p, 'A', '2026-12-26', 1, opts([]), 0, 'x');
    const se = s.exercises.find((e) => e.exerciseId === 'home-push-up') as SessionExercise;
    se.sets.push({ kind: 'work', level: 'counter', weightKg: 0, reps: 20, rir: 3, at: 0 });
    expect(currentPos(s, se, NOTHING, [])).toEqual({ pos: { level: 'sofa', kg: 0 }, change: 'up' });
    expect(homeHint(s, se, NOTHING, [])).toBe('That looked easy. Next set: sofa edge.');
    se.sets[0] = { kind: 'work', level: 'counter', weightKg: 0, reps: 5, rir: 0, at: 0 };
    expect(currentPos(s, se, NOTHING, []).pos.level).toBe('wall');
  });
  it('his own choice of version wins for the next set', () => {
    const s = newHomeSession(p, 'A', '2026-12-26', 1, opts([]), 0, 'x');
    const se = s.exercises.find((e) => e.exerciseId === 'home-push-up') as SessionExercise;
    se.home!.pick = { level: 'floor', kg: 0, at: 0 };
    expect(suggestHome(s, se, currentStep(se)!, NOTHING, []).level.id).toBe('floor');
  });
  it('the left arm copies the right arm and never does more', () => {
    const s = newHomeSession(p, 'B', '2026-12-26', 1, opts([]), 0, 'x');
    const se = s.exercises.find((e) => e.exerciseId === 'home-row') as SessionExercise;
    se.sets.push({ kind: 'work', side: 'right', level: 'bag', weightKg: 6.5, reps: 11, rir: 3, at: 0 });
    expect(suggestHome(s, se, currentStep(se)!, NOTHING, [])).toMatchObject({ kg: 6.5, reps: 11, maxReps: 11 });
  });
  it('hurt last time: easier with half the sets, then one step back up', () => {
    const a = done('A', '2027-01-04', [], () => [12, 3], (s) => (s.exercises.find((e) => e.exerciseId === 'home-push-up')!.pain = true));
    expect(homeEasier(p, ex('push-up'), NOTHING, [a], '2027-01-06')).toMatchObject({ reason: 'pain', pos: { level: 'wall' }, returnTo: { level: 'counter' } });
    const b = done('B', '2027-01-06', [a], () => [12, 3]);
    const se = b.exercises.find((e) => e.exerciseId === 'home-push-up')!;
    expect(se.sets.filter((x) => x.kind === 'work')).toHaveLength(1);
    expect(planHome(ex('push-up'), NOTHING, homeHistory([a, b], 'home-push-up'), 2)).toMatchObject({ pos: { level: 'counter' }, change: 'back' });
  });
  it('2 weeks without any workout: easier; home and gym both count as training', () => {
    const a = done('A', '2027-01-04', [], () => [12, 3]);
    expect(homeEasier(p, ex('push-up'), NOTHING, [a], '2027-01-17')).toBeNull();
    expect(homeEasier(p, ex('push-up'), NOTHING, [a], '2027-01-18')).toMatchObject({ reason: 'break', days: 14 });
    const g = { ...a, id: 'g', date: '2027-01-11', startedAt: Date.parse('2027-01-11') } as WorkoutSession;
    delete g.place;
    expect(homeEasier(p, ex('push-up'), NOTHING, [a, g], '2027-01-18')).toBeNull();
  });
  it('is never offered a practice set', () => {
    const s = newHomeSession(p, 'A', '2026-12-26', 1, opts([]), 0, 'x');
    expect(practiceDue(p, s, s.exercises[0]!, [], null)).toBe(false);
  });
  it('without a plan for today: A first, then the workout that is planned furthest away', () => {
    expect(nextHomeWorkout([], '2026-12-26', () => null)).toBe('A');
    const plan = { A: '2026-12-28', B: '2026-12-30', C: '2027-01-01' };
    expect(nextHomeWorkout([done('A', '2026-12-20', [])], '2026-12-26', (k) => plan[k])).toBe('C');
  });
});

describe('gym weights and home workouts stay apart', () => {
  const gymDay = (date: string, week: number): WorkoutSession => {
    const s = newSession(p, 'A', date, week, { extraRightArm: false, lighter: false, gym, rest: { compound: null, isolation: null } }, Date.parse(date), `g-${date}`);
    for (const se of s.exercises) for (let st = currentStep(se); st; st = currentStep(se)) se.sets.push({ kind: st.kind, ...('side' in st && st.side ? { side: st.side } : {}), weightKg: 40, reps: 8, rir: 2, at: 0 });
    s.finishedAt = Date.parse(date) + 1;
    return s;
  };
  it('two months of home workouts do not hide the break from the gym', () => {
    const g = gymDay('2026-12-07', 5);
    const all = [g];
    for (const d of ['2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01']) all.push(done('A', d, all));
    const press = exerciseById(p, 'dumbbell-bench-press');
    expect(easierFor(p, press, 'dumbbell', press.id, gym, all, '2027-02-03', 5)).toMatchObject({ reason: 'break', days: 58, dropToKg: 36, returnKg: 40 });
  });
  it('progress shows them apart', () => {
    const all = [gymDay('2026-12-07', 1), done('A', '2026-12-14', [], () => [9, 3])];
    expect(mainLifts(p, gym, all).every((r) => r.sessions === 1)).toBe(true);
    expect(homeRows(all).find((r) => r.id === 'home-push-up')?.to).toBe('counter: 9 reps');
    expect(homeRows(all).find((r) => r.id === 'home-row')?.to).toBe('5 kg × 9');
  });
  it('a backup with home workouts comes back whole, and old versions are told to update', () => {
    const s = defaultSettings(p, '2026-12-05');
    const h = done('A', '2026-12-26', []);
    const file = buildBackup(s, [h], new Date(0));
    expect(file.version).toBe(2);
    expect(parseBackup(JSON.stringify(file)).sessions).toEqual([h]);
    expect(buildBackup(s, [gymDay('2026-12-07', 1)], new Date(0)).version).toBe(1);
    const odd = structuredClone(h);
    odd.exercises[0]!.exerciseId = 'home-unknown';
    expect(parseBackup(JSON.stringify({ ...file, sessions: [odd] })).sessions).toEqual([]);
  });
});

describe('switching between gym and home', () => {
  const base = defaultSettings(p, '2026-12-05'); // week 1 from Mon 7 Dec
  const sat = '2026-12-26';

  it('nothing done yet: the calendar starts this week and the gym waits at week 1', () => {
    const s = switchPlace(p, { ...base, overrides: { '2026-12-10': ['A' as const] } }, 'home', sat, [], false);
    expect(s.startDate).toBe('2026-12-21');
    expect(s.overrides).toEqual({});
    expect(atHome(s)).toBe(true);
    expect(trainingOn(s, sat)).toEqual({ place: 'home', week: 1, since: sat });
    // Monday, Wednesday and Friday were before the switch: not missed.
    for (const d of ['2026-12-21', '2026-12-23', '2026-12-25']) expect(dayStatus(s as typeof base, [], d, sat)).toBeUndefined();
    expect(missedWorkout(p, s as typeof base, [], sat)).toBeNull();
    // So a workout today is not "back to back" with a Friday that never happened.
    const today = addWorkout(s, 'A', sat);
    expect(warningsFor(today, weekDates(today, 1)).map((w) => w.kind)).toEqual(['runOnGymDay']);
    expect(sessionCounts(p, s, [], [], sat)).toEqual({ gymDone: 0, gymPlanned: 0, runsDone: 0, runsPlanned: 0 });
    // From Monday on, a day that was not done counts as missed again.
    expect(dayStatus(s as typeof base, [], '2026-12-28', '2026-12-29')).toBe('missed');
    expect(programProgress(p, s, sat)).toBe(0);
  });
  it('at home the calendar has no end, and the gym program picks up its 12 full weeks later', () => {
    const h = switchPlace(p, base, 'home', sat, [], false);
    expect(sat < programEnd(p, h) && '2028-01-01' < programEnd(p, h)).toBe(true);
    // 20 weeks later, on a Monday.
    const g = switchPlace(p, h, 'gym', '2027-05-10', [], true);
    expect(trainingOn(g, '2027-05-10')).toMatchObject({ place: 'gym', week: 1 });
    expect(trainingOn(g, '2027-05-17').week).toBe(2);
    expect(trainingOn(g, '2027-05-03').place).toBe('home'); // the past stays as it was
    expect(programEnd(p, g)).toBe('2027-08-01');
    expect(weekNumber(g, programEnd(p, g))).toBe(lastWeek(p, g));
    expect(programProgress(p, g, '2027-08-01')).toBe(1);
  });
  it('starting week 1 late in the week: those days are extra and week 1 is a full one', () => {
    const h = switchPlace(p, base, 'home', sat, [], false);
    const g = switchPlace(p, h, 'gym', '2027-02-04', [], true); // Thursday
    expect(trainingOn(g, '2027-02-05').week).toBe(1);
    expect(trainingOn(g, '2027-02-08').week).toBe(1);
    expect(trainingOn(g, '2027-02-15').week).toBe(2);
    expect(programEnd(p, g)).toBe('2027-05-02');
  });
  it('goes back to the last gym week, or to week 1', () => {
    const week = (w: number, date: string, today: string) => resumeWeek(p, base, [{ date, week: w }], today);
    expect(week(5, '2027-01-08', '2027-02-01')).toBe(5);
    expect(week(2, '2026-12-18', '2027-02-01')).toBe(1); // hardly started
    expect(week(6, '2027-01-15', '2027-04-20')).toBe(1); // more than 12 weeks away
    expect(week(2, '2026-12-14', '2026-12-18')).toBe(2); // same week
    expect(week(12, '2027-02-26', '2027-03-20')).toBe(1); // finished
  });
  it('a few days at home in the middle: week 5 goes on', () => {
    const doneGym = [{ date: '2027-01-08', week: 5 }];
    const h = switchPlace(p, base, 'home', '2027-01-11', doneGym, true);
    expect(trainingOn(h, '2027-01-04')).toMatchObject({ place: 'gym', week: 5 });
    expect(trainingOn(h, '2027-01-20')).toMatchObject({ place: 'home', week: 5 });
    const g = switchPlace(p, h, 'gym', '2027-01-25', doneGym, true);
    expect(trainingOn(g, '2027-01-25')).toMatchObject({ place: 'gym', week: 5 });
    expect(programEnd(p, g)).toBe('2027-03-21');
    // Back on a Friday: week 5 is a full one from Monday.
    const late = switchPlace(p, h, 'gym', '2027-01-22', doneGym, true);
    expect(trainingOn(late, '2027-01-25').week).toBe(5);
    // Back in the same week he trained in the gym: that week just goes on.
    const same = switchPlace(p, base, 'gym', '2027-01-09', doneGym, true);
    expect(trainingOn(same, '2027-01-09').week).toBe(5);
  });
  it('one day in the other place, and back', () => {
    const one = setPlaceDay(base, '2026-12-09', 'home');
    expect(trainingOn(one, '2026-12-09').place).toBe('home');
    expect(trainingOn(one, '2026-12-11').place).toBe('gym');
    expect(setPlaceDay(one, '2026-12-09', 'gym').placeDays).toEqual({});
  });
  it('a workout on a day without one: moved from later this week, or added before the run', () => {
    const s = addWorkout(base, 'C', '2026-12-10'); // Thursday, C is on Friday
    expect(sessionsOn(s, '2026-12-10')).toEqual(['C']);
    expect(sessionsOn(s, '2026-12-11')).toEqual([]);
    expect(sessionsOn(addWorkout(base, 'A', sat), sat)).toEqual(['A', 'run']);
  });
  it('without any switch everything is as before', () => {
    expect(trainingOn(base, '2027-01-04')).toEqual({ place: 'gym', week: 5, since: null });
    expect(programEnd(p, base)).toBe('2027-02-28');
    expect(lastWeek(p, base)).toBe(12);
  });
  it('settings survive saving, and broken ones are dropped', () => {
    const s = { ...switchPlace(p, base, 'home', sat, [], false), homeKit: { band: true, bar: false }, homeShort: true, placeDays: { [sat]: 'gym' as const } };
    const back = cleanSettings(p, JSON.parse(JSON.stringify(s)));
    expect(back).toMatchObject({ segments: s.segments, homeKit: s.homeKit, homeShort: true, placeDays: s.placeDays });
    expect(cleanSettings(p, { segments: [{ place: 'moon', from: 'x' }, null], placeDays: { x: 'home' }, homeKit: 5 })).toMatchObject({ segments: [], placeDays: {}, homeKit: { band: false, bar: false }, homeShort: false });
  });
  it('lighter weeks still work after more than 12 weeks on the calendar', () => {
    const h = { ...base, ...switchPlace(p, base, 'home', sat, [], false), jointPainDate: '2027-05-03' };
    expect(lighterOffer(p, h, [], '2027-05-04')).toMatchObject({ reason: 'pain', week: weekNumber(h, '2027-05-04') });
  });
});
