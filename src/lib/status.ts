// Day status, lighter-week offers and the backup reminder. Pure logic.
import { addDays, daysBetween, type ISODate } from './dates';
import { historyKey, loadKind } from './engine';
import { allExercises } from './program';
import { isGym, programEnd, sessionsOn, weekDates, weekNumber } from './schedule';
import type { AppSettings } from './settings';
import type { RunSession } from './run';
import type { Program, WorkoutKey } from './types';
import { historyFor, stalledNow, type WorkoutSession } from './workout';

export function finishedOn(sessions: WorkoutSession[], date: ISODate): WorkoutSession[] {
  return sessions.filter((s) => s.finishedAt !== undefined && s.date === date);
}

export function isWorkoutDone(sessions: WorkoutSession[], date: ISODate, k: WorkoutKey): boolean {
  return finishedOn(sessions, date).some((s) => s.workout === k);
}

export function isRunDone(runs: RunSession[], date: ISODate): boolean {
  return runs.some((r) => r.finishedAt !== undefined && r.date === date);
}

/** Done when everything planned that day is finished (a bike swap counts as the run); missed when a past day was not. */
export function dayStatus(settings: AppSettings, sessions: WorkoutSession[], date: ISODate, today: ISODate, runs: RunSession[] = []): 'done' | 'missed' | undefined {
  const list = sessionsOn(settings, date);
  if (list.length === 0) return undefined;
  const gym = list.filter(isGym) as WorkoutKey[];
  const gymDone = gym.every((k) => isWorkoutDone(sessions, date, k));
  const runDone = !list.includes('run') || isRunDone(runs, date);
  if (gymDone && runDone) return 'done';
  return date < today ? 'missed' : undefined;
}

export interface MissedWorkout {
  date: ISODate;
  workout: WorkoutKey;
  /** Another gym day right before or after today, to warn about. */
  nextTo: 'yesterday' | 'tomorrow' | null;
}

/** How long a missed workout is worth catching up; after that the next one is due again. */
const CATCH_UP_DAYS = 6;

/**
 * The oldest missed gym workout that fits today: today has no gym, the workout was not done since or
 * planned again up to the day after tomorrow, and Ivan has not chosen to leave it out.
 */
export function missedWorkout(p: Program, settings: AppSettings, sessions: WorkoutSession[], today: ISODate): MissedWorkout | null {
  if (today < settings.startDate || today > programEnd(p, settings)) return null;
  if (sessionsOn(settings, today).some(isGym) || finishedOn(sessions, today).length > 0) return null;
  for (let back = CATCH_UP_DAYS; back >= 1; back--) {
    const date = addDays(today, -back);
    if (date < settings.startDate) continue;
    for (const k of sessionsOn(settings, date).filter(isGym) as WorkoutKey[]) {
      const doneSince = sessions.some((s) => s.workout === k && s.finishedAt !== undefined && s.date >= date && s.date <= today);
      const plannedAgain = Array.from({ length: back + 2 }, (_, i) => addDays(date, i + 1)).some((d) => sessionsOn(settings, d).includes(k));
      if (doneSince || plannedAgain || settings.missedSkipped.includes(`${date}:${k}`)) continue;
      const nextTo = finishedOn(sessions, addDays(today, -1)).length > 0 ? 'yesterday' : sessionsOn(settings, addDays(today, 1)).some(isGym) ? 'tomorrow' : null;
      return { date, workout: k, nextTo };
    }
  }
  return null;
}

/** Exercises whose latest session falls in the given dates and that have stalled (spec 3d). */
export function stalledIn(p: Program, settings: AppSettings, sessions: WorkoutSession[], dates: ISODate[]): string[] {
  const out: string[] = [];
  for (const ex of allExercises(p)) {
    const h = historyFor(sessions, historyKey(ex, loadKind(ex, settings.gym)));
    const last = h[h.length - 1];
    if (last && dates.includes(last.date) && stalledNow(p, h, loadKind(ex, settings.gym))) out.push(ex.id);
  }
  return out;
}

export interface LighterOffer {
  week: number;
  reason: 'stalls' | 'pain';
  stalled: number;
}

/**
 * Offer a lighter week (half the sets) when 3 or more exercises stalled this week, or joint pain
 * was marked in the last 7 days (spec 3d). The offer is for this week if a gym session is still
 * to come, otherwise for next week.
 */
export function lighterOffer(p: Program, settings: AppSettings, sessions: WorkoutSession[], today: ISODate): LighterOffer | null {
  const week = weekNumber(settings, today);
  if (week < 1 || week > p.weeks) return null;
  const stalled = stalledIn(p, settings, sessions, weekDates(settings, week)).length;
  const pain = settings.jointPainDate !== null && daysBetween(settings.jointPainDate, today) >= 0 && daysBetween(settings.jointPainDate, today) < 7;
  if (stalled < p.rules.stall.lighterWeekExercises && !pain) return null;
  const restOfWeek = weekDates(settings, week).filter((d) => d >= today);
  const gymLeft = restOfWeek.some((d) => (sessionsOn(settings, d).filter(isGym) as WorkoutKey[]).some((k) => !isWorkoutDone(sessions, d, k)));
  const target = gymLeft ? week : week + 1;
  if (target > p.weeks) return null;
  if (settings.lighterWeeks.includes(target) || settings.lighterDeclinedWeeks.includes(target)) return null;
  return { week: target, reason: pain ? 'pain' : 'stalls', stalled };
}

const WEEK_MS = 7 * 86_400_000;

/** Gentle weekly reminder once there is something worth backing up (spec 1). */
export function backupDue(settings: AppSettings, sessions: WorkoutSession[], now: number): boolean {
  const finished = sessions.filter((s) => s.finishedAt !== undefined);
  if (finished.length === 0) return false;
  if (settings.lastBackupAt === null) {
    // First reminder a day after the first workout, not straight away.
    const first = Math.min(...finished.map((s) => s.finishedAt as number));
    return now - first > 86_400_000;
  }
  return now - settings.lastBackupAt > WEEK_MS && finished.some((s) => (s.finishedAt as number) > (settings.lastBackupAt as number));
}
