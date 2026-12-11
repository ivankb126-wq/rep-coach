// Water during training and the monthly sweat check (spec 5). Pure logic.
// Research basis: ACSM position stand on exercise and fluid replacement (2007). Start hydrated, avoid
// losing more than 2% of body weight, and learn your own sweat rate by weighing before and after.
import { daysBetween, type ISODate } from './dates';
import { restAfter } from './engine';
import type { Program } from './types';
import type { SessionExercise, WorkoutSession } from './workout';

export const SIP_ML = 250;
/** Days between sweat check offers. */
export const SWEAT_CHECK_DAYS = 28;

export interface SweatCheck {
  beforeKg: number;
  afterKg?: number;
}

/**
 * The water chip shows on the first rest of each exercise. True when the set just logged
 * (the last one) is the first of this exercise that is followed by a rest.
 */
export function isFirstRestOfExercise(p: Program, se: SessionExercise): boolean {
  const n = se.sets.length;
  if (n === 0) return false;
  for (let i = 0; i < n - 1; i++) {
    const step = se.steps[i];
    if (step && step.kind !== 'bike' && restAfter(p, step, se.restSec, false) > 0) return false;
  }
  return true;
}

export interface SweatResult {
  /** Body weight lost during the session (kg); about the same in litres. */
  lossKg: number;
  /** Loss as a share of body weight, in percent. */
  percent: number;
  /** Sweat lost in litres: weight lost plus what was drunk. */
  sweatL: number;
  /** More than about 1% lost: drink a bit more during training. */
  drinkMore: boolean;
}

export function sweatResult(beforeKg: number, afterKg: number, waterMl: number): SweatResult {
  const lossKg = Math.round((beforeKg - afterKg) * 10) / 10;
  const percent = beforeKg > 0 ? Math.round((lossKg / beforeKg) * 1000) / 10 : 0;
  const sweatL = Math.max(0, Math.round((lossKg + waterMl / 1000) * 10) / 10);
  return { lossKg, percent, sweatL, drinkMore: percent > 1 };
}

function completedChecks(sessions: WorkoutSession[]): { date: ISODate; result: SweatResult }[] {
  return sessions
    .filter((s) => s.sweat?.afterKg !== undefined)
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((s) => ({ date: s.date, result: sweatResult((s.sweat as SweatCheck).beforeKg, (s.sweat as SweatCheck).afterKg as number, s.waterMl ?? 0) }));
}

/** Offer the optional check about once a month, unless it was turned down in the last week. */
export function sweatCheckDue(sessions: WorkoutSession[], today: ISODate, skippedOn: ISODate | null): boolean {
  if (skippedOn && daysBetween(skippedOn, today) < 7) return false;
  const last = completedChecks(sessions).pop();
  return !last || daysBetween(last.date, today) >= SWEAT_CHECK_DAYS;
}

/** "Often" loses more than 1%: at least 2 of the last 3 checks. */
export function drinkMoreAdvice(sessions: WorkoutSession[]): boolean {
  const last = completedChecks(sessions).slice(-3);
  return last.filter((c) => c.result.drinkMore).length >= 2;
}
