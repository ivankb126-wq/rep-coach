// Changes to the workout on screen. Each one copies the session, changes it and saves it, so the
// app shows the right state straight away when reopened (spec 1).
import { addRest, buildSteps, historyKey, loadKind, startRest, type Step } from './engine';
import { guideFor } from './guides';
import { easierPos, harderPos, homeExercise, homeHint, homeHistory, levelOf, newHomeSession, suggestHome, type HomePos, type HomeSuggestion } from './home';
import { program as p } from './program';
import { activeSession, getSessions, newId, saveSession, deleteSession } from './sessions';
import type { AppSettings } from './settings';
import type { ISODate } from './dates';
import { trainingOn, weekNumber } from './schedule';
import type { Range, WorkoutKey } from './types';
import { SIP_ML } from './water';
import { currentStep, easierFor, halfSets, historyFor, isExerciseDone, newSession, nextOpenExercise, moveWarmup, restAfterLogging, type LoggedSet, type SuggestContext, type WorkoutSession } from './workout';
import { exerciseById, isGymExercise, progressionHint, suggestFor, swapHistoryKey, type SessionExercise, type StepSuggestion } from './workout';

function copy(s: WorkoutSession): WorkoutSession {
  return structuredClone(s);
}

export function goToWorkout() {
  location.hash = '#/workout';
}

/** Start (or continue) a workout, at home or in the gym as set for that day. Returns false if another workout is still open. */
export function startWorkout(workout: WorkoutKey, date: ISODate, settings: AppSettings): boolean {
  const open = activeSession();
  if (open) {
    if (open.workout === workout && open.date === date) {
      goToWorkout();
      return true;
    }
    return false;
  }
  const calendarWeek = weekNumber(settings, date);
  const training = trainingOn(settings, date);
  const shared = {
    extraRightArm: settings.extraRightArmSet,
    lighter: settings.lighterWeeks.includes(calendarWeek),
    rest: { compound: settings.restCompoundSec, isolation: settings.restIsolationSec },
    sessions: getSessions(),
  };
  saveSession(
    training.place === 'home'
      ? newHomeSession(p, workout, date, calendarWeek, { ...shared, kit: settings.homeKit, short: settings.homeShort }, Date.now(), newId())
      : newSession(p, workout, date, training.week, { ...shared, gym: settings.gym }, Date.now(), newId()),
  );
  goToWorkout();
  return true;
}

export function contextFor(s: WorkoutSession, exIndex: number, settings: AppSettings): SuggestContext {
  const se = s.exercises[exIndex];
  if (!se || !isGymExercise(se)) throw new Error('No such gym exercise');
  return {
    p,
    ex: exerciseById(p, se.exerciseId),
    se,
    week: s.week,
    gym: settings.gym,
    history: historyFor(getSessions(), se.key, s.id),
    lighter: halfSets(s, se),
  };
}

/** Name, target and suggested numbers for a step, at home or in the gym. */
export interface StepInfo {
  name: string;
  range: Range;
  sug: StepSuggestion | null;
  home: HomeSuggestion | null;
}

export function stepInfo(s: WorkoutSession, exIndex: number, settings: AppSettings, step: Step | undefined, gymName: (se: SessionExercise) => string): StepInfo {
  const se = s.exercises[exIndex] as SessionExercise;
  if (se.kind === 'home') {
    const h = homeStep(s, exIndex, settings, step ?? { kind: 'work', set: 1, of: 1 });
    return { name: h.level.name, range: h.range, sug: null, home: h };
  }
  const ex = exerciseById(p, se.exerciseId);
  return { name: gymName(se), range: ex.reps, sug: step ? suggestFor(contextFor(s, exIndex, settings), step) : null, home: null };
}

export function homeStep(s: WorkoutSession, exIndex: number, settings: AppSettings, step: Step): HomeSuggestion {
  const se = s.exercises[exIndex] as SessionExercise;
  return suggestHome(s, se, step, settings.homeKit, homeHistory(getSessions(), se.exerciseId, s.id));
}

/** What the last set means for the next one, or for next time. */
export function hintFor(s: WorkoutSession, exIndex: number, settings: AppSettings): string | null {
  const se = s.exercises[exIndex] as SessionExercise;
  if (se.kind === 'home') return homeHint(s, se, settings.homeKit, homeHistory(getSessions(), se.exerciseId, s.id));
  return progressionHint(contextFor(s, exIndex, settings));
}

/** The version one step easier and one step harder than the one on screen. */
export function homeChoices(s: WorkoutSession, exIndex: number, settings: AppSettings, now: HomePos): { easier: HomePos | null; harder: HomePos | null } {
  const se = s.exercises[exIndex] as SessionExercise;
  const ex = homeExercise(se.exerciseId);
  if (!ex) return { easier: null, harder: null };
  const h = homeHistory(getSessions(), se.exerciseId, s.id);
  const load = levelOf(ex, now.level).load;
  // The weight has its own buttons, so these go to the next version, not to the next kilo.
  const lowest = load ? { level: now.level, kg: load.step } : now;
  const highest = load ? { level: now.level, kg: load.max } : now;
  return { easier: easierPos(ex, settings.homeKit, lowest, h), harder: harderPos(ex, settings.homeKit, highest, h) };
}

/** Change the version from the next set on. */
export function pickHome(s: WorkoutSession, exIndex: number, pos: HomePos) {
  const next = copy(s);
  const se = next.exercises[exIndex];
  if (!se?.home) return;
  const at = se.sets.filter((x) => x.kind === 'work' && x.side !== 'left').length;
  se.home = { ...se.home, pick: { level: pos.level, kg: pos.kg, at } };
  saveSession(next);
}

/** Log the step on screen and start the rest timer if one follows. */
export function logCurrentStep(s: WorkoutSession, values: { weightKg?: number; reps?: number; rir?: number; guess?: number; level?: string }) {
  const next = copy(s);
  const exIndex = next.current;
  const se = next.exercises[exIndex];
  if (!se) return;
  const step = currentStep(se) as Step | undefined;
  if (!step) return;
  const logged: LoggedSet = { kind: step.kind, at: Date.now() };
  if (step.kind === 'work') {
    logged.set = step.set;
    if (step.side) logged.side = step.side;
  }
  if (values.weightKg !== undefined) logged.weightKg = values.weightKg;
  if (values.reps !== undefined) logged.reps = values.reps;
  if (values.rir !== undefined) logged.rir = values.rir;
  if (values.guess !== undefined) logged.guess = values.guess;
  if (values.level !== undefined) logged.level = values.level;
  se.sets.push(logged);

  const restSec = restAfterLogging(p, next, exIndex, step);
  if (restSec > 0) next.rest = { ...startRest(Date.now(), restSec), exercise: exIndex };
  else delete next.rest;

  if (isExerciseDone(se)) {
    const open = nextOpenExercise(next, exIndex + 1);
    if (open !== null) next.current = open;
  }
  saveSession(next);
}

export function addRestTime(s: WorkoutSession, sec: number) {
  if (!s.rest) return;
  const next = copy(s);
  next.rest = { ...addRest(s.rest, sec, Date.now()), exercise: s.rest.exercise };
  saveSession(next);
}

export function endRest(s: WorkoutSession) {
  if (!s.rest) return;
  const next = copy(s);
  delete next.rest;
  saveSession(next);
}

export function goToExercise(s: WorkoutSession, index: number) {
  const next = copy(s);
  next.current = index;
  const se = next.exercises[index];
  if (se?.skipped) delete se.skipped;
  moveWarmup(next, index);
  delete next.rest;
  saveSession(next);
}

export function skipExercise(s: WorkoutSession, index: number) {
  const next = copy(s);
  const se = next.exercises[index];
  if (!se) return;
  se.skipped = true;
  const open = nextOpenExercise(next, index + 1);
  if (open !== null) {
    next.current = open;
    moveWarmup(next, open);
  }
  delete next.rest;
  saveSession(next);
}

export function editSet(s: WorkoutSession, exIndex: number, setIndex: number, values: { weightKg?: number; reps?: number; rir?: number }) {
  const next = copy(s);
  const set = next.exercises[exIndex]?.sets[setIndex];
  if (!set) return;
  Object.assign(set, values);
  saveSession(next);
}

/** Remove the last logged set of an exercise (a mistaken tap on Done). */
export function undoLastSet(s: WorkoutSession, exIndex: number) {
  const next = copy(s);
  const se = next.exercises[exIndex];
  if (!se || se.sets.length === 0) return;
  se.sets.pop();
  next.current = exIndex;
  delete next.rest;
  saveSession(next);
}

/** Stuck: this session about 10% lighter, the next one back at the same weight. */
export function setDrop(s: WorkoutSession, exIndex: number, drop: { dropToKg: number; returnKg: number }) {
  const next = copy(s);
  const se = next.exercises[exIndex];
  if (!se) return;
  Object.assign(se, drop, { easyFor: 'stall' });
  saveSession(next);
}

export function setPractice(s: WorkoutSession, exIndex: number, on: boolean) {
  const next = copy(s);
  const se = next.exercises[exIndex];
  if (!se) return;
  if (on) se.practice = true;
  else delete se.practice;
  saveSession(next);
}

/** `painful`: the exercises that hurt, by index. They are lighter next time. */
export function finishWorkout(s: WorkoutSession, jointPain: boolean, painful: number[] = []) {
  const next = copy(s);
  next.finishedAt = Date.now();
  next.jointPain = jointPain;
  for (const i of painful) if (next.exercises[i]) next.exercises[i].pain = true;
  delete next.rest;
  saveSession(next);
}

/** "+250 ml" on the rest screen. */
export function addWater(s: WorkoutSession) {
  const next = copy(s);
  next.waterMl = (s.waterMl ?? 0) + SIP_ML;
  saveSession(next);
}

/** Sweat check: weight before training (null removes the check). */
export function setSweatBefore(s: WorkoutSession, kg: number | null) {
  const next = copy(s);
  if (kg === null) delete next.sweat;
  else next.sweat = { beforeKg: kg };
  saveSession(next);
}

export function setSweatAfter(s: WorkoutSession, kg: number) {
  if (!s.sweat) return;
  const next = copy(s);
  next.sweat = { beforeKg: s.sweat.beforeKg, afterKg: kg };
  saveSession(next);
}

export function discardWorkout(s: WorkoutSession) {
  deleteSession(s.id);
}

/** True while nothing but the bike warm-up has been logged, so the exercise can still be swapped. */
export function canSwap(s: WorkoutSession, exIndex: number): boolean {
  const se = s.exercises[exIndex];
  return !!se && isGymExercise(se) && !isExerciseDone(se) && se.sets.every((x) => x.kind === 'bike');
}

/** Swap an exercise for today (or back to the plan with null). Same sets and reps; its own history. */
export function swapExercise(s: WorkoutSession, exIndex: number, swapId: string | null, settings: AppSettings) {
  if (!canSwap(s, exIndex)) return;
  const next = copy(s);
  const se = next.exercises[exIndex];
  if (!se) return;
  const ex = exerciseById(p, se.exerciseId);
  if (swapId) {
    const swap = guideFor(ex.id)?.swaps.find((x) => x.datasetId === swapId);
    if (!swap) return;
    se.swapId = swap.datasetId;
    se.kind = swap.equipment;
    se.key = swapHistoryKey(ex.id, swap.datasetId);
  } else {
    delete se.swapId;
    se.kind = loadKind(ex, settings.gym);
    se.key = historyKey(ex, se.kind);
  }
  delete se.dropToKg;
  delete se.returnKg;
  delete se.easyFor;
  // What hurt or needs a lighter start belongs to the exercise, not to its swap: work it out again.
  const easy = easierFor(p, ex, se.kind, se.key, settings.gym, getSessions(), s.date, s.week);
  if (easy) Object.assign(se, { easyFor: easy.reason, dropToKg: easy.dropToKg, returnKg: easy.returnKg });
  const isWarm = (x: Step) => x.kind === 'bike' || x.kind === 'warmup';
  se.steps = [...se.steps.filter(isWarm), ...buildSteps(p, ex, s.week, { first: false, extraRightArm: settings.extraRightArmSet, lighter: halfSets(next, se) })];
  saveSession(next);
}
