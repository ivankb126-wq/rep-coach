import { useEffect, useState } from 'preact/hooks';
import { cleanDays, cleanMeasurements, type DayLog, type DayLogs, type Measurement } from './body';
import type { ISODate } from './dates';
import { kvGet, kvSet } from './db';

// Daily log (weigh-in, food, creatine, sleep) and measurements with photos. Each is one value in the
// kv store, kept in memory and saved on change, like settings.
export const DAYS_KEY = 'days';
export const MEASUREMENTS_KEY = 'measurements';

/** One value in the kv store, kept in memory, with a hook that follows it. */
export function store<T>(key: string, clean: (raw: unknown) => T) {
  let value: T | null = null;
  const listeners = new Set<(v: T) => void>();
  const emit = () => {
    for (const l of listeners) l(value as T);
  };
  async function load(): Promise<T> {
    let raw: unknown;
    try {
      raw = await kvGet(key);
    } catch {
      raw = undefined;
    }
    value = clean(raw);
    emit();
    return value;
  }
  function set(v: T) {
    value = v;
    emit();
    void kvSet(key, v).catch(() => {
      // Storage unavailable: changes last until the app is closed.
    });
  }
  function use(): T | null {
    const [v, setV] = useState<T | null>(value);
    useEffect(() => {
      listeners.add(setV);
      if (value === null) void load();
      return () => {
        listeners.delete(setV);
      };
    }, []);
    return v;
  }
  return { load, get: () => value, set, use };
}

const days = store<DayLogs>(DAYS_KEY, cleanDays);
const measurements = store<Measurement[]>(MEASUREMENTS_KEY, cleanMeasurements);

export const loadDays = days.load;
export const useDays = days.use;
export const getDays = (): DayLogs => days.get() ?? {};

/** Change one day's log (pass a function that returns the new log). Empty logs are removed. */
export function updateDay(date: ISODate, change: (d: DayLog) => DayLog) {
  const all = { ...(days.get() ?? {}) };
  const next = change({ ...(all[date] ?? {}) });
  if (Object.keys(next).length === 0) delete all[date];
  else all[date] = next;
  days.set(all);
}

export const loadMeasurements = measurements.load;
export const useMeasurements = measurements.use;
export const getMeasurements = (): Measurement[] => measurements.get() ?? [];

export function saveMeasurement(m: Measurement) {
  const cur = getMeasurements();
  const list = cur.some((x) => x.id === m.id) ? cur.map((x) => (x.id === m.id ? m : x)) : [...cur, m];
  measurements.set(list.sort((a, b) => a.date.localeCompare(b.date)));
}

export function deleteMeasurement(id: string) {
  measurements.set(getMeasurements().filter((x) => x.id !== id));
}

/** Shrinks a photo to at most 900 px on the long side as a JPEG, so a backup stays a sensible size. */
export async function photoToDataUrl(file: File, maxSide = 900): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.72);
  } finally {
    URL.revokeObjectURL(url);
  }
}
