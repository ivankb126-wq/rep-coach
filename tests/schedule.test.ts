import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, formatLong, formatRange, mondayOf, nextMonday, weekdayIndex } from '../src/lib/dates';
import { program as p } from '../src/lib/program';
import {
  defaultTemplate,
  moveSession,
  programEnd,
  programProgress,
  resetWeek,
  runIndexInWeek,
  sessionsOn,
  templateWarnings,
  warningsFor,
  weekDates,
  weekHasMoves,
  weekNumber,
  type PlanSettings,
} from '../src/lib/schedule';
import { cleanSettings, defaultSettings, parseKgList } from '../src/lib/settings';

const START = '2026-12-07'; // a Monday
const base = (): PlanSettings => ({ startDate: START, weekTemplate: defaultTemplate(p), overrides: {} });

describe('dates', () => {
  it('knows weekdays and Mondays', () => {
    expect(weekdayIndex('2026-12-07')).toBe(0);
    expect(weekdayIndex('2026-12-13')).toBe(6);
    expect(mondayOf('2026-12-10')).toBe('2026-12-07');
    expect(nextMonday('2026-12-05')).toBe('2026-12-07');
    expect(nextMonday('2026-12-07')).toBe('2026-12-07');
  });

  it('counts days across month, year and daylight-saving changes', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(daysBetween('2027-03-22', '2027-04-05')).toBe(14); // spans the March clock change
    expect(addDays('2027-03-27', 1)).toBe('2027-03-28');
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29');
  });

  it('formats dates for the UI', () => {
    expect(formatLong('2026-12-07')).toBe('Monday 7 Dec');
    expect(formatRange('2026-12-07', '2026-12-13')).toBe('7-13 Dec');
    expect(formatRange('2026-12-28', '2027-01-03')).toBe('28 Dec - 3 Jan');
  });
});

describe('weeks and schedule', () => {
  it('uses the program schedule: Mon A, Tue run, Wed B, Thu rest, Fri C, Sat run, Sun rest', () => {
    const s = base();
    expect(weekDates(s, 1).map((d) => sessionsOn(s, d))).toEqual([['A'], ['run'], ['B'], [], ['C'], ['run'], []]);
  });

  it('numbers program weeks from the start date', () => {
    const s = base();
    expect(weekNumber(s, '2026-12-06')).toBe(0);
    expect(weekNumber(s, START)).toBe(1);
    expect(weekNumber(s, '2026-12-13')).toBe(1);
    expect(weekNumber(s, '2026-12-14')).toBe(2);
    expect(programEnd(p, s)).toBe('2027-02-28');
    expect(weekNumber(s, '2027-02-28')).toBe(12);
    expect(weekNumber(s, '2027-03-01')).toBe(13);
  });

  it('reports program progress', () => {
    const s = base();
    expect(programProgress(p, s, '2026-12-01')).toBe(0);
    expect(programProgress(p, s, START)).toBeCloseTo(1 / 84);
    expect(programProgress(p, s, '2027-02-28')).toBe(1);
  });

  it('moves a session to a rest day for one week only', () => {
    const s = moveSession(base(), START, 'A', '2026-12-10', 'move'); // Mon A -> Thu
    expect(sessionsOn(s, START)).toEqual([]);
    expect(sessionsOn(s, '2026-12-10')).toEqual(['A']);
    expect(sessionsOn(s, '2026-12-14')).toEqual(['A']); // next Monday unchanged
    expect(weekHasMoves(s, 1)).toBe(true);
    expect(weekHasMoves(s, 2)).toBe(false);
  });

  it('swaps two days', () => {
    const s = moveSession(base(), '2026-12-09', 'B', '2026-12-08', 'swap'); // Wed B <-> Tue run
    expect(sessionsOn(s, '2026-12-08')).toEqual(['B']);
    expect(sessionsOn(s, '2026-12-09')).toEqual(['run']);
  });

  it('adding a run to a gym day puts the gym first and warns to lift first', () => {
    const s = moveSession(base(), '2026-12-08', 'run', START, 'move');
    expect(sessionsOn(s, START)).toEqual(['A', 'run']);
    const w = warningsFor(s, weekDates(s, 1));
    expect(w.map((x) => x.kind)).toContain('runOnGymDay');
  });

  it('moving back to the usual day clears the override', () => {
    let s = moveSession(base(), START, 'A', '2026-12-10', 'move');
    s = moveSession(s, '2026-12-10', 'A', START, 'move');
    expect(s.overrides).toEqual({});
  });

  it('reset week removes that week’s moves', () => {
    let s = moveSession(base(), START, 'A', '2026-12-10', 'move');
    s = moveSession(s, '2026-12-14', 'A', '2026-12-15', 'swap');
    s = resetWeek(s, 1);
    expect(weekHasMoves(s, 1)).toBe(false);
    expect(weekHasMoves(s, 2)).toBe(true);
  });

  it('warns (does not block) about gym on back-to-back days', () => {
    const s = moveSession(base(), '2026-12-09', 'B', '2026-12-08', 'swap'); // Mon A, Tue B
    const w = warningsFor(s, weekDates(s, 1));
    expect(w).toHaveLength(1);
    expect(w[0]?.kind).toBe('gymBackToBack');
    expect(w[0]?.date).toBe('2026-12-08');
    expect(warningsFor(base(), weekDates(base(), 1))).toEqual([]);
  });

  it('warns about two gym workouts on one day', () => {
    const s = moveSession(base(), '2026-12-09', 'B', START, 'move');
    expect(warningsFor(s, weekDates(s, 1)).map((x) => x.kind)).toContain('twoGymSameDay');
  });

  it('checks the weekly template, including Sunday to Monday', () => {
    expect(templateWarnings(defaultTemplate(p))).toEqual([]);
    const t = defaultTemplate(p);
    t[6] = ['C']; // Sunday C, then Monday A
    t[4] = [];
    expect(templateWarnings(t)).toEqual(['Gym on back-to-back days (Sunday and Monday). Leave a day between gym sessions if you can.']);
  });

  it('finds the last run of the week (for the optional faster run)', () => {
    const s = base();
    expect(runIndexInWeek(s, '2026-12-08')).toEqual({ index: 0, count: 2 });
    expect(runIndexInWeek(s, '2026-12-12')).toEqual({ index: 1, count: 2 });
  });
});

describe('settings', () => {
  it('reads a typed list of weights', () => {
    expect(parseKgList('2, 4 6,12.5 ;  4, abc, -3')).toEqual([2, 4, 6, 12.5]);
    expect(parseKgList('')).toEqual([]);
  });

  it('defaults to the next Monday and the program schedule', () => {
    const s = defaultSettings(p, '2026-12-05');
    expect(s.startDate).toBe('2026-12-07');
    expect(s.extraRightArmSet).toBe(true);
    expect(s.weekTemplate).toEqual(defaultTemplate(p));
  });

  it('repairs broken stored settings and snaps the start to a Monday', () => {
    const s = cleanSettings(p, {
      startDate: '2026-12-10',
      weekTemplate: [['A']],
      overrides: { '2026-12-08': ['B'], nonsense: ['A'], '2026-12-09': ['X'] },
      extraRightArmSet: false,
    });
    expect(s.startDate).toBe('2026-12-07');
    expect(s.weekTemplate).toEqual(defaultTemplate(p));
    expect(s.overrides).toEqual({ '2026-12-08': ['B'] });
    expect(s.extraRightArmSet).toBe(false);
  });

  it('uses Deep Sea colours by default, also for settings saved before the colour choice existed', () => {
    expect(defaultSettings(p).colorTheme).toBe('deep');
    expect(cleanSettings(p, { startDate: START, theme: 'bloom' }).colorTheme).toBe('deep');
    expect(cleanSettings(p, { colorTheme: 'bloom' }).colorTheme).toBe('bloom');
    expect(cleanSettings(p, { colorTheme: 'pink' }).colorTheme).toBe('deep');
  });
});
