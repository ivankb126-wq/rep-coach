// Written guides for the 19 plan exercises (spec 4), one JSON file each in data/guides.
import type { LoadKind } from './engine';
import type { Exercise } from './types';

export interface Swap {
  /** free-exercise-db id, for photos and the library page. */
  datasetId: string;
  name: string;
  /** How the weight is counted when doing the swap. */
  equipment: LoadKind;
  why: string;
}

export interface Guide {
  id: string;
  muscles: string[];
  equipment: string;
  tempo: string;
  stretchFocus: string;
  cue: string;
  steps: string[];
  mistakes: string[];
  /** YouTube link; a search link until Ivan picks a video. */
  video: string;
  swaps: Swap[];
}

const files = import.meta.glob<Guide>('../../data/guides/*.json', { eager: true, import: 'default' });

export const guides: Record<string, Guide> = Object.fromEntries(Object.values(files).map((g) => [g.id, g]));

export function guideFor(id: string): Guide | undefined {
  return guides[id];
}

/** Swaps that the gym can do (Smith machine swaps only when there is one). */
export function swapsFor(id: string, smithMachine: boolean): Swap[] {
  return (guides[id]?.swaps ?? []).filter((s) => s.equipment !== 'smith' || smithMachine);
}

export interface Shown {
  name: string;
  /** Dataset id for the photos. */
  datasetId: string;
  cue: string;
  swap?: Swap;
}

/** What the workout shows for a plan exercise: the swap if one is chosen for today, else the plan exercise. */
export function shownExercise(ex: Exercise, kind: LoadKind, swapId?: string): Shown {
  const guide = guides[ex.id];
  const swap = swapId ? guide?.swaps.find((s) => s.datasetId === swapId) : undefined;
  if (swap) return { name: swap.name, datasetId: swap.datasetId, cue: `${swap.why} Same sets and reps as ${ex.name.toLowerCase()}.`, swap };
  const datasetId = kind === 'smith' && ex.altDatasetIds?.[0] ? ex.altDatasetIds[0] : ex.datasetId;
  return { name: ex.name, datasetId, cue: guide?.cue ?? ex.note };
}

/** Plan exercise that uses this dataset exercise (as itself, its Smith version or a swap). */
export function planIdForDataset(exercises: Exercise[], datasetId: string): string | undefined {
  const direct = exercises.find((e) => e.datasetId === datasetId || e.altDatasetIds?.includes(datasetId));
  if (direct) return direct.id;
  return exercises.find((e) => guides[e.id]?.swaps.some((s) => s.datasetId === datasetId))?.id;
}
