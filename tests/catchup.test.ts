import { describe, expect, it } from 'vitest';
import { historyRows } from '../src/pages/HistoryPage';
import { DEFAULT_GYM } from '../src/lib/engine';
import { program as p } from '../src/lib/program';
import type { RunSession } from '../src/lib/run';
import { changeTemplate, moveSession, sessionsOn, templateStartsOn } from '../src/lib/schedule';
import { cleanSettings, defaultSettings } from '../src/lib/settings';
import { dayStatus, missedWorkout } from '../src/lib/status';
import type { SessionKey, WorkoutKey } from '../src/lib/types';
import { currentStep, elapsedText, moveWarmup, newSession, type WorkoutSession } from '../src/lib/workout';

// Monday 7 Dec 2026 is the start: A Monday, run Tuesday, B Wednesday, C Friday, run Saturday.
const s0 = { ...defaultSettings(p, '2026-12-01'), startDate: '2026-12-07' };
const opts = { extraRightArm: true, lighter: false, gym: DEFAULT_GYM, rest: { compound: null, isolation: null } };
const done = (workout: WorkoutKey, date: string): WorkoutSession => ({ ...newSession(p, workout, date, 1, opts, Date.parse(date), `${workout}${date}`), finishedAt: Date.parse(date) + 1 });
const tueThuSat: SessionKey[][] = [[], ['A'], ['run'], ['B'], [], ['C'], ['run']];

describe('changing the weekly days', () => {
  it('leaves the past as it was', () => {
    const sessions = [done('A', '2026-12-07'), done('B', '2026-12-09')];
    const s = changeTemplate(s0, tueThuSat, '2026-12-14', false);
    expect(sessionsOn(s, '2026-12-07')).toEqual(['A']);
    expect(dayStatus(s, sessions, '2026-12-09', '2026-12-14')).toBe('done');
    expect(sessionsOn(s, '2026-12-14')).toEqual([]);
    expect(sessionsOn(s, '2026-12-15')).toEqual(['A']);
    expect(templateStartsOn(s, '2026-12-14')).toBeNull();
  });
  it('starts next Monday when he already trained this week', () => {
    const s = changeTemplate(s0, tueThuSat, '2026-12-14', true);
    expect(sessionsOn(s, '2026-12-16')).toEqual(['B']);
    expect(sessionsOn(s, '2026-12-22')).toEqual(['A']);
    expect(templateStartsOn(s, '2026-12-14')).toBe('2026-12-21');
  });
  it('several taps in a row are one change', () => {
    const half = s0.weekTemplate.map((d, i) => (i === 0 ? [] : d)) as SessionKey[][];
    const s = changeTemplate(changeTemplate(s0, half, '2026-12-16', false), tueThuSat, '2026-12-16', false);
    expect(s.pastTemplates).toHaveLength(1);
    expect(sessionsOn(s, '2026-12-14')).toEqual(['A']);
    expect(sessionsOn(s, '2026-12-22')).toEqual(['A']);
  });
  it('before the start there is no past to keep', () => {
    expect(changeTemplate(s0, tueThuSat, '2026-12-05', false).pastTemplates).toEqual([]);
  });
  it('is kept in a backup, and broken data is dropped', () => {
    const s = changeTemplate(s0, tueThuSat, '2026-12-16', false);
    expect(cleanSettings(p, JSON.parse(JSON.stringify(s))).pastTemplates).toEqual(s.pastTemplates);
    expect(cleanSettings(p, { ...s0, pastTemplates: [{ before: 'x' }, null], exerciseNotes: { a: ' seat 4 ', b: 5 } })).toMatchObject({ pastTemplates: [], exerciseNotes: { a: 'seat 4' } });
  });
});

describe('a missed workout', () => {
  it('is offered on the next free day', () => {
    expect(missedWorkout(p, s0, [], '2026-12-08')).toEqual({ date: '2026-12-07', workout: 'A', nextTo: 'tomorrow' });
    expect(missedWorkout(p, s0, [], '2026-12-09')).toBeNull(); // Workout B is today
    expect(missedWorkout(p, s0, [done('A', '2026-12-07'), done('B', '2026-12-09')], '2026-12-13')).toEqual({ date: '2026-12-11', workout: 'C', nextTo: 'tomorrow' });
  });
  it('is not offered once it is done, moved or left out', () => {
    expect(missedWorkout(p, s0, [done('A', '2026-12-08')], '2026-12-10')?.workout).toBe('B');
    expect(missedWorkout(p, { ...s0, missedSkipped: ['2026-12-07:A'] }, [], '2026-12-08')).toBeNull();
    const moved = moveSession(s0, '2026-12-07', 'A', '2026-12-08', 'move');
    expect(sessionsOn(moved, '2026-12-08')).toEqual(['A', 'run']);
    expect(dayStatus(moved, [], '2026-12-07', '2026-12-08')).toBeUndefined();
    expect(missedWorkout(p, moved, [], '2026-12-08')).toBeNull();
  });
  it('can come from last week, but not once the same workout is due again', () => {
    expect(missedWorkout(p, s0, [done('A', '2026-12-07'), done('B', '2026-12-09'), done('A', '2026-12-14')], '2026-12-15')).toMatchObject({ date: '2026-12-11', workout: 'C' });
    expect(missedWorkout(p, s0, [], '2026-12-15')?.workout).not.toBe('B');
  });
});

describe('the warm-up goes with the first exercise', () => {
  const kinds = (s: WorkoutSession, i: number) => s.exercises[i]?.steps.map((x) => x.kind);
  it('moves when the order changes, with a bike already done', () => {
    const s = newSession(p, 'B', '2026-12-09', 1, opts, 0, 'w');
    const before = kinds(s, 1)?.length ?? 0;
    s.exercises[0]?.sets.push({ kind: 'bike', at: 1 });
    moveWarmup(s, 1);
    expect(kinds(s, 0)?.every((k) => k === 'work')).toBe(true);
    expect(kinds(s, 1)?.slice(0, 3)).toEqual(['bike', 'warmup', 'warmup']);
    expect(kinds(s, 1)).toHaveLength(before + 3);
    expect(currentStep(s.exercises[1]!)?.kind).toBe('warmup');
    expect(s.exercises[0]?.sets).toEqual([]);
  });
  it('stays once real sets are logged', () => {
    const s = newSession(p, 'B', '2026-12-09', 1, opts, 0, 'w');
    s.exercises[0]?.sets.push({ kind: 'bike', at: 1 }, { kind: 'warmup', at: 2, weightKg: 20, reps: 10 });
    moveWarmup(s, 1);
    expect(kinds(s, 0)?.[0]).toBe('bike');
  });
});

describe('past workouts', () => {
  it('lists finished workouts and runs, newest first', () => {
    const run = { id: 'r', date: '2026-12-08', startedAt: Date.parse('2026-12-08'), finishedAt: 1 } as RunSession;
    const open = newSession(p, 'C', '2026-12-11', 1, opts, Date.parse('2026-12-11'), 'open');
    expect(historyRows([done('A', '2026-12-07'), open, done('B', '2026-12-09')], [run]).map((r) => r.workout?.workout ?? 'run')).toEqual(['B', 'run', 'A']);
  });
  it('shows a sensible time', () => {
    expect(elapsedText(52 * 60_000 + 10_000)).toBe('52:10');
    expect(elapsedText(65 * 60_000)).toBe('1 h 05 min');
    expect(elapsedText(48 * 3_600_000)).toBe('over 5 h');
  });
});
