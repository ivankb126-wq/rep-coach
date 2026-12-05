// Day status, lighter-week offers and the backup reminder. Pure logic.
import { daysBetween, type ISODate } from './dates';
import { historyKey, loadKind } from './engine';
import { allExercises } from './program';
import { isGym, sessionsOn, weekDates, weekNumber } from './schedule';
import type { AppSettings } from './settings';
import type { Program, WorkoutKey } from './types';
import { historyFor, stalledNow, type WorkoutSession } from './workout';

export function finishedOn(sessions: WorkoutSession[], date: ISODate): WorkoutSession[] {
  return sessions.filter((s) => s.finishedAt !== undefined && s.date === date);
}

export function isWorkoutDone(sessions: WorkoutSession[], date: ISODate, k: WorkoutKey): boolean {
  return finishedOn(sessions, date).some((s) => s.workout === k);
}

/** Done when every gym workout planned that day is finished; missed when a past gym day was not. Runs come with milestone 4. */
export function dayStatus(settings: AppSettings, sessions: WorkoutSession[], date: ISODate, today: ISODate): 'done' | 'missed' | undefined {
  const gym = sessionsOn(settings, date).filter(isGym) as WorkoutKey[];
  if (gym.length === 0) return undefined;
  if (gym.every((k) => isWorkoutDone(sessions, date, k))) return 'done';
  return date < today ? 'missed' : undefined;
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
