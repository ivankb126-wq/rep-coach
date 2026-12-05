import { useEffect, useState } from 'preact/hooks';
import { isValidISO, nextMonday, todayISO } from './dates';
import { kvGet, kvSet } from './db';
import { program } from './program';
import { defaultTemplate, normalizeStart, type PlanSettings } from './schedule';
import type { Program, SessionKey } from './types';

export interface AppSettings extends PlanSettings {
  /** Weeks 1-8 optional extra right-arm set (spec 3e), default on. */
  extraRightArmSet: boolean;
  /** Colour theme: Deep Sea (default, mint to blue) or Deep Sea Bloom (blue, purple, pink). */
  colorTheme: ColorTheme;
}

export type ColorTheme = 'deep' | 'bloom';

const KEY = 'settings';

export function defaultSettings(p: Program, today: string = todayISO()): AppSettings {
  return {
    startDate: nextMonday(today),
    weekTemplate: defaultTemplate(p),
    overrides: {},
    extraRightArmSet: true,
    colorTheme: 'deep',
  };
}

const SESSION_KEYS: readonly SessionKey[] = ['A', 'B', 'C', 'run'];

/** Accepts stored or imported settings, repairing anything missing or broken. */
export function cleanSettings(p: Program, raw: unknown): AppSettings {
  const base = defaultSettings(p);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<AppSettings>;
  const isSessions = (v: unknown): v is SessionKey[] => Array.isArray(v) && v.every((x) => SESSION_KEYS.includes(x as SessionKey));
  const weekTemplate =
    Array.isArray(r.weekTemplate) && r.weekTemplate.length === 7 && r.weekTemplate.every(isSessions) ? r.weekTemplate : base.weekTemplate;
  const overrides: Record<string, SessionKey[]> = {};
  if (r.overrides && typeof r.overrides === 'object') {
    for (const [d, v] of Object.entries(r.overrides)) if (isValidISO(d) && isSessions(v)) overrides[d] = v;
  }
  return {
    startDate: typeof r.startDate === 'string' && isValidISO(r.startDate) ? normalizeStart(r.startDate) : base.startDate,
    weekTemplate,
    overrides,
    extraRightArmSet: typeof r.extraRightArmSet === 'boolean' ? r.extraRightArmSet : true,
    // The old "theme" field was always "bloom" and never a choice, so it is ignored.
    colorTheme: r.colorTheme === 'bloom' ? 'bloom' : 'deep',
  };
}

// One shared copy so every screen sees changes at once.
let current: AppSettings | null = null;
const listeners = new Set<(s: AppSettings) => void>();

export async function loadSettings(): Promise<AppSettings> {
  let stored: unknown;
  try {
    stored = await kvGet(KEY);
  } catch {
    stored = undefined; // Private mode or storage blocked: run with defaults.
  }
  current = cleanSettings(program, stored);
  if (stored === undefined) void saveQuietly(current);
  return current;
}

async function saveQuietly(s: AppSettings) {
  try {
    await kvSet(KEY, s);
  } catch {
    // Storage unavailable; changes last until the app is closed.
  }
}

export function updateSettings(change: (s: AppSettings) => AppSettings) {
  if (!current) return;
  current = change(current);
  for (const l of listeners) l(current);
  void saveQuietly(current);
}

export function useSettings(): AppSettings | null {
  const [s, setS] = useState<AppSettings | null>(current);
  useEffect(() => {
    listeners.add(setS);
    if (!current) void loadSettings().then(setS);
    return () => {
      listeners.delete(setS);
    };
  }, []);
  return s;
}
