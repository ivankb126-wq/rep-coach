import { useEffect, useState } from 'preact/hooks';
import { isValidISO, nextMonday, todayISO } from './dates';
import { kvGet, kvSet } from './db';
import { DEFAULT_GYM, type GymSettings } from './engine';
import { program } from './program';
import type { HomeKit } from './home';
import { defaultTemplate, MAX_WEEKS, normalizeStart, type Place, type PlanSettings, type Segment } from './schedule';
import type { Program, SessionKey } from './types';

export type ColorTheme = 'deep' | 'bloom';

export interface AppSettings extends PlanSettings {
  /** Weeks 1-8 optional extra right-arm set (spec 3e), default on. */
  extraRightArmSet: boolean;
  /** Colour theme: Deep Sea (default, mint to blue) or Deep Sea Bloom (blue, purple, pink). */
  colorTheme: ColorTheme;
  /** Ivan's gym: dumbbells, plates, Smith machine. */
  gym: GymSettings;
  /** Rest overrides in seconds; null uses the program (120 s big lifts, 90 s small ones). */
  restCompoundSec: number | null;
  restIsolationSec: number | null;
  /** Program weeks done as a lighter week (half the sets). */
  lighterWeeks: number[];
  /** Weeks where the lighter-week offer was turned down. */
  lighterDeclinedWeeks: number[];
  /** Last time joint pain was marked after a workout. */
  jointPainDate: string | null;
  /** Last backup export (ms), for the weekly reminder. */
  lastBackupAt: number | null;
  /** YouTube videos Ivan picked, by plan exercise id (spec 4: replaces the search link). */
  videoLinks: Record<string, string>;
  /** Day the sweat check was last turned down (it then waits a week). */
  sweatSkippedOn: string | null;
  /** Calories added (or taken away) by the 2-week body weight checks. */
  kcalExtra: number;
  /** Weeks whose 2-week check Ivan has answered. */
  kcalChecks: number[];
  /** Calorie target last copied for Pantry Planner; null = never. */
  pantryKcalSent: number | null;
  /** Ivan's own notes (seat height, machine, grip), by exercise history key, so a swap has its own. */
  exerciseNotes: Record<string, string>;
  /** Missed workouts he chose to leave out, as "date:workout". */
  missedSkipped: string[];
  /** The weekly recovery questions: which ones were true, by the week they are about. */
  weekChecks: { week: number; yes: RecoverySign[] }[];
  /** Day the practice set was last turned down (it then waits a week). */
  practiceSkippedOn: string | null;
  /** What he has at home besides a backpack and bottles. */
  homeKit: HomeKit;
  /** Last choice at home: the short workout. */
  homeShort: boolean;
}

/** Signs that he is not recovering. Two or more in one week: offer a lighter week. */
export const RECOVERY_SIGNS = ['motivation', 'sleep', 'strength', 'stress', 'aches'] as const;
export type RecoverySign = (typeof RECOVERY_SIGNS)[number];

export const NOTE_MAX = 200;

export const SETTINGS_KEY = 'settings';

export function defaultSettings(p: Program, today: string = todayISO()): AppSettings {
  return {
    startDate: nextMonday(today),
    weekTemplate: defaultTemplate(p),
    overrides: {},
    extraRightArmSet: true,
    colorTheme: 'deep',
    gym: { ...DEFAULT_GYM, dumbbellsKg: [...DEFAULT_GYM.dumbbellsKg], platesKg: [...DEFAULT_GYM.platesKg] },
    restCompoundSec: null,
    restIsolationSec: null,
    lighterWeeks: [],
    lighterDeclinedWeeks: [],
    jointPainDate: null,
    lastBackupAt: null,
    videoLinks: {},
    sweatSkippedOn: null,
    kcalExtra: 0,
    kcalChecks: [],
    pantryKcalSent: null,
    pastTemplates: [],
    exerciseNotes: {},
    missedSkipped: [],
    weekChecks: [],
    practiceSkippedOn: null,
    segments: [],
    placeDays: {},
    homeKit: { band: false, bar: false },
    homeShort: false,
  };
}

const isPlace = (v: unknown): v is Place => v === 'gym' || v === 'home';

/** Changes between gym and home, oldest first, each from a Monday. */
function cleanSegments(raw: unknown): Segment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x) => x && isPlace(x.place) && typeof x.from === 'string' && isValidISO(x.from) && typeof x.since === 'string' && isValidISO(x.since) && Number.isInteger(x.week) && x.week >= 0 && x.week <= 12)
    .map((x): Segment => ({ from: normalizeStart(x.from), since: x.since, place: x.place, week: x.week }))
    .sort((a, b) => (a.from < b.from ? -1 : 1));
}

const SESSION_KEYS: readonly SessionKey[] = ['A', 'B', 'C', 'run'];

const isNumList = (v: unknown): v is number[] => Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0);
const restOrNull = (v: unknown): number | null => (typeof v === 'number' && v >= 30 && v <= 600 ? v : null);

function cleanGym(raw: unknown): GymSettings {
  const g = (raw && typeof raw === 'object' ? raw : {}) as Partial<GymSettings>;
  return {
    dumbbellsKg: isNumList(g.dumbbellsKg) && g.dumbbellsKg.length > 0 ? [...g.dumbbellsKg].sort((a, b) => a - b) : [...DEFAULT_GYM.dumbbellsKg],
    platesKg: isNumList(g.platesKg) && g.platesKg.some((x) => x > 0) ? [...g.platesKg].sort((a, b) => a - b) : [...DEFAULT_GYM.platesKg],
    barbellKg: typeof g.barbellKg === 'number' && g.barbellKg >= 0 && g.barbellKg <= 40 ? g.barbellKg : DEFAULT_GYM.barbellKg,
    smithMachine: typeof g.smithMachine === 'boolean' ? g.smithMachine : DEFAULT_GYM.smithMachine,
    squatOnSmith: typeof g.squatOnSmith === 'boolean' ? g.squatOnSmith : DEFAULT_GYM.squatOnSmith,
  };
}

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
  const weeks = (v: unknown) => (isNumList(v) ? v.filter((w) => Number.isInteger(w) && w >= 1 && w <= MAX_WEEKS) : []);
  return {
    startDate: typeof r.startDate === 'string' && isValidISO(r.startDate) ? normalizeStart(r.startDate) : base.startDate,
    weekTemplate,
    overrides,
    extraRightArmSet: typeof r.extraRightArmSet === 'boolean' ? r.extraRightArmSet : true,
    // The old "theme" field was always "bloom" and never a choice, so it is ignored.
    colorTheme: r.colorTheme === 'bloom' ? 'bloom' : 'deep',
    gym: cleanGym(r.gym),
    restCompoundSec: restOrNull(r.restCompoundSec),
    restIsolationSec: restOrNull(r.restIsolationSec),
    lighterWeeks: weeks(r.lighterWeeks),
    lighterDeclinedWeeks: weeks(r.lighterDeclinedWeeks),
    jointPainDate: typeof r.jointPainDate === 'string' && isValidISO(r.jointPainDate) ? r.jointPainDate : null,
    lastBackupAt: typeof r.lastBackupAt === 'number' ? r.lastBackupAt : null,
    videoLinks: cleanVideoLinks(r.videoLinks),
    sweatSkippedOn: typeof r.sweatSkippedOn === 'string' && isValidISO(r.sweatSkippedOn) ? r.sweatSkippedOn : null,
    kcalExtra: typeof r.kcalExtra === 'number' && Number.isFinite(r.kcalExtra) && r.kcalExtra >= -1000 && r.kcalExtra <= 2000 ? r.kcalExtra : 0,
    kcalChecks: weeks(r.kcalChecks),
    pantryKcalSent: typeof r.pantryKcalSent === 'number' && Number.isFinite(r.pantryKcalSent) ? r.pantryKcalSent : null,
    pastTemplates: Array.isArray(r.pastTemplates)
      ? r.pastTemplates
          .filter((t) => t && typeof t.before === 'string' && isValidISO(t.before) && Array.isArray(t.template) && t.template.length === 7 && t.template.every(isSessions))
          .sort((a, b) => (a.before < b.before ? -1 : 1))
      : [],
    exerciseNotes: cleanNotes(r.exerciseNotes),
    missedSkipped: Array.isArray(r.missedSkipped) ? r.missedSkipped.filter((x): x is string => typeof x === 'string').slice(-60) : [],
    weekChecks: Array.isArray(r.weekChecks)
      ? r.weekChecks
          .filter((c) => c && Number.isInteger(c.week) && c.week >= 1 && c.week <= MAX_WEEKS && Array.isArray(c.yes))
          .map((c) => ({ week: c.week, yes: RECOVERY_SIGNS.filter((x) => c.yes.includes(x)) }))
      : [],
    practiceSkippedOn: typeof r.practiceSkippedOn === 'string' && isValidISO(r.practiceSkippedOn) ? r.practiceSkippedOn : null,
    segments: cleanSegments(r.segments),
    placeDays: r.placeDays && typeof r.placeDays === 'object' ? Object.fromEntries(Object.entries(r.placeDays).filter(([d, v]) => isValidISO(d) && isPlace(v))) : {},
    homeKit: { band: r.homeKit?.band === true, bar: r.homeKit?.bar === true },
    homeShort: r.homeShort === true,
  };
}

function cleanNotes(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (raw && typeof raw === 'object') {
    for (const [key, text] of Object.entries(raw)) if (typeof text === 'string' && text.trim()) out[key] = text.trim().slice(0, NOTE_MAX);
  }
  return out;
}

/** Save a note, or remove it when the text is empty. */
export function setExerciseNote(key: string, text: string) {
  updateSettings((s) => {
    const exerciseNotes = { ...s.exerciseNotes };
    const t = text.trim().slice(0, NOTE_MAX);
    if (t) exerciseNotes[key] = t;
    else delete exerciseNotes[key];
    return { ...s, exerciseNotes };
  });
}

/** Only YouTube links are kept (the guide opens them in a new tab). */
export function isYouTubeLink(url: string): boolean {
  return /^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\/\S+$/.test(url.trim());
}

function cleanVideoLinks(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (raw && typeof raw === 'object') {
    for (const [id, url] of Object.entries(raw)) if (typeof url === 'string' && isYouTubeLink(url)) out[id] = url.trim();
  }
  return out;
}

/** "2, 4, 6, 12.5" or "2 4 6" to a sorted list of weights. Commas and spaces separate; a dot marks halves. */
export function parseKgList(text: string): number[] {
  const nums = text
    .split(/[\s,;]+/)
    .map((t) => Number.parseFloat(t))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 500)
    .map((n) => Math.round(n * 100) / 100);
  return [...new Set(nums)].sort((a, b) => a - b);
}

// One shared copy so every screen sees changes at once.
let current: AppSettings | null = null;
const listeners = new Set<(s: AppSettings) => void>();

export async function loadSettings(): Promise<AppSettings> {
  let stored: unknown;
  try {
    stored = await kvGet(SETTINGS_KEY);
  } catch {
    stored = undefined; // Private mode or storage blocked: run with defaults.
  }
  current = cleanSettings(program, stored);
  if (stored === undefined) void saveQuietly(current);
  for (const l of listeners) l(current);
  return current;
}

async function saveQuietly(s: AppSettings) {
  try {
    await kvSet(SETTINGS_KEY, s);
  } catch {
    // Storage unavailable; changes last until the app is closed.
  }
}

export function getSettings(): AppSettings | null {
  return current;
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
