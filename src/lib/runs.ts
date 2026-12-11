import { useEffect, useState } from 'preact/hooks';
import { kvGet, kvSet } from './db';
import type { ISODate } from './dates';
import type { RunSession } from './run';

// All runs in memory (three a week at most), saved as one list under the "runs" key.
export const RUNS_KEY = 'runs';

let list: RunSession[] | null = null;
const listeners = new Set<(l: RunSession[]) => void>();

function emit() {
  for (const l of listeners) l(list ?? []);
}

export function looksLikeRun(r: unknown): r is RunSession {
  if (!r || typeof r !== 'object') return false;
  const x = r as Partial<RunSession>;
  return (
    typeof x.id === 'string' &&
    typeof x.date === 'string' &&
    typeof x.week === 'number' &&
    typeof x.startedAt === 'number' &&
    typeof x.pausedMs === 'number' &&
    Array.isArray(x.steps) &&
    x.steps.every((s) => s && typeof s.sec === 'number' && typeof s.kind === 'string')
  );
}

export async function loadRuns(): Promise<RunSession[]> {
  try {
    const raw = await kvGet<unknown>(RUNS_KEY);
    list = (Array.isArray(raw) ? raw.filter(looksLikeRun) : []).sort((a, b) => a.startedAt - b.startedAt);
  } catch {
    list = [];
  }
  emit();
  return list;
}

export function getRuns(): RunSession[] {
  return list ?? [];
}

function persist() {
  void kvSet(RUNS_KEY, list ?? []).catch(() => {
    // Storage unavailable: the run still works until the app is closed.
  });
}

/** Save a changed run (pass a new object). */
export function saveRun(r: RunSession) {
  const cur = list ?? [];
  list = cur.some((x) => x.id === r.id) ? cur.map((x) => (x.id === r.id ? r : x)) : [...cur, r];
  emit();
  persist();
}

export function deleteRun(id: string) {
  list = (list ?? []).filter((x) => x.id !== id);
  emit();
  persist();
}

export function activeRun(all: RunSession[] = getRuns()): RunSession | null {
  const open = all.filter((r) => r.finishedAt === undefined);
  return open.length ? (open[open.length - 1] as RunSession) : null;
}

export function finishedRunsOn(all: RunSession[], date: ISODate): RunSession[] {
  return all.filter((r) => r.finishedAt !== undefined && r.date === date);
}

export function useRuns(): RunSession[] | null {
  const [l, setL] = useState<RunSession[] | null>(list);
  useEffect(() => {
    listeners.add(setL);
    if (!list) void loadRuns();
    return () => {
      listeners.delete(setL);
    };
  }, []);
  return l;
}
