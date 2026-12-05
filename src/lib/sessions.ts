import { useEffect, useState } from 'preact/hooks';
import { getAll, put, remove, SESSIONS } from './db';
import type { WorkoutSession } from './workout';

// All workouts in memory (a 12-week block is a few dozen records), saved to IndexedDB on change.
let list: WorkoutSession[] | null = null;
const listeners = new Set<(l: WorkoutSession[]) => void>();

function emit() {
  for (const l of listeners) l(list ?? []);
}

export async function loadSessions(): Promise<WorkoutSession[]> {
  try {
    list = (await getAll<WorkoutSession>(SESSIONS)).sort((a, b) => a.startedAt - b.startedAt);
  } catch {
    list = [];
  }
  emit();
  return list;
}

export function getSessions(): WorkoutSession[] {
  return list ?? [];
}

export function activeSession(all: WorkoutSession[] = getSessions()): WorkoutSession | null {
  const open = all.filter((s) => s.finishedAt === undefined);
  return open.length ? (open[open.length - 1] as WorkoutSession) : null;
}

/** Save a changed session (immutable update: pass a new object). */
export function saveSession(s: WorkoutSession) {
  const cur = list ?? [];
  const i = cur.findIndex((x) => x.id === s.id);
  list = i >= 0 ? cur.map((x) => (x.id === s.id ? s : x)) : [...cur, s];
  emit();
  void put(SESSIONS, s).catch(() => {
    // Storage unavailable: the workout still works until the app is closed.
  });
}

export function deleteSession(id: string) {
  list = (list ?? []).filter((x) => x.id !== id);
  emit();
  void remove(SESSIONS, id).catch(() => {});
}

export function useSessions(): WorkoutSession[] | null {
  const [l, setL] = useState<WorkoutSession[] | null>(list);
  useEffect(() => {
    listeners.add(setL);
    if (!list) void loadSessions();
    return () => {
      listeners.delete(setL);
    };
  }, []);
  return l;
}

export function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `s-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
