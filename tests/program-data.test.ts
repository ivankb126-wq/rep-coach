import { readFileSync } from 'node:fs';
import { Ajv } from 'ajv';
import { describe, expect, it } from 'vitest';
import { allExercises, program } from '../src/lib/program';

const schema = JSON.parse(readFileSync(new URL('../data/program.schema.json', import.meta.url), 'utf8'));
const raw = JSON.parse(readFileSync(new URL('../data/program.json', import.meta.url), 'utf8'));

describe('data/program.json', () => {
  it('matches the schema', () => {
    const ajv = new Ajv({ allErrors: true });
    const validate = ajv.compile(schema);
    const ok = validate(raw);
    expect(validate.errors ?? []).toEqual([]);
    expect(ok).toBe(true);
  });

  it('has phases covering every week exactly once', () => {
    for (let w = 1; w <= program.weeks; w++) {
      expect(program.phases.filter((ph) => w >= ph.fromWeek && w <= ph.toWeek)).toHaveLength(1);
    }
  });

  it('has a run plan for every week exactly once', () => {
    for (let w = 1; w <= program.weeks; w++) {
      expect(program.runs.filter((r) => w >= r.fromWeek && w <= r.toWeek)).toHaveLength(1);
    }
  });

  it('has the 19 plan exercises with valid rep ranges, and none twice in one workout', () => {
    const ex = allExercises(program);
    expect(ex).toHaveLength(19);
    for (const w of Object.values(program.workouts)) expect(new Set(w.exercises.map((e) => e.id)).size).toBe(w.exercises.length);
    // Two exercises are in two workouts, written exactly the same, because they share one history.
    const all = (['A', 'B', 'C'] as const).flatMap((k) => program.workouts[k].exercises);
    const twice = all.filter((e, i) => all.findIndex((x) => x.id === e.id) !== i);
    expect(twice.map((e) => e.id)).toEqual(['dumbbell-lateral-raise', 'standing-calf-raise'].sort());
    for (const e of twice) expect(e).toEqual(all.find((x) => x.id === e.id));
    for (const e of ex) expect(e.reps.min).toBeLessThanOrEqual(e.reps.max);
  });

  it('only names real exercises for the extra right-arm set, and they are one-arm', () => {
    const byId = new Map(allExercises(program).map((e) => [e.id, e]));
    for (const id of program.extraRightArmSet.exerciseIds) {
      expect(byId.get(id)?.side).toBe('oneArm');
    }
  });

  it('matches the workout tables in the spec', () => {
    const plan = (k: 'A' | 'B' | 'C') => program.workouts[k].exercises.map((e) => `${e.sets}x${e.reps.min}-${e.reps.max}/${e.restSec}`);
    expect(plan('A')).toEqual(['3x6-10/120', '3x8-12/120', '3x8-12/120', '2x10-15/90', '2x12-20/90', '2x10-15/90', '2x10-15/90']);
    expect(plan('B')).toEqual(['3x6-10/120', '3x8-12/120', '3x8-12/120', '2x8-12/90', '2x12-20/90', '2x10-15/90', '2x10-15/90']);
    expect(plan('C')).toEqual(['3x8-12/120', '3x8-12/120', '3x6-10/120', '2x8-12/120', '2x10-15/90', '2x10-15/90', '2x10-15/90']);
    const noFailure = allExercises(program).filter((e) => e.noFailure).map((e) => e.id);
    expect(noFailure).toEqual(['back-squat', 'romanian-deadlift', 'leg-press']);
    const oneArm = allExercises(program).filter((e) => e.side === 'oneArm').map((e) => e.id);
    expect(oneArm).toEqual(['incline-dumbbell-curl', 'overhead-cable-triceps-extension', 'hammer-curl', 'single-arm-cable-triceps-pushdown']);
  });

  it('meal template adds up to about 2,800 kcal', () => {
    const kcal = program.nutrition.meals.reduce((s, m) => s + m.kcal, 0);
    expect(kcal).toBe(program.nutrition.kcal);
  });
});
