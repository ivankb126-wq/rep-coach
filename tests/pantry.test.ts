import { describe, expect, it } from 'vitest';
import { dayTotals, type DayLog } from '../src/lib/body';
import { cleanRecipes, fitRecipes, isEaten, mergeWeek, parseWeek, pantryReminder, plannedFor, searchRecipes, targetsText, togglePlanned, weekProblem, type PlannedMeal } from '../src/lib/pantry';
import { program as p } from '../src/lib/program';

const meal = (date: string, slot: PlannedMeal['slot'], title = 'Sarma', kcal = 900, proteinG = 45): PlannedMeal => ({ date, slot, id: title.toLowerCase(), title, kcal, proteinG });
const copied = (meals: unknown[], start = '2026-12-28') => `My Pantry Planner week. Open Rep Coach.\n${JSON.stringify({ app: 'pantry-planner', kind: 'week', v: 1, start, meals })}`;

describe('week pasted from Pantry Planner', () => {
  it('reads the text it copies', () => {
    const w = parseWeek(copied([{ date: '2026-12-28', slot: 'dinner', id: 'sarma', title: 'Sarma + Soup', kcal: 900, protein: 45 }]));
    expect(w).toEqual({ start: '2026-12-28', meals: [{ date: '2026-12-28', slot: 'dinner', id: 'sarma', title: 'Sarma + Soup', kcal: 900, proteinG: 45 }] });
  });
  it('refuses other text, and drops broken meals', () => {
    expect(parseWeek('')).toBeNull();
    expect(parseWeek('hello {there}')).toBeNull();
    expect(parseWeek(targetsText(2800, 120))).toBeNull();
    expect(parseWeek(copied([]))).toBeNull();
    expect(parseWeek(copied([{ date: 'x', slot: 'dinner', id: 'a', title: 'A', kcal: 1, protein: 1 }, { date: '2026-12-28', slot: 'brunch', id: 'a', title: 'A', kcal: 1, protein: 1 }, { date: '2026-12-28', slot: 'lunch', id: 'a', title: 'A', kcal: -5, protein: 1 }]))).toBeNull();
  });
  it('a new week replaces its own days and keeps earlier ones', () => {
    const old = [meal('2026-12-27', 'lunch'), meal('2026-12-28', 'lunch'), meal('2026-12-29', 'dinner')];
    const merged = mergeWeek(old, { start: '2026-12-28', meals: [meal('2026-12-28', 'dinner', 'Curry')] });
    expect(merged.map((m) => `${m.date} ${m.slot} ${m.title}`)).toEqual(['2026-12-27 lunch Sarma', '2026-12-28 dinner Curry']);
  });
});

describe('old weeks and reminders', () => {
  const week = (from: string, to: string) => ({ start: from, meals: [meal(from, 'lunch'), meal(to, 'dinner')] });
  it('spots a week that is over, or older than the one here', () => {
    const have = [meal('2027-01-10', 'dinner')];
    expect(weekProblem(week('2026-12-28', '2027-01-03'), have, '2027-01-05')).toBe('over');
    expect(weekProblem(week('2027-01-02', '2027-01-08'), have, '2027-01-05')).toBe('older');
    expect(weekProblem(week('2027-01-04', '2027-01-10'), have, '2027-01-05')).toBeNull();
    expect(weekProblem(week('2027-01-05', '2027-01-11'), have, '2027-01-05')).toBeNull();
  });
  it('reminds of a new target and of a finished week, only when the link is used', () => {
    const have = [meal('2027-01-10', 'dinner')];
    expect(pantryReminder(null, 3000, [], '2027-01-11')).toBeNull();
    expect(pantryReminder(2800, 3000, have, '2027-01-05')).toEqual({ kind: 'target', sent: 2800 });
    expect(pantryReminder(3000, 3000, have, '2027-01-10')).toBeNull();
    expect(pantryReminder(3000, 3000, have, '2027-01-11')).toEqual({ kind: 'ended', date: '2027-01-10' });
  });
});

describe('ticking planned meals', () => {
  const m = meal('2026-12-28', 'dinner');
  it('counts once, and unticking takes it away', () => {
    const on = togglePlanned({ creatine: true }, m);
    expect(isEaten(on, m)).toBe(true);
    expect(dayTotals(p, on)).toEqual({ kcal: 900, proteinG: 45 });
    expect(togglePlanned(on, m)).toEqual({ creatine: true });
  });
  it('the program meal already ticked stays, instead of counting twice', () => {
    const log: DayLog = { meals: ['dinner'] };
    expect(plannedFor([m], '2026-12-28', log)).toEqual([]);
    expect(plannedFor([m], '2026-12-28', {})).toEqual([m]);
  });
  it('an eaten lunch stays when a new plan has another one', () => {
    const lunch = meal('2026-12-28', 'lunch', 'Pasta', 700, 30);
    const log = togglePlanned({}, lunch);
    const newer = [meal('2026-12-28', 'lunch', 'Soup'), m];
    expect(plannedFor(newer, '2026-12-28', log)).toEqual([lunch, m]);
    expect(plannedFor(newer, '2026-12-28', {}).map((x) => x.title)).toEqual(['Soup', 'Sarma']);
  });
  it('shows the day in eating order', () => {
    const all = [meal('2026-12-28', 'dinner'), meal('2026-12-28', 'breakfast'), meal('2026-12-29', 'lunch'), meal('2026-12-28', 'snack')];
    expect(plannedFor(all, '2026-12-28', {}).map((x) => x.slot)).toEqual(['breakfast', 'snack', 'dinner']);
  });
});

describe('Pantry Planner recipes', () => {
  const list = cleanRecipes({
    v: 1,
    meals: [
      { id: 'a', title: 'Ćevapi in lepinja', types: ['lunch'], kcal: 800, protein: 45 },
      { id: 'b', title: 'Skyr bowl', types: ['snack'], kcal: 300, protein: 25 },
      { id: 'c', title: 'Green salad', types: ['side'], kcal: 150, protein: 30 },
      { id: 'd', title: 'Oat cookies', types: ['snack'], kcal: 200, protein: 4 },
      { id: 'e', title: 5, kcal: 1, protein: 1 },
    ],
  });
  it('searches without needing the Croatian letters', () => {
    expect(list).toHaveLength(4);
    expect(searchRecipes(list, 'cevap').map((r) => r.id)).toEqual(['a']);
    expect(searchRecipes(list, 'alad')).toEqual([]);
  });
  it('suggests what fits in the day, most protein first', () => {
    expect(fitRecipes(list, { kcal: 900, proteinG: 50 }).map((r) => r.id)).toEqual(['a', 'b', 'd']);
    expect(fitRecipes(list, { kcal: 320, proteinG: 50 }).map((r) => r.id)).toEqual(['b', 'd']);
    expect(fitRecipes(list, { kcal: 0, proteinG: 50 })).toEqual([]);
  });
});
