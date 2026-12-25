// Export / Import backup (spec 1): iOS can clear website storage, so everything goes in one JSON file.
import { todayISO } from './dates';
import { replaceAll } from './db';
import { program } from './program';
import { cleanDays, cleanMeasurements, type DayLogs, type Measurement } from './body';
import { DAYS_KEY, getDays, getMeasurements, loadDays, loadMeasurements, MEASUREMENTS_KEY } from './log';
import { homeExercise } from './home';
import { cleanPlanned, getPlanned, loadPlanned, PANTRY_KEY, type PlannedMeal } from './pantry';
import type { RunSession } from './run';
import { getRuns, loadRuns, looksLikeRun, RUNS_KEY } from './runs';
import { loadSessions } from './sessions';
import { cleanSettings, loadSettings, SETTINGS_KEY, type AppSettings } from './settings';
import type { WorkoutSession } from './workout';

export interface Backup {
  app: 'rep-coach';
  /** 2: has workouts done at home, which older versions can't show. */
  version: 1 | 2;
  exportedAt: string;
  settings: AppSettings;
  sessions: WorkoutSession[];
  /** Added in 0.4.0; older backups have none. */
  runs?: RunSession[];
  /** Added in 0.5.0: weigh-ins, food, creatine, sleep. */
  days?: DayLogs;
  /** Added in 0.5.0: measurements and progress photos. */
  measurements?: Measurement[];
  /** Added in 0.7.0: meals planned in Pantry Planner. */
  planned?: PlannedMeal[];
}

export interface BackupData {
  settings: AppSettings;
  sessions: WorkoutSession[];
  runs: RunSession[];
  days: DayLogs;
  measurements: Measurement[];
  planned: PlannedMeal[];
}

export function buildBackup(settings: AppSettings, sessions: WorkoutSession[], now: Date, runs: RunSession[] = [], days: DayLogs = {}, measurements: Measurement[] = [], planned: PlannedMeal[] = []): Backup {
  return { app: 'rep-coach', version: sessions.some((s) => s.place === 'home') ? 2 : 1, exportedAt: now.toISOString(), settings, sessions, runs, days, measurements, planned };
}

function looksLikeSession(s: unknown): s is WorkoutSession {
  if (!s || typeof s !== 'object') return false;
  const x = s as Partial<WorkoutSession>;
  return (
    typeof x.id === 'string' &&
    typeof x.date === 'string' &&
    typeof x.startedAt === 'number' &&
    (x.workout === 'A' || x.workout === 'B' || x.workout === 'C') &&
    Array.isArray(x.exercises) &&
    x.exercises.every((e) => e && typeof e.exerciseId === 'string' && Array.isArray(e.steps) && Array.isArray(e.sets) && (e.kind === 'home' ? x.place === 'home' && !!e.home && !!homeExercise(e.exerciseId) : true))
  );
}

/** Reads a backup file. Throws a message Ivan can read if it is not a Rep Coach backup. */
export function parseBackup(text: string): BackupData {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not a Rep Coach backup (it could not be read).');
  }
  const d = data as Partial<Backup>;
  if (!d || d.app !== 'rep-coach' || !Array.isArray(d.sessions)) throw new Error('This file is not a Rep Coach backup.');
  if (typeof d.version === 'number' && d.version > 2) throw new Error('This backup comes from a newer version of the app. Update the app first.');
  const runs = Array.isArray(d.runs) ? d.runs.filter(looksLikeRun) : [];
  return { settings: cleanSettings(program, d.settings), sessions: d.sessions.filter(looksLikeSession), runs, days: cleanDays(d.days), measurements: cleanMeasurements(d.measurements), planned: cleanPlanned(d.planned) };
}

export function backupFileName(): string {
  return `rep-coach-backup-${todayISO()}.json`;
}

/** Share sheet on iPhone (Save to Files), download elsewhere. Returns false if Ivan cancelled. */
export async function exportBackup(settings: AppSettings, sessions: WorkoutSession[], runs: RunSession[] = getRuns()): Promise<boolean> {
  const json = JSON.stringify(buildBackup(settings, sessions, new Date(), runs, getDays(), getMeasurements(), getPlanned()), null, 1);
  const name = backupFileName();
  const file = new File([json], name, { type: 'application/json' });
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Rep Coach backup' });
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false;
      // Fall through to a download.
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

/** Replaces everything on the phone with the backup. */
export async function importBackup(text: string): Promise<{ sessions: number; runs: number }> {
  const { settings, sessions, runs, days, measurements, planned } = parseBackup(text);
  await replaceAll({ [SETTINGS_KEY]: settings, [RUNS_KEY]: runs, [DAYS_KEY]: days, [MEASUREMENTS_KEY]: measurements, [PANTRY_KEY]: planned }, sessions);
  await loadSettings();
  await loadSessions();
  await loadRuns();
  await loadDays();
  await loadMeasurements();
  await loadPlanned();
  return { sessions: sessions.length, runs: runs.length };
}
