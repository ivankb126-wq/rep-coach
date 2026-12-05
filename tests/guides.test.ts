import { readdirSync, readFileSync } from 'node:fs';
import { Ajv } from 'ajv';
import { describe, expect, it } from 'vitest';
import { guideFor, guides, planIdForDataset, shownExercise, swapsFor } from '../src/lib/guides';
import { allExercises, program as p } from '../src/lib/program';
import { exerciseById } from '../src/lib/workout';

const dir = new URL('../data/guides/', import.meta.url);
const schema = JSON.parse(readFileSync(new URL('../data/guide.schema.json', import.meta.url), 'utf8'));
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));

describe('data/guides', () => {
  it('every file matches the schema and is named after its id', () => {
    const validate = new Ajv({ allErrors: true }).compile(schema);
    for (const f of files) {
      const raw = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
      const ok = validate(raw);
      expect([f, validate.errors ?? []]).toEqual([f, []]);
      expect(ok).toBe(true);
      expect(`${raw.id}.json`).toBe(f);
    }
  });

  it('has exactly one guide per plan exercise', () => {
    const ids = allExercises(p).map((e) => e.id).sort();
    expect(Object.keys(guides).sort()).toEqual(ids);
    expect(files).toHaveLength(ids.length);
  });

  it('uses no long dashes (house style)', () => {
    for (const f of files) expect(readFileSync(new URL(f, dir), 'utf8')).not.toMatch(/[–—]/);
  });

  it('swaps are real alternatives, not the exercise itself', () => {
    for (const ex of allExercises(p)) {
      const own = [ex.datasetId, ...(ex.altDatasetIds ?? [])];
      const swaps = guideFor(ex.id)?.swaps ?? [];
      expect(new Set(swaps.map((s) => s.datasetId)).size).toBe(swaps.length);
      for (const s of swaps) expect(own).not.toContain(s.datasetId);
    }
  });

  it('one-arm guides say right arm first', () => {
    for (const ex of allExercises(p).filter((e) => e.side === 'oneArm')) {
      expect(guideFor(ex.id)?.cue).toMatch(/right arm first/i);
    }
  });
});

describe('what the workout shows', () => {
  const squat = exerciseById(p, 'back-squat');

  it('uses the Smith photos for Smith squats and the guide cue', () => {
    expect(shownExercise(squat, 'smith')).toMatchObject({ name: 'Back squat', datasetId: 'Smith_Machine_Squat', cue: guideFor('back-squat')?.cue });
    expect(shownExercise(squat, 'barbell').datasetId).toBe('Barbell_Squat');
  });

  it('shows a swap with its own name and photos', () => {
    const s = shownExercise(squat, 'machine', 'Leg_Press');
    expect(s.name).toBe('Leg press');
    expect(s.datasetId).toBe('Leg_Press');
    expect(s.swap?.equipment).toBe('machine');
  });

  it('ignores an unknown swap id', () => {
    expect(shownExercise(squat, 'smith', 'Nope').name).toBe('Back squat');
  });

  it('hides Smith machine swaps when the gym has none', () => {
    expect(swapsFor('leg-press', true).map((s) => s.equipment)).toContain('smith');
    expect(swapsFor('leg-press', false).map((s) => s.equipment)).not.toContain('smith');
  });

  it('finds the plan exercise for a dataset id', () => {
    const all = allExercises(p);
    expect(planIdForDataset(all, 'Barbell_Squat')).toBe('back-squat');
    expect(planIdForDataset(all, 'Smith_Machine_Squat')).toBe('back-squat');
    expect(planIdForDataset(all, 'V-Bar_Pulldown')).toBe('assisted-pull-up');
    expect(planIdForDataset(all, 'Something_Else')).toBeUndefined();
  });
});

describe('tempo box', () => {
  it('shows the slow part of every tempo', async () => {
    const { slowPart } = await import('../src/components/GuideView');
    expect(slowPart('Curl in 1 s, 2-3 s down')).toBe('2-3 s down');
    expect(slowPart('Up in 1 s, pause 1-2 s at the bottom, 2 s down')).toBe('pause 1-2 s at the bottom');
    expect(slowPart('2 s down, press up')).toBe('2 s down');
    for (const g of Object.values(guides)) expect(slowPart(g.tempo).length).toBeLessThan(30);
  });
});
