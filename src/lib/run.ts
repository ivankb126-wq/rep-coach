// Guided run timer and run log (spec 6). Pure logic; time always comes from timestamps.
import type { ISODate } from './dates';
import { flattenRun, runForWeek } from './program';
import type { Program, RunBand } from './types';

export type RunChoice = 'plan' | 'faster' | 'easier' | 'bike';
export type RunFeel = 'easy' | 'ok' | 'hard';

export interface RunStep {
  kind: 'walk' | 'jog' | 'fast' | 'bike';
  label: string;
  sec: number;
  /** Only on the last step: it may go on up to this long ("25-30 min jog"). */
  maxSec?: number;
}

export interface RunSession {
  id: string;
  date: ISODate;
  week: number;
  choice: RunChoice;
  summary: string;
  steps: RunStep[];
  startedAt: number;
  /** Set while paused. */
  pausedAt?: number;
  /** Paused time so far (ms), not counted. */
  pausedMs: number;
  finishedAt?: number;
  /** Time actually run, paused time left out. */
  durationSec?: number;
  feel?: RunFeel;
}

export interface PlannedRun {
  choice: RunChoice;
  title: string;
  summary: string;
  steps: RunStep[];
  /** Weeks of the block it comes from, for "easier". */
  fromWeek?: number;
  toWeek?: number;
}

const BIKE: RunStep[] = [{ kind: 'bike', label: 'Easy bike', sec: 30 * 60 }];

function previousBand(p: Program, band: RunBand): RunBand | null {
  return p.runs.find((r) => r.toWeek === band.fromWeek - 1) ?? null;
}

/** The run for a week and choice. "easier" is the previous block; "faster" is the optional interval run from week 10. */
export function plannedRun(p: Program, week: number, choice: RunChoice): PlannedRun {
  const band = runForWeek(p, week);
  if (choice === 'bike') return { choice, title: 'Swap for 30 min bike', summary: '30 min easy on the bike', steps: BIKE };
  if (choice === 'faster' && band.alternative) {
    return { choice, title: 'Faster intervals', summary: band.alternative.summary, steps: flattenRun(band.alternative.blocks) };
  }
  if (choice === 'easier') {
    const prev = previousBand(p, band);
    if (prev) return { choice, title: `Easier run (weeks ${prev.fromWeek}-${prev.toWeek})`, summary: prev.summary, steps: flattenRun(prev.blocks), fromWeek: prev.fromWeek, toWeek: prev.toWeek };
  }
  return { choice: 'plan', title: `Week ${Math.min(Math.max(week, 1), p.weeks)} run`, summary: band.summary, steps: flattenRun(band.blocks), fromWeek: band.fromWeek, toWeek: band.toWeek };
}

/** Which choices to offer: faster only on the last run of the week from week 10; easier only after a hard stretch. */
export function runChoices(p: Program, week: number, lastRunOfWeek: boolean, suggestEasier: boolean): RunChoice[] {
  const band = runForWeek(p, week);
  const out: RunChoice[] = ['plan'];
  if (band.alternative && lastRunOfWeek) out.push('faster');
  if (suggestEasier && previousBand(p, band)) out.push('easier');
  out.push('bike');
  return out;
}

/** Two finished runs in a row that felt hard (bike swaps do not count). */
export function twoHardInARow(runs: RunSession[]): boolean {
  const done = runs.filter((r) => r.finishedAt !== undefined && r.feel !== undefined && r.choice !== 'bike').sort((a, b) => a.startedAt - b.startedAt);
  const last = done.slice(-2);
  return last.length === 2 && last.every((r) => r.feel === 'hard');
}

export function plannedSec(steps: RunStep[]): number {
  return steps.reduce((s, x) => s + x.sec, 0);
}

export function maxSec(steps: RunStep[]): number {
  const last = steps[steps.length - 1];
  return plannedSec(steps) + (last?.maxSec ? last.maxSec - last.sec : 0);
}

/** Seconds actually run so far (pauses left out). */
export function elapsedSec(r: RunSession, now: number): number {
  const end = r.finishedAt ?? r.pausedAt ?? now;
  return Math.max(0, (end - r.startedAt - r.pausedMs) / 1000);
}

export interface RunPosition {
  /** Step on screen (the last one once the run is complete). */
  index: number;
  step: RunStep;
  /** Seconds left in this step (to its planned end, or to its maximum in the extra part). */
  remainingSec: number;
  /** The planned time is done, and the last step may go on up to its maximum. */
  extra: boolean;
  /** Planned time (and any extra time) is over. */
  complete: boolean;
}

export function runPosition(steps: RunStep[], elapsed: number): RunPosition {
  let start = 0;
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i] as RunStep;
    const end = start + s.sec;
    if (elapsed < end) return { index: i, step: s, remainingSec: end - elapsed, extra: false, complete: false };
    start = end;
  }
  const last = steps.length - 1;
  const step = steps[last] as RunStep;
  const total = maxSec(steps);
  if (step.maxSec && elapsed < total) return { index: last, step, remainingSec: total - elapsed, extra: true, complete: false };
  return { index: last, step, remainingSec: 0, extra: false, complete: true };
}

export function pauseRun(r: RunSession, now: number): RunSession {
  return r.pausedAt !== undefined || r.finishedAt !== undefined ? r : { ...r, pausedAt: now };
}

export function resumeRun(r: RunSession, now: number): RunSession {
  if (r.pausedAt === undefined) return r;
  const { pausedAt, ...rest } = r;
  return { ...rest, pausedMs: r.pausedMs + (now - pausedAt) };
}

/** Stops the clock; the time run is kept, capped at the run's maximum. */
export function finishRun(r: RunSession, now: number): RunSession {
  if (r.finishedAt !== undefined) return r;
  const running = r.pausedAt !== undefined ? resumeRun(r, r.pausedAt) : r;
  const stopAt = r.pausedAt ?? now;
  const duration = Math.min(elapsedSec({ ...running, finishedAt: stopAt }, stopAt), maxSec(r.steps));
  return { ...running, finishedAt: stopAt, durationSec: Math.round(duration) };
}

/** "Jog 2 of 6": which round of the repeated part the step is (the warm-up walk is not a round). */
export function roundOf(steps: RunStep[], index: number): { n: number; of: number } {
  const me = steps[index];
  const same = steps.map((s, i) => ({ s, i })).filter((x) => me && x.s.kind === me.kind && x.s.label === me.label && x.s.sec === me.sec);
  return { n: same.findIndex((x) => x.i === index) + 1, of: same.length };
}

/** "25 min", or "25-30 min" when the last part may go on longer. */
export function runMinutes(steps: RunStep[]): string {
  const a = Math.round(plannedSec(steps) / 60);
  const b = Math.round(maxSec(steps) / 60);
  return a === b ? `${a} min` : `${a}-${b} min`;
}

export function feelText(f: RunFeel | undefined): string {
  return f === 'easy' ? 'felt easy' : f === 'ok' ? 'felt OK' : f === 'hard' ? 'felt hard' : '';
}
