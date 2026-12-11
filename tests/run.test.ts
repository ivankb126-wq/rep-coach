import { describe, expect, it } from 'vitest';
import { program as p } from '../src/lib/program';
import {
  elapsedSec,
  finishRun,
  maxSec,
  pauseRun,
  plannedRun,
  plannedSec,
  resumeRun,
  roundOf,
  runChoices,
  runPosition,
  twoHardInARow,
  type RunSession,
} from '../src/lib/run';

const T0 = Date.parse('2026-12-08T07:00:00Z');

function session(week: number, choice: Parameters<typeof plannedRun>[2] = 'plan'): RunSession {
  const r = plannedRun(p, week, choice);
  return { id: 'r', date: '2026-12-08', week, choice: r.choice, summary: r.summary, steps: r.steps, startedAt: T0, pausedMs: 0 };
}

describe('planned runs', () => {
  it('matches the program: 25, 30, 31 and 30-35 minutes', () => {
    expect(plannedSec(plannedRun(p, 2, 'plan').steps) / 60).toBe(25);
    expect(plannedSec(plannedRun(p, 5, 'plan').steps) / 60).toBe(30);
    expect(plannedSec(plannedRun(p, 8, 'plan').steps) / 60).toBe(31);
    const w10 = plannedRun(p, 10, 'plan').steps;
    expect(plannedSec(w10) / 60).toBe(30);
    expect(maxSec(w10) / 60).toBe(35);
  });

  it('weeks 1-3: brisk walk, 6 rounds of jog 2 + walk 1, walk 2', () => {
    const steps = plannedRun(p, 1, 'plan').steps;
    expect(steps).toHaveLength(14);
    expect(steps.map((s) => s.kind).join(' ')).toBe('walk jog walk jog walk jog walk jog walk jog walk jog walk walk');
  });

  it('easier means the previous block, and there is none before week 4', () => {
    expect(plannedRun(p, 5, 'easier').summary).toBe(plannedRun(p, 2, 'plan').summary);
    expect(plannedRun(p, 2, 'easier').choice).toBe('plan');
  });

  it('offers faster intervals only on the last run of the week from week 10, and easier only when suggested', () => {
    expect(runChoices(p, 10, true, false)).toEqual(['plan', 'faster', 'bike']);
    expect(runChoices(p, 10, false, false)).toEqual(['plan', 'bike']);
    expect(runChoices(p, 5, true, false)).toEqual(['plan', 'bike']);
    expect(runChoices(p, 5, false, true)).toEqual(['plan', 'easier', 'bike']);
    expect(runChoices(p, 2, false, true)).toEqual(['plan', 'bike']);
    expect(plannedRun(p, 10, 'faster').steps.filter((s) => s.kind === 'fast')).toHaveLength(6);
    expect(plannedRun(p, 3, 'bike').steps).toEqual([{ kind: 'bike', label: 'Easy bike', sec: 1800 }]);
  });
});

describe('run timer', () => {
  it('finds the step from the time run', () => {
    const steps = plannedRun(p, 1, 'plan').steps;
    expect(runPosition(steps, 0)).toMatchObject({ index: 0, remainingSec: 300 });
    expect(runPosition(steps, 299.5).index).toBe(0);
    expect(runPosition(steps, 300)).toMatchObject({ index: 1, remainingSec: 120 });
    expect(runPosition(steps, 300 + 150)).toMatchObject({ index: 2, remainingSec: 30 });
    expect(runPosition(steps, 25 * 60)).toMatchObject({ complete: true, index: 13 });
  });

  it('lets the last jog of weeks 10-12 go on up to 30 minutes', () => {
    const steps = plannedRun(p, 11, 'plan').steps;
    expect(runPosition(steps, 29 * 60)).toMatchObject({ index: 1, extra: false, remainingSec: 60 });
    expect(runPosition(steps, 31 * 60)).toMatchObject({ index: 1, extra: true, remainingSec: 4 * 60 });
    expect(runPosition(steps, 35 * 60).complete).toBe(true);
  });

  it('counts rounds of the same kind', () => {
    const steps = plannedRun(p, 1, 'plan').steps;
    expect(roundOf(steps, 1)).toEqual({ n: 1, of: 6 });
    expect(roundOf(steps, 11)).toEqual({ n: 6, of: 6 });
    expect(roundOf(steps, 2)).toEqual({ n: 1, of: 6 }); // 1 min walks only
    expect(roundOf(steps, 0)).toEqual({ n: 1, of: 1 }); // brisk walk
    expect(roundOf(steps, 13)).toEqual({ n: 1, of: 1 }); // 2 min walk at the end
  });

  it('leaves paused time out, from timestamps only', () => {
    let r = session(1);
    expect(elapsedSec(r, T0 + 60_000)).toBe(60);
    r = pauseRun(r, T0 + 60_000);
    expect(elapsedSec(r, T0 + 600_000)).toBe(60); // still 60 while paused
    r = resumeRun(r, T0 + 120_000);
    expect(r.pausedAt).toBeUndefined();
    expect(elapsedSec(r, T0 + 180_000)).toBe(120);
  });

  it('finishing keeps the time run, even when paused, capped at the maximum', () => {
    let r = pauseRun(session(1), T0 + 600_000);
    r = finishRun(r, T0 + 900_000);
    expect(r.durationSec).toBe(600);
    expect(r.finishedAt).toBe(T0 + 600_000);
    const long = finishRun(session(1), T0 + 40 * 60_000);
    expect(long.durationSec).toBe(25 * 60);
  });
});

describe('feel', () => {
  const done = (feel: RunSession['feel'], at: number, choice: RunSession['choice'] = 'plan'): RunSession => ({ ...session(5), id: String(at), choice, startedAt: at, finishedAt: at + 1, feel });

  it('two hard runs in a row suggest the easier block; a bike swap does not count', () => {
    expect(twoHardInARow([done('hard', 1), done('hard', 2)])).toBe(true);
    expect(twoHardInARow([done('hard', 1), done('ok', 2)])).toBe(false);
    expect(twoHardInARow([done('hard', 1), done('easy', 2, 'bike'), done('hard', 3)])).toBe(true);
    expect(twoHardInARow([done('hard', 1)])).toBe(false);
  });
});
