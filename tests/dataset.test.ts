import { describe, expect, it } from 'vitest';
import { equipmentLabel, muscleLabel, searchDataset, type DatasetExercise } from '../src/lib/dataset';

const ex = (id: string, name: string, muscle: string, equipment: string | null, category = 'strength'): DatasetExercise => ({
  id,
  name,
  force: null,
  level: 'beginner',
  mechanic: null,
  equipment,
  primaryMuscles: [muscle],
  secondaryMuscles: [],
  instructions: [],
  category,
  images: [`${id}/0.jpg`, `${id}/1.jpg`],
});

const list = [
  ex('Barbell_Squat', 'Barbell Squat', 'quadriceps', 'barbell'),
  ex('Goblet_Squat', 'Goblet Squat', 'quadriceps', 'kettlebells'),
  ex('Quad_Stretch', 'Squat Stretch', 'quadriceps', null, 'stretching'),
  ex('Squat_Jumps', 'Squat Jumps', 'quadriceps', 'body only', 'plyometrics'),
  ex('Dumbbell_Bench_Press', 'Dumbbell Bench Press', 'chest', 'dumbbell'),
  ex('Hammer_Curls', 'Hammer Curls', 'biceps', 'dumbbell'),
];

describe('library search', () => {
  it('needs every word, in the name, muscle or equipment', () => {
    expect(searchDataset(list, 'squat barbell', null).map((e) => e.id)).toEqual(['Barbell_Squat']);
    expect(searchDataset(list, 'dumbbell', null).map((e) => e.id).sort()).toEqual(['Dumbbell_Bench_Press', 'Hammer_Curls']);
    expect(searchDataset(list, 'chest', null).map((e) => e.id)).toEqual(['Dumbbell_Bench_Press']);
  });

  it('puts weight training first, then names starting with the search, stretches last', () => {
    expect(searchDataset(list, 'squat', null).map((e) => e.id)).toEqual(['Barbell_Squat', 'Goblet_Squat', 'Squat_Jumps', 'Quad_Stretch']);
    expect(searchDataset([...list, ex('Rows', 'Seated Cable Rows', 'lats', 'cable'), ex('Narrow', 'Narrow Stance Squats', 'quadriceps', 'barbell')], 'row', null).map((e) => e.id)).toEqual(['Rows']);
  });

  it('ignores case and underscores, filters by muscle group', () => {
    expect(searchDataset(list, 'HAMMER_curls', null)).toHaveLength(1);
    expect(searchDataset(list, '', 'Arms').map((e) => e.id)).toEqual(['Hammer_Curls']);
    expect(searchDataset(list, 'squat', 'Chest')).toEqual([]);
    expect(searchDataset(list, '   ', null)).toEqual([]);
  });

  it('labels equipment and muscles in plain words', () => {
    expect(equipmentLabel(list[3] as DatasetExercise)).toBe('Body weight');
    expect(equipmentLabel(list[2] as DatasetExercise)).toBe('No equipment');
    expect(muscleLabel('quadriceps')).toBe('Quads');
    expect(muscleLabel('middle back')).toBe('Middle back');
  });
});
