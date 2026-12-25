import { addDays, daysBetween, formatShort, mondayOf, weekdayIndex, weekdayName, type ISODate } from './dates';
import { DAY_KEYS, type Program, type SessionKey } from './types';

export type Place = 'gym' | 'home';

/**
 * Where he trains from a Monday on. The gym program only moves on in gym weeks; at home it waits.
 * Runs, food and weigh-ins keep counting from the start date.
 */
export interface Segment {
  /** Monday of the first week. */
  from: ISODate;
  /** The day he switched. Earlier days of that week are not counted as missed. */
  since: ISODate;
  place: Place;
  /** Gym: program week of the first week (0 = a few days before week 1). Home: the program week that waits. */
  week: number;
}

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
  /** Changes between gym and home, oldest first. None: always the gym. */
  segments?: Segment[];
  /** Single days in the other place. */
  placeDays?: Record<ISODate, Place>;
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

/** Week for a date on the calendar, from the start date: 1-based. Without time at home this is the program week. */
export function weekNumber(s: PlanSettings, date: ISODate): number {
  return Math.floor(daysBetween(s.startDate, date) / 7) + 1;
}

export function weekDates(s: PlanSettings, week: number): ISODate[] {
  const monday = addDays(s.startDate, (week - 1) * 7);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function programEnd(p: Program, s: PlanSettings): ISODate {
  const last = lastSegment(s);
  if (!last) return addDays(s.startDate, p.weeks * 7 - 1);
  // At home there is no end: the program waits.
  if (last.place === 'home') return addDays(last.from, 7 * MAX_WEEKS - 1);
  return addDays(last.from, (p.weeks - last.week + 1) * 7 - 1);
}

/** Longest calendar the app counts (10 years). */
export const MAX_WEEKS = 520;

/** Last week on the calendar: 12, plus the weeks at home. */
export function lastWeek(p: Program, s: PlanSettings): number {
  return Math.min(MAX_WEEKS, weekNumber(s, programEnd(p, s)));
}

const lastSegment = (s: PlanSettings): Segment | undefined => s.segments?.[s.segments.length - 1];

/** Whether he trains at home from now on (one day in the gym does not change that). */
export function atHome(s: PlanSettings): boolean {
  return lastSegment(s)?.place === 'home';
}

export interface Training {
  place: Place;
  /** Week of the gym program, 1 to 12. At home: the week that waits. */
  week: number;
  /** Days before this one in the same week are not missed: he had not switched yet. */
  since: ISODate | null;
}

/** Where he trains on a date, and the gym program week that counts for it. */
export function trainingOn(s: PlanSettings, date: ISODate): Training {
  const seg = [...(s.segments ?? [])].reverse().find((x) => x.from <= date);
  const gymWeek = !seg ? weekNumber(s, date) : seg.place === 'home' ? seg.week : seg.week + Math.floor(daysBetween(seg.from, date) / 7);
  return { place: s.placeDays?.[date] ?? seg?.place ?? 'gym', week: Math.max(1, gymWeek), since: seg?.since ?? null };
}

/** Days before the switch in the week he switched: nothing there was missed. */
export function beforeSwitch(s: PlanSettings, date: ISODate): boolean {
  const { since } = trainingOn(s, date);
  return since !== null && date < since;
}

export interface GymDone {
  date: ISODate;
  /** Program week of that workout. */
  week: number;
}

/**
 * The gym week to go back to: the last one trained, done again. After 2 gym weeks or fewer, 12 weeks away,
 * or a finished program: week 1.
 */
export function resumeWeek(p: Program, s: PlanSettings, gymDone: GymDone[], today: ISODate): number {
  const last = gymDone.filter((x) => x.date >= s.startDate && x.date <= today).sort((a, b) => (a.date < b.date ? -1 : 1)).pop();
  if (!last) return 1;
  if (mondayOf(last.date) === mondayOf(today)) return Math.min(p.weeks, last.week);
  if (last.week <= 2 || last.week >= p.weeks || daysBetween(last.date, today) > 84) return 1;
  return last.week;
}

/** Back at the gym from Wednesday on, without a gym workout that week: these days are extra, and the week he goes back to starts on Monday. */
export function lateReturn(gymDone: GymDone[], today: ISODate): boolean {
  return weekdayIndex(today) >= 2 && !gymDone.some((x) => x.date >= mondayOf(today) && x.date <= today);
}

/** From today on: train at home, or go back to the gym. `anyDone`: a workout or run finished since the start date. */
export function switchPlace<T extends PlanSettings>(p: Program, s: T, to: Place, today: ISODate, gymDone: GymDone[], anyDone: boolean): T {
  const monday = mondayOf(today);
  const placeDays = Object.fromEntries(Object.entries(s.placeDays ?? {}).filter(([d]) => d < today));
  const week = resumeWeek(p, s, gymDone, today);
  const seg: Segment = { from: monday, since: today, place: to, week: to === 'gym' && lateReturn(gymDone, today) ? week - 1 : week };
  if (!anyDone) return { ...s, startDate: monday, segments: [seg], placeDays, overrides: {} };
  return { ...s, segments: [...(s.segments ?? []).filter((x) => x.from < monday), seg], placeDays };
}

/** Only this day in the other place. */
export function setPlaceDay<T extends PlanSettings>(s: T, date: ISODate, to: Place): T {
  const placeDays = { ...s.placeDays };
  delete placeDays[date];
  if (trainingOn({ ...s, placeDays }, date).place !== to) placeDays[date] = to;
  return { ...s, placeDays };
}

/** Put a workout on a day that has none: it moves here from later this week, or is added. */
export function addWorkout<T extends PlanSettings>(s: T, k: SessionKey, today: ISODate): T {
  const later = weekdayIndex(today) < 6 ? Array.from({ length: 6 - weekdayIndex(today) }, (_, i) => addDays(today, i + 1)) : [];
  const from = later.find((d) => sessionsOn(s, d).includes(k));
  if (from) return moveSession(s, from, k, today, 'move');
  const overrides = { ...s.overrides };
  setOverride(overrides, s, today, sortSessions([...sessionsOn(s, today), k]));
  return { ...s, overrides };
}

/** Share of the gym program done, 0..1, counting the given day as done. Weeks at home do not count. */
export function programProgress(p: Program, s: PlanSettings, date: ISODate): number {
  const total = p.weeks * 7;
  const seg = lastSegment(s);
  const done = !seg ? daysBetween(s.startDate, date) + 1 : (seg.week - 1) * 7 + (seg.place === 'home' ? 0 : daysBetween(seg.from, date) + 1);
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
    if (beforeSwitch(s, date)) return;
    if (gymToday >= 2) {
      out.push({ date, kind: 'twoGymSameDay', text: `Two gym workouts on ${weekdayName(date)} ${formatShort(date)}. Spread them out if you can.` });
    }
    if (gymToday >= 1 && today.includes('run')) {
      out.push({ date, kind: 'runOnGymDay', text: `Gym and run on ${weekdayName(date)}: lift first, then run (or keep them 6 hours apart).` });
    }
    const prev = i > 0 ? dates[i - 1] : withDayBefore ? addDays(date, -1) : undefined;
    if (prev && gymToday >= 1 && !beforeSwitch(s, prev) && sessionsOn(s, prev).some(isGym)) {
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
