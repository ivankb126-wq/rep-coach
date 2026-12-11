import { describe, expect, it } from 'vitest';
import {
  checkForWeek,
  cleanDays,
  cleanMeasurements,
  dayTotals,
  kcalChangeFor,
  kcalTarget,
  latestCheck,
  measurementDue,
  pendingCheck,
  recovery,
  sevenDayAverage,
  weeklyAverages,
  type DayLogs,
} from '../src/lib/body';
import { addDays } from '../src/lib/dates';
import { program as p } from '../src/lib/program';
import { defaultSettings } from '../src/lib/settings';
import { weekDates } from '../src/lib/schedule';

const s = { ...defaultSettings(p, '2026-12-05') }; // week 1 starts Mon 7 Dec

/** A weigh-in every day of each week at the given weekly level (week 0 = the week before the start). */
function weighIns(levels: Record<number, number>): DayLogs {
  const days: DayLogs = {};
  for (const [w, kg] of Object.entries(levels)) for (const d of weekDates(s, Number(w))) days[d] = { weightKg: kg };
  return days;
}

describe('food', () => {
  it('adds up ticked meals and free entries', () => {
    expect(dayTotals(p, { meals: ['breakfast', 'dinner'], extras: [{ id: 'x', name: 'Milk', kcal: 130, proteinG: 7 }] })).toEqual({ kcal: 1780, proteinG: 97 });
    expect(dayTotals(p, undefined)).toEqual({ kcal: 0, proteinG: 0 });
    // The 4-meal template reaches the targets.
    expect(dayTotals(p, { meals: p.nutrition.meals.map((m) => m.id) })).toEqual({ kcal: 2800, proteinG: 155 });
  });

  it('target starts at 2,800 and follows the checks', () => {
    expect(kcalTarget(p, { kcalExtra: 0 })).toBe(2800);
    expect(kcalTarget(p, { kcalExtra: 200 })).toBe(3000);
  });
});

describe('body weight averages', () => {
  it('7-day average uses only days with a weigh-in', () => {
    const days: DayLogs = { '2026-12-07': { weightKg: 66 }, '2026-12-09': { weightKg: 67 }, '2026-12-20': { weightKg: 70 } };
    expect(sevenDayAverage(days, '2026-12-10')).toEqual({ avgKg: 66.5, count: 2 });
    expect(sevenDayAverage(days, '2026-12-19')).toBeNull();
  });

  it('weekly averages, with week 0 as the start week', () => {
    const days = { ...weighIns({ 0: 66.5, 1: 67.2 }), [addDays(s.startDate, 7)]: { weightKg: 67.3 }, [addDays(s.startDate, 8)]: { weightKg: 67.6 } };
    expect(weeklyAverages(p, s, days)).toEqual([
      { week: 0, avgKg: 66.5, count: 7 },
      { week: 1, avgKg: 67.2, count: 7 },
      { week: 2, avgKg: 67.45, count: 2 },
    ]);
  });
});

describe('2-week rule (spec 7)', () => {
  it('first check is after week 4 (week 1 water weight left out), then every 2 weeks', () => {
    const avgs = weeklyAverages(p, s, weighIns({ 1: 66, 2: 67, 3: 67.1, 4: 67.2, 5: 67.3, 6: 67.9 }));
    expect(checkForWeek(p, avgs, 2)).toBeNull();
    expect(checkForWeek(p, avgs, 3)).toBeNull();
    expect(checkForWeek(p, avgs, 4)).toMatchObject({ fromKg: 67, toKg: 67.2, ratePerWeek: 0.1, advice: 'more' });
    expect(checkForWeek(p, avgs, 6)).toMatchObject({ ratePerWeek: 0.35, advice: 'onTarget' });
  });

  it('under 0.15 a week: eat 200 more; 0.15-0.4: on target; over 0.4: cut 200', () => {
    const rate = (a: number, b: number) => checkForWeek(p, weeklyAverages(p, s, weighIns({ 2: a, 4: b })), 4);
    expect(rate(67, 67.28)?.advice).toBe('more'); // 0.14
    expect(rate(67, 67.3)?.advice).toBe('onTarget'); // 0.15
    expect(rate(67, 67.8)?.advice).toBe('onTarget'); // 0.4
    expect(rate(67, 67.84)?.advice).toBe('less'); // 0.42
    expect(rate(67, 66.8)?.advice).toBe('more'); // losing
    expect(kcalChangeFor('more')).toBe(200);
    expect(kcalChangeFor('less')).toBe(-200);
    expect(kcalChangeFor('onTarget')).toBe(0);
  });

  it('is shown in the two weeks after the checked week, until answered', () => {
    const days = weighIns({ 2: 67, 4: 67.1 });
    const week5 = weekDates(s, 5)[2] as string;
    const week6 = weekDates(s, 6)[0] as string;
    const week7 = weekDates(s, 7)[0] as string;
    expect(pendingCheck(p, s, days, weekDates(s, 4)[6] as string, [])).toBeNull(); // week 4 not over yet
    expect(pendingCheck(p, s, days, week5, [])?.week).toBe(4);
    expect(pendingCheck(p, s, days, week6, [])?.week).toBe(4);
    expect(pendingCheck(p, s, days, week5, [4])).toBeNull();
    expect(pendingCheck(p, s, days, week7, [])).toBeNull(); // week 6 has no weigh-ins
    expect(latestCheck(p, s, days, week7)?.week).toBe(4);
  });
});

describe('measurements and recovery', () => {
  it('measurements are due every 4 weeks', () => {
    expect(measurementDue([], '2026-12-07')).toBe(true);
    const m = [{ id: 'a', date: '2026-12-07', photos: [] }];
    expect(measurementDue(m, '2027-01-03')).toBe(false);
    expect(measurementDue(m, '2027-01-04')).toBe(true);
  });

  it('creatine days and average sleep', () => {
    const days: DayLogs = { '2026-12-07': { creatine: true, sleepH: 7 }, '2026-12-08': { sleepH: 8 }, '2026-12-09': { creatine: true } };
    expect(recovery(days, weekDates(s, 1))).toEqual({ creatineDays: 2, sleepAvg: 7.5, sleepNights: 2 });
  });

  it('cleans stored or imported logs', () => {
    expect(cleanDays({ '2026-12-07': { weightKg: 500, creatine: 'yes', sleepH: 7, meals: ['lunch', 3] }, bad: {} })).toEqual({ '2026-12-07': { sleepH: 7, meals: ['lunch'] } });
    expect(cleanMeasurements([{ id: 'b', date: '2026-12-09', waistCm: 80, photos: ['data:image/jpeg;base64,x', 'http://x'] }, { id: 1 }])).toEqual([
      { id: 'b', date: '2026-12-09', waistCm: 80, photos: ['data:image/jpeg;base64,x'] },
    ]);
  });
});
