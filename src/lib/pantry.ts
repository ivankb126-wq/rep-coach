import { useEffect, useState } from 'preact/hooks';
import type { DayLog, FoodEntry } from './body';
import { isValidISO, type ISODate } from './dates';
import { store } from './log';

// The link with Pantry Planner, Ivan's meal planning app (spec 9). Each Home Screen app on the iPhone has
// its own storage, so the apps swap short texts by copy and paste: targets go there, the week's meals come
// back. The recipe list needs no pasting: Pantry Planner publishes it on the same address.
export const PANTRY_KEY = 'pantryWeek';
export const PANTRY_APP_URL = 'https://ivankb126-wq.github.io/pantry-planner/';
/** Next to this app on the same address (the service worker saves it for offline use). */
export const PANTRY_MEALS_URL = import.meta.env.PROD ? new URL('../pantry-planner/meals.json', document.baseURI).href : `${PANTRY_APP_URL}meals.json`;

export type MealSlot = 'breakfast' | 'lunch' | 'snack' | 'dinner' | 'dessert';
export const MEAL_SLOTS: readonly MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner', 'dessert'];

export interface PlannedMeal {
  date: ISODate;
  slot: MealSlot;
  /** Pantry Planner recipe id. */
  id: string;
  title: string;
  kcal: number;
  proteinG: number;
}

const num = (v: unknown, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= hi ? Math.round(v) : null);

/** Accepts stored, imported or pasted meals, dropping anything broken. */
export function cleanPlanned(raw: unknown): PlannedMeal[] {
  if (!Array.isArray(raw)) return [];
  const out: PlannedMeal[] = [];
  for (const m of raw as (Partial<PlannedMeal> & { protein?: unknown })[]) {
    if (!m || typeof m.date !== 'string' || !isValidISO(m.date) || !MEAL_SLOTS.includes(m.slot as MealSlot)) continue;
    const kcal = num(m.kcal, 5000);
    const proteinG = num(m.proteinG ?? m.protein, 500);
    if (typeof m.id !== 'string' || typeof m.title !== 'string' || !m.title || kcal === null || proteinG === null) continue;
    out.push({ date: m.date, slot: m.slot as MealSlot, id: m.id, title: m.title.slice(0, 160), kcal, proteinG });
  }
  return out;
}

export interface PastedWeek {
  start: ISODate;
  meals: PlannedMeal[];
}

/** Reads the text copied in Pantry Planner; null when it is something else. */
export function parseWeek(text: string): PastedWeek | null {
  const from = text.indexOf('{');
  const to = text.lastIndexOf('}');
  if (from < 0 || to < from) return null;
  let d: { app?: unknown; kind?: unknown; start?: unknown; meals?: unknown };
  try {
    d = JSON.parse(text.slice(from, to + 1)) as typeof d;
  } catch {
    return null;
  }
  if (!d || d.app !== 'pantry-planner' || d.kind !== 'week' || typeof d.start !== 'string' || !isValidISO(d.start)) return null;
  const meals = cleanPlanned(d.meals);
  return meals.length ? { start: d.start, meals } : null;
}

/** A new week replaces everything from its first day on. Earlier days stay as they were. */
export function mergeWeek(old: PlannedMeal[], week: PastedWeek): PlannedMeal[] {
  return [...old.filter((m) => m.date < week.start), ...week.meals.filter((m) => m.date >= week.start)].slice(-400);
}

/** `own`: kcal of the program's own meals, for the ones Pantry Planner does not plan (the breakfast shake). */
export function targetsText(kcal: number, proteinG: number, own: Partial<Record<string, number>> = {}): string {
  return `My Rep Coach targets. Open Pantry Planner, go to Settings, Training, and tap Paste targets from Rep Coach.\n${JSON.stringify({ app: 'rep-coach', kind: 'targets', v: 1, kcal, protein: proteinG, own })}`;
}

// ---------- Ticking planned meals ----------

/** A ticked Pantry meal is a food entry with this id, so the day keeps its numbers even if the plan changes. */
export function plannedEntryId(m: PlannedMeal): string {
  return `pp:${m.slot}:${m.id}`;
}

export function isEaten(log: DayLog, m: PlannedMeal): boolean {
  return log.extras?.some((e) => e.id === plannedEntryId(m)) ?? false;
}

export function togglePlanned(log: DayLog, m: PlannedMeal): DayLog {
  const id = plannedEntryId(m);
  const rest = (log.extras ?? []).filter((e) => e.id !== id);
  const extras: FoodEntry[] = isEaten(log, m) ? rest : [...rest, { id, name: m.title, kcal: m.kcal, proteinG: m.proteinG }];
  const next: DayLog = { ...log, extras };
  if (extras.length === 0) delete next.extras;
  return next;
}

/** The ticked Pantry meals of a day, read back from the log (the plan may have changed since). */
function eatenFrom(log: DayLog, date: ISODate): PlannedMeal[] {
  return (log.extras ?? []).flatMap((e) => {
    const [tag, slot, ...id] = e.id.split(':');
    if (tag !== 'pp' || !MEAL_SLOTS.includes(slot as MealSlot)) return [];
    return [{ date, slot: slot as MealSlot, id: id.join(':'), title: e.name, kcal: e.kcal, proteinG: e.proteinG }];
  });
}

/**
 * The day's planned meals in eating order. A meal already eaten at that time of day stays, whatever a newer
 * plan says, and a slot where the program's own meal is ticked is left out, so nothing counts twice.
 */
export function plannedFor(all: PlannedMeal[], date: ISODate, log: DayLog): PlannedMeal[] {
  const eaten = eatenFrom(log, date);
  return [...eaten, ...all.filter((m) => m.date === date && !log.meals?.includes(m.slot) && !eaten.some((e) => e.slot === m.slot))]
    .sort((a, b) => MEAL_SLOTS.indexOf(a.slot) - MEAL_SLOTS.indexOf(b.slot));
}

// ---------- The recipe list ----------

export interface PantryRecipe {
  id: string;
  title: string;
  types: string[];
  kcal: number;
  proteinG: number;
}

export function cleanRecipes(raw: unknown): PantryRecipe[] {
  const list = (raw as { meals?: unknown } | null)?.meals;
  if (!Array.isArray(list)) return [];
  const out: PantryRecipe[] = [];
  for (const r of list as { id?: unknown; title?: unknown; types?: unknown; kcal?: unknown; protein?: unknown }[]) {
    const kcal = num(r?.kcal, 5000);
    const proteinG = num(r?.protein, 500);
    if (typeof r?.id !== 'string' || typeof r.title !== 'string' || kcal === null || proteinG === null) continue;
    out.push({ id: r.id, title: r.title, kcal, proteinG, types: Array.isArray(r.types) ? r.types.filter((t): t is string => typeof t === 'string') : [] });
  }
  return out;
}

let loading: Promise<PantryRecipe[]> | null = null;

export function loadRecipes(): Promise<PantryRecipe[]> {
  if (!loading) {
    loading = fetch(PANTRY_MEALS_URL)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const list = cleanRecipes(await r.json());
        if (!list.length) throw new Error('empty');
        return list;
      })
      .catch((err: unknown) => {
        loading = null;
        throw new Error('Could not load the Pantry Planner recipes. Check your internet connection and try again.', { cause: err });
      });
  }
  return loading;
}

const plain = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');

/** Every word typed must start a word in the name; "cevapi" finds "Ćevapi". */
export function searchRecipes(list: PantryRecipe[], query: string, limit = 40): PantryRecipe[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return list
    .filter((r) => {
      const hay = plain(r.title).split(/[^a-z0-9]+/);
      return words.every((w) => hay.some((h) => h.startsWith(w)));
    })
    .sort((a, b) => a.title.localeCompare(b.title))
    .slice(0, limit);
}

/** Meals that fit in what is left of today's calories: most useful protein first, then a real meal before a bite. */
export function fitRecipes(list: PantryRecipe[], left: { kcal: number; proteinG: number }, limit = 12): PantryRecipe[] {
  if (left.kcal < 150) return [];
  const size = Math.min(left.kcal, 800);
  const useful = (r: PantryRecipe) => Math.min(r.proteinG, Math.max(left.proteinG, 10));
  return list
    .filter((r) => r.kcal >= 100 && r.kcal <= left.kcal + 50 && !r.types.every((t) => t === 'side' || t === 'starter'))
    .sort((a, b) => useful(b) - useful(a) || Math.abs(size - a.kcal) - Math.abs(size - b.kcal))
    .slice(0, limit);
}

// ---------- Saved on the phone ----------

const planned = store<PlannedMeal[]>(PANTRY_KEY, cleanPlanned);
export const loadPlanned = planned.load;
export const usePlanned = planned.use;
export const getPlanned = (): PlannedMeal[] => planned.get() ?? [];

const lastDate = (meals: PlannedMeal[]) => meals.reduce((a, m) => (m.date > a ? m.date : a), '');

/** Why a pasted week should not simply be saved: it is over, or it ends before the week already here. */
export function weekProblem(week: PastedWeek, have: PlannedMeal[], today: ISODate): 'over' | 'older' | null {
  const end = lastDate(week.meals);
  if (end < today) return 'over';
  return end < lastDate(have) ? 'older' : null;
}

/** Saves a pasted week. `force` replaces a newer week, after asking. */
export function saveWeek(text: string, today: ISODate, force = false): { saved: number } | { problem: 'notAWeek' | 'over' | 'older' } {
  const week = parseWeek(text);
  if (!week) return { problem: 'notAWeek' };
  const problem = weekProblem(week, getPlanned(), today);
  if (problem && !(force && problem === 'older')) return { problem };
  planned.set(mergeWeek(getPlanned(), week));
  return { saved: week.meals.filter((m) => m.date >= today).length };
}

/** What Today should remind Ivan of: a target he has not sent yet, or a week that has run out. */
export function pantryReminder(sentKcal: number | null, kcal: number, meals: PlannedMeal[], today: ISODate): { kind: 'target'; sent: number } | { kind: 'ended'; date: ISODate } | null {
  if (sentKcal !== null && sentKcal !== kcal) return { kind: 'target', sent: sentKcal };
  const end = lastDate(meals);
  return end && end < today ? { kind: 'ended', date: end } : null;
}

export function clearPlanned() {
  planned.set([]);
}

export function useRecipes(): { recipes: PantryRecipe[] | null; error: string | null; retry: () => void } {
  const [recipes, setRecipes] = useState<PantryRecipe[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setError(null);
    loadRecipes()
      .then((r) => live && setRecipes(r))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : 'Could not load the recipes.'));
    return () => {
      live = false;
    };
  }, [attempt]);
  return { recipes, error, retry: () => setAttempt((n) => n + 1) };
}
