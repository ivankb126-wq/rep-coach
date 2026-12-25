// Training at home (spec 3j): the same A, B and C, with movements that have easier and harder versions.
// Data in data/home.json. Pure logic. Home workouts keep their own history and never touch the gym weights.
import homeJson from '../../data/home.json';
import { daysBetween, type ISODate } from './dates';
import { formatKg, lighterSets, restSecFor, type Step } from './engine';
import type { Program, Range, WorkoutKey } from './types';
import { longestGap, type LoggedSet, type SessionExercise, type WorkoutSession } from './workout';

export interface HomeKit {
  band: boolean;
  bar: boolean;
}

export interface HomeLevel {
  id: string;
  /** For set lists: "counter", "floor". */
  short: string;
  name: string;
  needs?: keyof HomeKit;
  perLeg?: boolean;
  /** Other rep range than the exercise. */
  reps?: Range;
  /** Weight in a backpack or in the hand. Without it the version only uses body weight. */
  load?: { kind: 'bag' | 'hand'; start: number; step: number; max: number };
  datasetId?: string;
  photoNote?: string;
  cue: string;
  steps: string[];
}

export interface HomeExercise {
  id: string;
  name: string;
  muscles: string[];
  region: 'upper' | 'lower';
  type: 'compound' | 'isolation';
  side: 'both' | 'oneArm';
  noFailure?: boolean;
  lastSetToFailure?: boolean;
  /** Hands carry body weight: show the note about the old fracture. */
  wrists?: boolean;
  reps: Range;
  restSec: number;
  /** Version to try first. */
  start: string;
  mistakes: string[];
  /** From easy to hard. */
  levels: HomeLevel[];
}

export interface HomeSlot {
  id: string;
  sets: number;
  /** Used when no version of the exercise can be done with what he has. */
  fallback?: string;
  /** One more set for the right arm, when that setting is on (after the learning workouts). */
  extraRight?: boolean;
}

export interface HomePlan {
  learn: { workouts: number; sets: number; rir: number; effort: string };
  build: { rir: number; effort: string };
  /** After this many workouts: more sets on the exercises with 3, like weeks 9-12 in the gym. Not in short workouts. */
  volume: { afterWorkouts: number; addSets: number };
  /** The first set decides. The later ones only need this share of the top reps. */
  laterSetsPercent: number;
  /** A first set at the top with 3 or more left: this much more weight, at least 2 steps. */
  easyJumpPercent: number;
  /** Sessions in a row at the top of the range before the next body weight version. */
  sessionsToStepUp: number;
  shortExercises: number;
  warmup: { minutes: number; moves: string[] };
  weights: string[];
  workouts: Record<WorkoutKey, HomeSlot[]>;
  exercises: HomeExercise[];
}

export const home = homeJson as unknown as HomePlan;

export const isHome = (s: { place?: 'home' }) => s.place === 'home';
export const homeKey = (id: string) => `home:${id}`;

export function homeExercise(id: string): HomeExercise | undefined {
  return home.exercises.find((e) => e.id === id);
}

function mustFind(id: string): HomeExercise {
  const ex = homeExercise(id);
  if (!ex) throw new Error(`Unknown home exercise ${id}`);
  return ex;
}

export function levelOf(ex: HomeExercise, id: string | undefined): HomeLevel {
  return ex.levels.find((l) => l.id === id) ?? (ex.levels.find((l) => l.id === ex.start) as HomeLevel);
}

export const levelsFor = (ex: HomeExercise, kit: HomeKit) => ex.levels.filter((l) => !l.needs || kit[l.needs]);
export const repsOf = (ex: HomeExercise, l: HomeLevel): Range => l.reps ?? ex.reps;

// ---------- The plan ----------

export interface HomeItem {
  ex: HomeExercise;
  sets: number;
  extraRight?: boolean;
}

export const homeDone = (sessions: WorkoutSession[]) => sessions.filter((s) => isHome(s) && s.finishedAt !== undefined);

/** The first workouts are for learning the moves: fewer sets, further from the limit. */
export function homeStage(sessions: WorkoutSession[]): { learning: boolean; rir: number; left: number; volume: boolean } {
  const n = homeDone(sessions).length;
  const learning = n < home.learn.workouts;
  return { learning, rir: learning ? home.learn.rir : home.build.rir, left: Math.max(0, home.learn.workouts - n), volume: n >= home.volume.afterWorkouts };
}

/** The exercises of a home workout. Short: only the first ones, which train the most muscle. */
export function homeItems(workout: WorkoutKey, kit: HomeKit, learning: boolean, short: boolean, volume = false): HomeItem[] {
  const more = volume && !short ? home.volume.addSets : 0;
  const seen = new Set<string>();
  const all = home.workouts[workout].flatMap((slot): HomeItem[] => {
    let ex = mustFind(slot.id);
    if (levelsFor(ex, kit).length === 0 && slot.fallback) ex = mustFind(slot.fallback);
    if (levelsFor(ex, kit).length === 0 || seen.has(ex.id)) return [];
    seen.add(ex.id);
    const sets = learning ? Math.min(home.learn.sets, slot.sets) : slot.sets === 3 ? 3 + more : slot.sets;
    return [{ ex, sets, ...(slot.extraRight ? { extraRight: true } : {}) }];
  });
  return short ? all.slice(0, home.shortExercises) : all;
}

/** Exercises, sets and minutes of a home workout, counted like the gym ones. */
export function summarizeHome(p: Program, items: HomeItem[], levels: Record<string, HomeLevel>, extraRight: boolean, lighter: boolean, learning: boolean): { exercises: number; hardSets: number; minutes: number } {
  const e = p.rules.estimate;
  let sec = home.warmup.minutes * 60;
  let hardSets = 0;
  items.forEach(({ ex, sets, extraRight: slotExtra }, i) => {
    const n = lighter ? lighterSets(p, sets) : sets;
    const sides = ex.side === 'oneArm' || levels[ex.id]?.perLeg ? 2 : 1;
    const extra = extraRight && slotExtra && !lighter && !learning ? 1 : 0;
    sec += e.setupSec + n * (e.workSec * sides + ex.restSec) + extra * (e.workSec + ex.restSec);
    // The very last rest is not needed.
    if (i === items.length - 1) sec -= ex.restSec;
    hardSets += n + extra;
  });
  return { exercises: items.length, hardSets, minutes: Math.round(sec / 60) };
}

// ---------- Where he is on each exercise ----------

/** A version and its weight. Body weight versions have 0 kg. */
export interface HomePos {
  level: string;
  kg: number;
}

export interface HomeSet extends HomePos {
  reps: number;
  rir: number;
}

export interface HomeEntry {
  date: ISODate;
  sets: HomeSet[];
  leftSets: HomeSet[];
  /** Reps in reserve asked for that day. */
  rir: number;
  easyFor?: 'break' | 'pain';
  returnTo?: HomePos;
  pain?: boolean;
}

const samePos = (a: HomePos, b: HomePos) => a.level === b.level && a.kg === b.kg;

function toSets(se: SessionExercise, left: boolean): HomeSet[] {
  return se.sets
    .filter((s) => s.kind === 'work' && (s.side === 'left') === left && s.reps !== undefined)
    .map((s) => ({ level: s.level ?? '', kg: s.weightKg ?? 0, reps: s.reps as number, rir: s.rir ?? 3 }));
}

export const homeSets = (se: SessionExercise) => toSets(se, false);

export function homeHistory(sessions: WorkoutSession[], exerciseId: string, beforeId?: string): HomeEntry[] {
  return homeDone(sessions)
    .filter((s) => s.id !== beforeId)
    .sort((a, b) => a.startedAt - b.startedAt)
    .flatMap((s) => {
      const se = s.exercises.find((e) => e.exerciseId === exerciseId);
      if (!se) return [];
      const sets = homeSets(se);
      return sets.length ? [entryOf(s, se, sets)] : [];
    });
}

function entryOf(s: WorkoutSession, se: SessionExercise, sets = homeSets(se)): HomeEntry {
  const h = se.home;
  return {
    date: s.date,
    sets,
    leftSets: toSets(se, true),
    rir: s.targetRir ?? home.build.rir,
    ...(h?.returnTo && (se.easyFor === 'break' || se.easyFor === 'pain') ? { easyFor: se.easyFor, returnTo: h.returnTo } : {}),
    ...(se.pain ? { pain: true } : {}),
  };
}

const index = (ex: HomeExercise, pos: HomePos) => ex.levels.findIndex((l) => l.id === pos.level);
/** Below zero: `a` is the easier one. */
const compare = (ex: HomeExercise, a: HomePos, b: HomePos) => index(ex, a) - index(ex, b) || a.kg - b.kg;

/** The weight to start a version with: what he used there last, else the light start. */
function kgFor(l: HomeLevel, history: HomeEntry[]): number {
  if (!l.load) return 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const hit = [...(history[i] as HomeEntry).sets].reverse().find((s) => s.level === l.id && s.kg > 0);
    if (hit) return hit.kg;
  }
  return l.load.start;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function harderPos(ex: HomeExercise, kit: HomeKit, pos: HomePos, history: HomeEntry[] = [], steps = 1): HomePos | null {
  const load = levelOf(ex, pos.level).load;
  if (load && pos.kg + load.step <= load.max + 1e-9) return { level: pos.level, kg: r2(Math.min(load.max, pos.kg + load.step * steps)) };
  const next = levelsFor(ex, kit).find((l) => ex.levels.indexOf(l) > index(ex, pos));
  return next ? { level: next.id, kg: kgFor(next, history) } : null;
}

export function easierPos(ex: HomeExercise, kit: HomeKit, pos: HomePos, history: HomeEntry[] = []): HomePos | null {
  const load = levelOf(ex, pos.level).load;
  if (load && pos.kg - load.step >= load.step - 1e-9) return { level: pos.level, kg: r2(pos.kg - load.step) };
  const before = levelsFor(ex, kit).filter((l) => ex.levels.indexOf(l) < index(ex, pos));
  const prev = before[before.length - 1];
  return prev ? { level: prev.id, kg: kgFor(prev, history) } : null;
}

/** Reps this set is worth at the effort asked for. */
const repsAt = (s: HomeSet, rir: number) => s.reps + Math.min(0, s.rir - rir);
/** While learning, one rep closer to the limit than asked is fine: guessing "3 left" takes practice. */
const tooHard = (ex: HomeExercise, s: HomeSet, rir: number) => s.reps < repsOf(ex, levelOf(ex, s.level)).min || repsAt(s, rir) + (rir >= home.learn.rir ? 1 : 0) < repsOf(ex, levelOf(ex, s.level)).min;

/** The first set at the top of the range with the effort asked for, the later ones close to it: fewer reps there is normal tiredness. */
function atTop(ex: HomeExercise, e: HomeEntry): boolean {
  const first = e.sets[0] as HomeSet;
  const { max } = repsOf(ex, levelOf(ex, first.level));
  return first.reps >= max && first.rir >= e.rir && e.sets.every((s) => samePos(s, first) && s.reps >= Math.floor((max * home.laterSetsPercent) / 100));
}

/** How many weight steps to go up after an easy set. Light starting weights would take weeks one step at a time. */
function easySteps(l: HomeLevel, kg: number): number {
  return l.load ? Math.max(2, Math.ceil((kg * home.easyJumpPercent) / 100 / l.load.step)) : 1;
}

/** This version was too hard in one of the last two sessions, so do not hurry back to it. */
const failedLately = (ex: HomeExercise, history: HomeEntry[], level: string) => history.slice(-2).some((e) => e.sets.some((s) => s.level === level && tooHard(ex, s, e.rir)));

export type HomeChange = 'new' | 'up' | 'down' | 'back' | 'same' | 'once-more' | 'top';

export interface HomeNext {
  pos: HomePos;
  change: HomeChange;
  /** Target reps per set. */
  reps: number[];
}

/** All versions when none can be done: the guide still shows an exercise that needs a band or bar. */
function usable(ex: HomeExercise, kit: HomeKit): HomeLevel[] {
  const can = levelsFor(ex, kit);
  return can.length ? can : ex.levels;
}

function startPos(ex: HomeExercise, kit: HomeKit): HomePos {
  const can = usable(ex, kit);
  const l = can.find((x) => x.id === ex.start) ?? (can[0] as HomeLevel);
  return { level: l.id, kg: l.load?.start ?? 0 };
}

/** What to do next time, from the last sessions of this exercise. */
export function planHome(ex: HomeExercise, kit: HomeKit, history: HomeEntry[], sets: number): HomeNext {
  const fresh = (pos: HomePos, change: HomeChange): HomeNext => ({ pos, change, reps: Array(sets).fill(repsOf(ex, levelOf(ex, pos.level)).min) });
  const last = history[history.length - 1];
  if (!last) return fresh(startPos(ex, kit), 'new');
  const first = last.sets[0] as HomeSet;
  const end = last.sets[last.sets.length - 1] as HomeSet;
  const at: HomePos = { level: end.level, kg: end.kg };

  // The band or bar is not there any more: the hardest version that is left below it, else the easiest one.
  const can = usable(ex, kit);
  if (!can.some((l) => l.id === at.level)) {
    const below = can.filter((l) => ex.levels.indexOf(l) < index(ex, at));
    const l = below[below.length - 1] ?? (can[0] as HomeLevel);
    return fresh({ level: l.id, kg: kgFor(l, history) }, 'down');
  }

  if (last.returnTo && !last.pain && !tooHard(ex, first, last.rir) && compare(ex, first, last.returnTo) < 0) {
    // After pain only one step back up at a time.
    const step = last.easyFor === 'pain' ? harderPos(ex, kit, first, history) : null;
    const to = step && compare(ex, step, last.returnTo) < 0 ? step : last.returnTo;
    if (can.some((l) => l.id === to.level)) return fresh({ level: to.level, kg: to.kg }, 'back');
  }

  if (atTop(ex, last)) {
    const easy = first.rir >= 3 && !last.easyFor && !last.pain;
    const up = harderPos(ex, kit, at, history, easy ? easySteps(levelOf(ex, at.level), at.kg) : 1);
    if (!up) return { pos: at, change: 'top', reps: Array(sets).fill(repsOf(ex, levelOf(ex, at.level)).max) };
    // A heavier bag is a small step. The next version is a big one, so it takes two good sessions, or a very easy one.
    const before = history[history.length - 2];
    const twice = home.sessionsToStepUp < 2 || (before !== undefined && samePos(before.sets[0] as HomeSet, first) && atTop(ex, before));
    if (up.level === at.level || twice || (easy && !failedLately(ex, history, up.level))) return fresh(up, 'up');
    return { pos: at, change: 'once-more', reps: Array(sets).fill(repsOf(ex, levelOf(ex, at.level)).max) };
  }

  // One set in the range is enough to stay: later sets are tired sets.
  if (last.sets.filter((s) => samePos(s, at)).every((s) => tooHard(ex, s, last.rir))) {
    const down = easierPos(ex, kit, at, history);
    if (down) return fresh(down, 'down');
  }

  const { min, max } = repsOf(ex, levelOf(ex, at.level));
  const reps = Array.from({ length: sets }, (_, i) => {
    const prev = last.sets[i] ?? end;
    return samePos(prev, at) ? Math.min(max, Math.max(min, prev.reps + 1)) : min;
  });
  return { pos: at, change: 'same', reps };
}

export interface HomeEasier {
  reason: 'break' | 'pain';
  pos: HomePos;
  returnTo: HomePos;
  days: number;
}

/** One step easier with half the sets: it hurt last time, or 2 weeks or more without any workout, at home or in the gym. */
export function homeEasier(p: Program, ex: HomeExercise, kit: HomeKit, sessions: WorkoutSession[], date: ISODate): HomeEasier | null {
  const h = homeHistory(sessions, ex.id);
  const last = h[h.length - 1];
  if (!last) return null;
  const days = longestGap(sessions, last.date, date);
  const first = last.sets[0] as HomeSet;
  const used: HomePos = { level: first.level, kg: first.kg };
  if (last.pain && levelsFor(ex, kit).some((l) => l.id === used.level)) {
    return { reason: 'pain', pos: easierPos(ex, kit, used, h) ?? used, returnTo: last.returnTo ?? used, days };
  }
  if (days < p.rules.break.days) return null;
  const plan = planHome(ex, kit, h, 1);
  // A step up he earned before the break can wait until he is back.
  const usual = plan.change === 'up' ? used : plan.pos;
  return { reason: 'break', pos: easierPos(ex, kit, usual, h) ?? usual, returnTo: usual, days };
}

// ---------- A session ----------

/** What a home exercise adds to a session exercise. */
export interface HomeState {
  start: HomePos;
  /** Target reps per set at the start. */
  reps: number[];
  change: HomeChange;
  returnTo?: HomePos;
  /** He picked another version himself, before this set. */
  pick?: { level: string; kg: number; at: number };
}

export interface HomeStartOptions {
  kit: HomeKit;
  short: boolean;
  lighter: boolean;
  extraRightArm: boolean;
  rest: { compound: number | null; isolation: number | null };
  sessions: WorkoutSession[];
}

export function newHomeSession(p: Program, workout: WorkoutKey, date: ISODate, week: number, o: HomeStartOptions, now: number, id: string): WorkoutSession {
  const stage = homeStage(o.sessions);
  const exercises = homeItems(workout, o.kit, stage.learning, o.short, stage.volume).map(({ ex, sets, extraRight }, i): SessionExercise => {
    const easy = homeEasier(p, ex, o.kit, o.sessions, date);
    const half = o.lighter || easy !== null;
    const n = half ? lighterSets(p, sets) : sets;
    const plan = planHome(ex, o.kit, homeHistory(o.sessions, ex.id), n);
    // A lighter week keeps the same version. The step up comes after it.
    const last = homeHistory(o.sessions, ex.id).pop();
    const hold = o.lighter && plan.change === 'up' && last ? (last.sets[0] as HomeSet) : null;
    const start = easy ? easy.pos : hold ? { level: hold.level, kg: hold.kg } : plan.pos;
    const min = repsOf(ex, levelOf(ex, start.level)).min;
    const steps: Step[] = i === 0 ? [{ kind: 'bike', minutes: home.warmup.minutes, home: true }] : [];
    for (let set = 1; set <= n; set++) {
      if (ex.side === 'oneArm') steps.push({ kind: 'work', set, of: n, side: 'right' }, { kind: 'work', set, of: n, side: 'left' });
      else steps.push({ kind: 'work', set, of: n });
    }
    if (extraRight && o.extraRightArm && !half && !stage.learning) steps.push({ kind: 'extraRight' });
    return {
      exerciseId: ex.id,
      key: homeKey(ex.id),
      kind: 'home',
      restSec: restSecFor(ex, o.rest),
      steps,
      sets: [],
      home: { start, reps: easy || hold ? Array(n).fill(min) : plan.reps, change: easy ? 'down' : hold ? 'same' : plan.change, ...(easy ? { returnTo: easy.returnTo } : {}) },
      ...(easy ? { easyFor: easy.reason } : {}),
    };
  });
  return { id, date, workout, week: Math.max(1, week), place: 'home', ...(o.short ? { short: true } : {}), targetRir: stage.rir, lighter: o.lighter, startedAt: now, current: 0, exercises };
}

/** The version and weight for the next working set. The first set on a version decides; after that it stays. */
export function currentPos(s: WorkoutSession, se: SessionExercise, kit: HomeKit, history: HomeEntry[]): { pos: HomePos; change: 'up' | 'down' | 'same' } {
  const h = se.home as HomeState;
  const ex = mustFind(se.exerciseId);
  const done = homeSets(se);
  if (h.pick && h.pick.at === done.length) return { pos: { level: h.pick.level, kg: h.pick.kg }, change: 'same' };
  const last = done[done.length - 1];
  if (!last) return { pos: h.start, change: 'same' };
  const at: HomePos = { level: last.level, kg: last.kg };
  const rir = s.targetRir ?? home.build.rir;
  if (done.findIndex((x) => samePos(x, last)) !== done.length - 1) return { pos: at, change: 'same' };
  if (tooHard(ex, last, rir)) {
    const down = easierPos(ex, kit, at, history);
    return down ? { pos: down, change: 'down' } : { pos: at, change: 'same' };
  }
  // An easy set gets more weight straight away. Another version straight away only while everything is new.
  const finding = (levelOf(ex, at.level).load !== undefined || history.length === 0 || rir >= home.learn.rir) && !se.easyFor && !s.lighter;
  const { max } = repsOf(ex, levelOf(ex, at.level));
  if (finding && last.reps >= max && last.rir >= 3) {
    const up = harderPos(ex, kit, at, history, easySteps(levelOf(ex, at.level), at.kg));
    if (up && !done.some((x) => compare(ex, x, up) >= 0) && (up.level === at.level || !failedLately(ex, history, up.level))) return { pos: up, change: 'up' };
  }
  return { pos: at, change: 'same' };
}

/** "5 kg", "on the counter": how a version is written in lists. */
export function posText(ex: HomeExercise, pos: HomePos): string {
  const l = levelOf(ex, pos.level);
  if (!l.load) return l.short;
  return ex.levels.length > 1 ? `${l.short}, ${formatKg(pos.kg)} kg` : `${formatKg(pos.kg)} kg`;
}

export function homeSetText(ex: HomeExercise, x: Pick<LoggedSet, 'level' | 'weightKg' | 'reps' | 'rir'>): string {
  const l = levelOf(ex, x.level);
  const reps = `${x.reps ?? 0} ${x.reps === 1 ? 'rep' : 'reps'}`;
  const what = l.load ? `${formatKg(x.weightKg ?? 0)} kg × ${x.reps ?? 0}` : reps;
  const rir = x.rir !== undefined ? ` · ${x.rir >= 3 ? '3+' : x.rir} left` : '';
  return `${ex.levels.length > 1 ? `${l.short}: ` : ''}${what}${rir}`;
}

export interface HomeSuggestion {
  ex: HomeExercise;
  level: HomeLevel;
  kg: number;
  reps: number;
  maxReps?: number;
  range: Range;
  target: string;
}

const lastOf = (se: SessionExercise, ok: (x: LoggedSet) => boolean) => [...se.sets].reverse().find(ok);

export function suggestHome(s: WorkoutSession, se: SessionExercise, step: Step, kit: HomeKit, history: HomeEntry[]): HomeSuggestion {
  const ex = mustFind(se.exerciseId);
  const h = se.home as HomeState;
  if (step.kind === 'work' && step.side === 'left') {
    const right = lastOf(se, (x) => x.kind === 'work' && x.side === 'right');
    const level = levelOf(ex, right?.level);
    const reps = right?.reps ?? repsOf(ex, level).min;
    return { ex, level, kg: right?.weightKg ?? 0, reps, maxReps: reps, range: repsOf(ex, level), target: `Match the right arm: ${reps} reps` };
  }
  if (step.kind === 'extraRight') {
    const right = lastOf(se, (x) => x.kind === 'work' && x.side === 'right');
    const level = levelOf(ex, right?.level);
    const range = repsOf(ex, level);
    return { ex, level, kg: right?.weightKg ?? 0, reps: right?.reps ?? range.min, range, target: `Extra set for the right arm only, ${range.min}-${range.max} reps.` };
  }
  const done = homeSets(se);
  const { pos, change } = currentPos(s, se, kit, history);
  const level = levelOf(ex, pos.level);
  const range = repsOf(ex, level);
  const rir = s.targetRir ?? home.build.rir;
  const planned = step.kind === 'work' && samePos(pos, h.start) ? h.reps[step.set - 1] : undefined;
  const prev = done[done.length - 1];
  const reps = planned ?? (prev && samePos(prev, pos) ? Math.min(range.max, Math.max(range.min, prev.reps)) : range.min);
  let extra = '';
  if (change === 'down') extra = ' An easier version, so you stay in the rep range.';
  else if (change === 'up') extra = ' That was easy, so this one is harder.';
  else if (done.length === 0 && !h.pick) {
    if (se.easyFor === 'pain') extra = ' Easier on purpose: it hurt last time.';
    else if (se.easyFor === 'break') extra = ' Easier on purpose: your first time back.';
    else if (h.change === 'new') extra = ' First time: if it is too hard or too easy, the next set changes.';
    else if (h.change === 'up') extra = ' One step harder than last time.';
    else if (h.change === 'down') extra = ' One step easier: last time was too hard.';
    else if (h.change === 'back') extra = ' Back up, after the easier day.';
    else if (h.change === 'once-more') extra = ' Do that once more and you move up.';
    else if (h.change === 'top') extra = ' This is the hardest version, so lower for 3-4 seconds on every rep.';
  }
  return { ex, level, kg: pos.kg, reps, range, target: `Target ${range.min}-${range.max} reps, about ${rir} left.${extra}` };
}

/** For the rest screen and the end of the workout: what the last set means. */
export function homeHint(s: WorkoutSession, se: SessionExercise, kit: HomeKit, history: HomeEntry[]): string | null {
  const ex = mustFind(se.exerciseId);
  const done = homeSets(se);
  if (done.length === 0) return null;
  const arm = ex.side === 'oneArm' ? ' with the right arm' : '';
  if (!se.steps.slice(se.sets.length).some((x) => x.kind === 'work')) {
    const plan = planHome(ex, kit, [...history, entryOf(s, se)], done.length);
    const what = posText(ex, plan.pos);
    const max = repsOf(ex, levelOf(ex, plan.pos.level)).max;
    if (plan.change === 'up') return `You reached the top of the range${arm}. Next time: ${what}.`;
    if (plan.change === 'once-more') return `You reached ${max} reps${arm}. Do that once more and you move up.`;
    if (plan.change === 'top') return 'You reached the top of the hardest version. Next time, lower for 3-4 seconds on every rep.';
    if (plan.change === 'down') return `That was hard. Next time: ${what}, and build up from there.`;
    if (plan.change === 'back') return `Next time: back up to ${what}.`;
    return `Next time: ${what} again. Aim for one more rep.`;
  }
  const { pos, change } = currentPos(s, se, kit, history);
  if (change === 'up') return `That looked easy. Next set: ${posText(ex, pos)}.`;
  if (change === 'down') return `Too hard today. Next set: ${posText(ex, pos)}.`;
  if (se.easyFor) return 'Easy on purpose today. Stay with this version.';
  const last = done[done.length - 1] as HomeSet;
  if (done.length > 1 && tooHard(ex, last, s.targetRir ?? home.build.rir)) return 'Fewer reps now is normal tiredness. Stay with this version.';
  const max = repsOf(ex, levelOf(ex, pos.level)).max;
  return `Good. Stay with ${posText(ex, pos)}. The goal over time is ${max} reps on the first set${arm}, and almost as many after that.`;
}

/** The workout to offer on a day without one: A the first time, then the one that is planned furthest away. */
export function nextHomeWorkout(sessions: WorkoutSession[], today: ISODate, plannedOn: (k: WorkoutKey) => ISODate | null): WorkoutKey {
  if (homeDone(sessions).length === 0) return 'A';
  const wait = (k: WorkoutKey) => {
    const d = plannedOn(k);
    return d ? daysBetween(today, d) : 99;
  };
  return (['A', 'B', 'C'] as const).reduce((best, k) => (wait(k) > wait(best) ? k : best));
}
