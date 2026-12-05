// The open free-exercise-db dataset (spec 4). Fetched from GitHub when needed, never copied into the repo.
const BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main';
export const DATASET_URL = `${BASE}/dist/exercises.json`;
export const IMAGE_BASE = `${BASE}/exercises`;
export const DATASET_PAGE = 'https://github.com/yuhonas/free-exercise-db/tree/main/exercises';

export interface DatasetExercise {
  id: string;
  name: string;
  force: string | null;
  level: string;
  mechanic: string | null;
  equipment: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  category: string;
  images: string[];
}

export function imageUrl(datasetId: string, i: number): string {
  return `${IMAGE_BASE}/${datasetId}/${i}.jpg`;
}

let loading: Promise<DatasetExercise[]> | null = null;

/** Loads the whole list once per app start (about 1 MB, smaller over the wire). */
export function loadDataset(): Promise<DatasetExercise[]> {
  if (!loading) {
    loading = fetch(DATASET_URL)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<DatasetExercise[]>;
      })
      .catch((err: unknown) => {
        loading = null;
        throw new Error('Could not load the exercise library. Check your internet connection and try again.', { cause: err });
      });
  }
  return loading;
}

export const MUSCLE_GROUPS = {
  Chest: ['chest'],
  Back: ['lats', 'middle back', 'lower back', 'traps'],
  Shoulders: ['shoulders'],
  Arms: ['biceps', 'triceps', 'forearms'],
  Legs: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors'],
  Core: ['abdominals'],
} as const;
export type MuscleGroup = keyof typeof MUSCLE_GROUPS;

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[_\-()/,.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Display name: the dataset's names are fine, just tidy the odd spacing. */
export function displayName(e: DatasetExercise): string {
  return e.name.replace(/\s+/g, ' ').trim();
}

const CATEGORY_RANK: Record<string, number> = { strength: 0, powerlifting: 1, 'olympic weightlifting': 2, strongman: 3, plyometrics: 4, cardio: 5, stretching: 6 };

/**
 * Every word typed must start a word in the name, a main muscle or the equipment ("row" finds rows, not "narrow").
 * Weight-training exercises come first, then names starting with the search, then A to Z.
 */
export function searchDataset(list: DatasetExercise[], query: string, group: MuscleGroup | null, limit = 40): DatasetExercise[] {
  const q = norm(query);
  const words = q ? q.split(' ') : [];
  const muscles: readonly string[] | null = group ? MUSCLE_GROUPS[group] : null;
  if (words.length === 0 && !muscles) return [];
  const hits = list.filter((e) => {
    if (muscles && !e.primaryMuscles.some((m) => muscles.includes(m))) return false;
    const hay = norm(`${e.name} ${e.primaryMuscles.join(' ')} ${e.equipment ?? ''}`).split(' ');
    return words.every((w) => hay.some((h) => h.startsWith(w)));
  });
  const score = (e: DatasetExercise) => {
    const n = norm(e.name);
    const start = q && n.startsWith(q) ? 0 : q && n.includes(q) ? 1 : 2;
    return (CATEGORY_RANK[e.category] ?? 7) * 10 + start;
  };
  return hits.sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name)).slice(0, limit);
}

export function equipmentLabel(e: DatasetExercise): string {
  if (!e.equipment) return 'No equipment';
  if (e.equipment === 'body only') return 'Body weight';
  if (e.equipment === 'e-z curl bar') return 'EZ bar';
  return e.equipment.charAt(0).toUpperCase() + e.equipment.slice(1);
}

export function muscleLabel(m: string): string {
  if (m === 'quadriceps') return 'Quads';
  if (m === 'abdominals') return 'Abs';
  return m.charAt(0).toUpperCase() + m.slice(1);
}
