import { addDays, daysBetween, formatShort, mondayOf, weekdayIndex, weekdayName, type ISODate } from './dates';
import { DAY_KEYS, type Program, type SessionKey } from './types';

/** What the user has changed about the plan. Stored on the device. */
export interface PlanSettings {
  /** Monday of week 1. */
  startDate: ISODate;
  /** Weekly days, Monday first. Starts as the program's schedule. */
  weekTemplate: SessionKey[][];
  /** One-off moves: the sessions on a specific date, replacing the weekly template for that date. */
  overrides: Record<ISODate, SessionKey[]>;
  /** Weekly days used earlier: each template counts for the dates before `before`. Oldest first. */
  pastTemplates?: PastTemplate[];
}

export interface PastTemplate {
  before: ISODate;
  template: SessionKey[][];
}

export function defaultTemplate(p: Program): SessionKey[][] {
  return DAY_KEYS.map((k) => [...p.schedule[k]]);
}

/** The weekly days that count on a date, whatever they were changed to later. */
function templateFor(s: PlanSettings, date: ISODate): SessionKey[][] {
  return s.pastTemplates?.find((t) => date < t.before)?.template ?? s.weekTemplate;
}

export function sessionsOn(s: PlanSettings, date: ISODate): SessionKey[] {
  return s.overrides[date] ?? templateFor(s, date)[weekdayIndex(date)] ?? [];
}

/**
 * Change the weekly days from now on. Earlier days keep what was planned then. When something is already
 * done this week, the new days start next Monday, so no workout comes twice or drops out.
 */
export function changeTemplate<T extends PlanSettings>(s: T, template: SessionKey[][], today: ISODate, doneThisWeek: boolean): T {
  const past = s.pastTemplates ?? [];
  const from = doneThisWeek ? addDays(mondayOf(today), 7) : today;
  const last = past[past.length - 1];
  // Still the same change (every day is its own tap), or the program has not started: nothing to keep.
  if (from <= s.startDate || (last && last.before >= from)) return { ...s, weekTemplate: template };
  return { ...s, weekTemplate: template, pastTemplates: [...past, { before: from, template: s.weekTemplate }].slice(-30) };
}

/** First day of the current weekly days, when that is still to come. */
export function templateStartsOn(s: PlanSettings, today: ISODate): ISODate | null {
  const last = s.pastTemplates?.[s.pastTemplates.length - 1];
  return last && last.before > today ? last.before : null;
}

/** Program week for a date: 1-based. 0 or less is before the start, above `weeks` is after the end. */
export function weekNumber(s: PlanSettings, date: ISODate): number {
  return Math.floor(daysBetween(s.startDate, date) / 7) + 1;
}

export function weekDates(s: PlanSettings, week: number): ISODate[] {
  const monday = addDays(s.startDate, (week - 1) * 7);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function programEnd(p: Program, s: PlanSettings): ISODate {
  return addDays(s.startDate, p.weeks * 7 - 1);
}

/** Share of the program done, 0..1, counting the given day as done. */
export function programProgress(p: Program, s: PlanSettings, date: ISODate): number {
  const total = p.weeks * 7;
  const done = daysBetween(s.startDate, date) + 1;
  return Math.min(1, Math.max(0, done / total));
}

/** Move one session from one date to another. With swap, the target date's sessions go to the source date. */
export function moveSession<T extends PlanSettings>(s: T, from: ISODate, session: SessionKey, to: ISODate, mode: 'move' | 'swap'): T {
  if (from === to) return s;
  const source = [...sessionsOn(s, from)];
  const target = [...sessionsOn(s, to)];
  const idx = source.indexOf(session);
  if (idx < 0) return s;
  let newSource: SessionKey[];
  let newTarget: SessionKey[];
  if (mode === 'swap') {
    newSource = [...source.slice(0, idx), ...target, ...source.slice(idx + 1)];
    newTarget = [session];
  } else {
    newSource = [...source.slice(0, idx), ...source.slice(idx + 1)];
    newTarget = [...target, session];
  }
  const overrides = { ...s.overrides };
  setOverride(overrides, s, from, sortSessions(newSource));
  setOverride(overrides, s, to, sortSessions(newTarget));
  return { ...s, overrides };
}

/** Gym before run on a shared day ("lift first"). */
function sortSessions(list: SessionKey[]): SessionKey[] {
  return [...list].sort((a, b) => Number(a === 'run') - Number(b === 'run'));
}

/** Keep overrides only where they differ from the weekly template. */
function setOverride(overrides: Record<ISODate, SessionKey[]>, s: PlanSettings, date: ISODate, list: SessionKey[]) {
  const template = templateFor(s, date)[weekdayIndex(date)] ?? [];
  if (sameSessions(template, list)) delete overrides[date];
  else overrides[date] = list;
}

function sameSessions(a: SessionKey[], b: SessionKey[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

export function weekHasMoves(s: PlanSettings, week: number): boolean {
  return weekDates(s, week).some((d) => d in s.overrides);
}

export function resetWeek<T extends PlanSettings>(s: T, week: number): T {
  const overrides = { ...s.overrides };
  for (const d of weekDates(s, week)) delete overrides[d];
  return { ...s, overrides };
}

export function isGym(k: SessionKey): boolean {
  return k !== 'run';
}

export interface PlanWarning {
  date: ISODate;
  kind: 'twoGymSameDay' | 'gymBackToBack' | 'runOnGymDay';
  text: string;
}

/**
 * Warnings for a list of consecutive dates (spec 2: at least one day between gym sessions; warn,
 * don't block). Back-to-back gym days are reported on the second day, so pass the day before the
 * range too if it matters (`withDayBefore`).
 */
export function warningsFor(s: PlanSettings, dates: ISODate[], withDayBefore = true): PlanWarning[] {
  const out: PlanWarning[] = [];
  dates.forEach((date, i) => {
    const today = sessionsOn(s, date);
    const gymToday = today.filter(isGym).length;
    if (gymToday >= 2) {
      out.push({ date, kind: 'twoGymSameDay', text: `Two gym workouts on ${weekdayName(date)} ${formatShort(date)}. Spread them out if you can.` });
    }
    if (gymToday >= 1 && today.includes('run')) {
      out.push({ date, kind: 'runOnGymDay', text: `Gym and run on ${weekdayName(date)}: lift first, then run (or keep them 6 hours apart).` });
    }
    const prev = i > 0 ? dates[i - 1] : withDayBefore ? addDays(date, -1) : undefined;
    if (prev && gymToday >= 1 && sessionsOn(s, prev).some(isGym)) {
      out.push({
        date,
        kind: 'gymBackToBack',
        text: `Gym on back-to-back days (${weekdayName(prev)} and ${weekdayName(date)}). Leave a day between gym sessions if you can.`,
      });
    }
  });
  return out;
}

/** Warnings for the weekly template itself (including Sunday to next Monday). */
export function templateWarnings(template: SessionKey[][]): string[] {
  const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const out: string[] = [];
  const gym = template.map((d) => d.filter(isGym).length);
  for (let i = 0; i < 7; i++) {
    const g = gym[i] ?? 0;
    const prevI = (i + 6) % 7;
    if (g >= 2) out.push(`Two gym workouts on ${names[i]}. Spread them out if you can.`);
    if (g >= 1 && (gym[prevI] ?? 0) >= 1) out.push(`Gym on back-to-back days (${names[prevI]} and ${names[i]}). Leave a day between gym sessions if you can.`);
  }
  return out;
}

/** Monday of week 1 from any chosen date. */
export function normalizeStart(date: ISODate): ISODate {
  return mondayOf(date);
}

/** Index of a run among the week's runs (0 = first). Used for the optional faster run on the last run of the week. */
export function runIndexInWeek(s: PlanSettings, date: ISODate): { index: number; count: number } {
  // Program weeks always start on a Monday (normalizeStart).
  const monday = mondayOf(date);
  let index = -1;
  let count = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(monday, i);
    const runs = sessionsOn(s, d).filter((k) => k === 'run').length;
    if (d === date && runs > 0) index = count;
    count += runs;
  }
  return { index, count };
}
