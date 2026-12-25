// Body weight, food, creatine, sleep and measurements (spec 7). Pure logic.
// Research basis (program doc): Iraki 2019 and Helms 2023 on a small surplus (about 0.25-0.5% of body
// weight a week), Morton 2018 and Schoenfeld 2018 on protein, ISSN on creatine, Lamon 2021 on sleep.
import { addDays, daysBetween, type ISODate } from './dates';
import { lastWeek, weekDates, weekNumber, type PlanSettings } from './schedule';
import type { Program } from './types';

export interface FoodEntry {
  id: string;
  name: string;
  kcal: number;
  proteinG: number;
}

/** One day's log. Everything is optional. */
export interface DayLog {
  /** Morning weigh-in. */
  weightKg?: number;
  /** Ids of the template meals eaten. */
  meals?: string[];
  /** Free entries (kcal and protein). */
  extras?: FoodEntry[];
  creatine?: boolean;
  /** Sleep last night, hours. */
  sleepH?: number;
}

export type DayLogs = Record<ISODate, DayLog>;

export interface Measurement {
  id: string;
  date: ISODate;
  waistCm?: number;
  chestCm?: number;
  armRightCm?: number;
  armLeftCm?: number;
  /** Photos as small JPEG data URLs; they stay on the phone and go in the backup. */
  photos: string[];
}

export const MEASURE_DAYS = 28;

export function kcalTarget(p: Program, s: { kcalExtra: number }): number {
  return p.nutrition.kcal + s.kcalExtra;
}

export function dayTotals(p: Program, log: DayLog | undefined): { kcal: number; proteinG: number } {
  let kcal = 0;
  let proteinG = 0;
  for (const m of p.nutrition.meals) {
    if (log?.meals?.includes(m.id)) {
      kcal += m.kcal;
      proteinG += m.proteinG;
    }
  }
  for (const e of log?.extras ?? []) {
    kcal += e.kcal;
    proteinG += e.proteinG;
  }
  return { kcal, proteinG };
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Average of the weigh-ins in the 7 days up to and including `date`. */
export function sevenDayAverage(days: DayLogs, date: ISODate): { avgKg: number; count: number } | null {
  const vals: number[] = [];
  for (let i = 0; i < 7; i++) {
    const w = days[addDays(date, -i)]?.weightKg;
    if (w !== undefined) vals.push(w);
  }
  if (vals.length === 0) return null;
  return { avgKg: r1(vals.reduce((a, b) => a + b, 0) / vals.length), count: vals.length };
}

export interface WeekAverage {
  /** Program week; 0 is the week before the start ("Start"). */
  week: number;
  avgKg: number;
  count: number;
}

/** Weekly averages of the weigh-ins, for the start week (week 0) and program weeks up to `untilWeek`. */
export function weeklyAverages(p: Program, s: PlanSettings, days: DayLogs, untilWeek = lastWeek(p, s)): WeekAverage[] {
  const out: WeekAverage[] = [];
  for (let w = 0; w <= Math.min(untilWeek, lastWeek(p, s)); w++) {
    const dates = weekDates(s, w);
    const vals = dates.map((d) => days[d]?.weightKg).filter((x): x is number => x !== undefined);
    if (vals.length) out.push({ week: w, avgKg: r2(vals.reduce((a, b) => a + b, 0) / vals.length), count: vals.length });
  }
  return out;
}

export type Advice = 'more' | 'onTarget' | 'less';

export interface TwoWeekCheck {
  /** The check runs after this (even) week ends, comparing it with two weeks before. */
  week: number;
  fromKg: number;
  toKg: number;
  /** kg gained a week. */
  ratePerWeek: number;
  advice: Advice;
}

export function adviceFor(p: Program, ratePerWeek: number): Advice {
  if (ratePerWeek < p.nutrition.gainKgPerWeek.min) return 'more';
  if (ratePerWeek > p.nutrition.cutAboveKgPerWeek) return 'less';
  return 'onTarget';
}

/**
 * The check after week `week`: compares its average with the one two weeks before. Week 1 is left out
 * (more food and creatine add water weight that first week), so the first check is after week 4.
 */
export function checkForWeek(p: Program, avgs: WeekAverage[], week: number): TwoWeekCheck | null {
  if (week < 4 || week % 2 !== 0) return null;
  const to = avgs.find((a) => a.week === week);
  const from = avgs.find((a) => a.week === week - 2);
  if (!to || !from) return null;
  const ratePerWeek = r2((to.avgKg - from.avgKg) / 2);
  return { week, fromKg: from.avgKg, toKg: to.avgKg, ratePerWeek, advice: adviceFor(p, ratePerWeek) };
}

/** Last full program week before `today` (0 if none). */
export function lastFullWeek(p: Program, s: PlanSettings, today: ISODate): number {
  const w = weekNumber(s, today) - 1;
  return Math.max(0, Math.min(w, lastWeek(p, s)));
}

/** The latest check that can be made by `today` (for the status chip). */
export function latestCheck(p: Program, s: PlanSettings, days: DayLogs, today: ISODate): TwoWeekCheck | null {
  const full = lastFullWeek(p, s, today);
  const avgs = weeklyAverages(p, s, days, full);
  for (let w = full - (full % 2); w >= 4; w -= 2) {
    const c = checkForWeek(p, avgs, w);
    if (c) return c;
  }
  return null;
}

/**
 * The check to show now: the one for the week that just ended (or the week before), until Ivan
 * answers it. Older checks are not brought back.
 */
export function pendingCheck(p: Program, s: PlanSettings, days: DayLogs, today: ISODate, answered: number[]): TwoWeekCheck | null {
  const full = lastFullWeek(p, s, today);
  const w = full - (full % 2);
  if (w < 4 || answered.includes(w) || full - w > 1) return null;
  return checkForWeek(p, weeklyAverages(p, s, days, full), w);
}

/** Change in kcal target the advice asks for. */
export function kcalChangeFor(a: Advice): number {
  return a === 'more' ? 200 : a === 'less' ? -200 : 0;
}

/** Measurements and photos every 4 weeks, while the program runs. */
export function measurementDue(list: Measurement[], today: ISODate): boolean {
  const last = [...list].sort((a, b) => a.date.localeCompare(b.date)).pop();
  return !last || daysBetween(last.date, today) >= MEASURE_DAYS;
}

/** Days with creatine ticked, and average sleep, over the given dates. */
export function recovery(days: DayLogs, dates: ISODate[]): { creatineDays: number; sleepAvg: number | null; sleepNights: number } {
  const logs = dates.map((d) => days[d]);
  const sleeps = logs.map((l) => l?.sleepH).filter((x): x is number => x !== undefined);
  return {
    creatineDays: logs.filter((l) => l?.creatine).length,
    sleepAvg: sleeps.length ? r1(sleeps.reduce((a, b) => a + b, 0) / sleeps.length) : null,
    sleepNights: sleeps.length,
  };
}

/** Accepts a stored or imported day log, dropping anything broken. */
export function cleanDays(raw: unknown): DayLogs {
  const out: DayLogs = {};
  if (!raw || typeof raw !== 'object') return out;
  const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined);
  for (const [date, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !v || typeof v !== 'object') continue;
    const x = v as Partial<DayLog>;
    const log: DayLog = {};
    const w = num(x.weightKg, 30, 250);
    if (w !== undefined) log.weightKg = w;
    if (Array.isArray(x.meals)) log.meals = x.meals.filter((m): m is string => typeof m === 'string');
    if (Array.isArray(x.extras)) {
      log.extras = x.extras
        .filter((e) => e && typeof e.id === 'string' && num(e.kcal, 0, 10000) !== undefined && num(e.proteinG, 0, 1000) !== undefined)
        .map((e) => ({ id: e.id, name: typeof e.name === 'string' ? e.name : '', kcal: e.kcal, proteinG: e.proteinG }));
    }
    if (x.creatine === true) log.creatine = true;
    const sl = num(x.sleepH, 0, 24);
    if (sl !== undefined) log.sleepH = sl;
    out[date] = log;
  }
  return out;
}

export function cleanMeasurements(raw: unknown): Measurement[] {
  if (!Array.isArray(raw)) return [];
  const cm = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 300 ? v : undefined);
  return raw
    .filter((m) => m && typeof m.id === 'string' && typeof m.date === 'string')
    .map((m) => {
      const out: Measurement = { id: m.id, date: m.date, photos: Array.isArray(m.photos) ? m.photos.filter((x: unknown) => typeof x === 'string' && x.startsWith('data:image/')) : [] };
      for (const k of ['waistCm', 'chestCm', 'armRightCm', 'armLeftCm'] as const) {
        const v = cm(m[k]);
        if (v !== undefined) out[k] = v;
      }
      return out;
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
