// Changes to the workout on screen. Each one copies the session, changes it and saves it, so the
// app shows the right state straight away when reopened (spec 1).
import { addRest, startRest, type Step } from './engine';
import { program as p } from './program';
import { activeSession, getSessions, newId, saveSession, deleteSession } from './sessions';
import type { AppSettings } from './settings';
import type { ISODate } from './dates';
import type { WorkoutKey } from './types';
import { currentStep, historyFor, isExerciseDone, newSession, nextOpenExercise, restAfterLogging, type LoggedSet, type SuggestContext, type WorkoutSession } from './workout';
import { exerciseById } from './workout';

function copy(s: WorkoutSession): WorkoutSession {
  return structuredClone(s);
}

export function goToWorkout() {
  location.hash = '#/workout';
}

/** Start (or continue) a workout. Returns false if another workout is still open. */
export function startWorkout(workout: WorkoutKey, date: ISODate, week: number, settings: AppSettings): boolean {
  const open = activeSession();
  if (open) {
    if (open.workout === workout && open.date === date) {
      goToWorkout();
      return true;
    }
    return false;
  }
  const s = newSession(
    p,
    workout,
    date,
    week,
    {
      extraRightArm: settings.extraRightArmSet,
      lighter: settings.lighterWeeks.includes(week),
      gym: settings.gym,
      rest: { compound: settings.restCompoundSec, isolation: settings.restIsolationSec },
    },
    Date.now(),
    newId(),
  );
  saveSession(s);
  goToWorkout();
  return true;
}

export function contextFor(s: WorkoutSession, exIndex: number, settings: AppSettings): SuggestContext {
  const se = s.exercises[exIndex];
  if (!se) throw new Error('No such exercise');
  return {
    p,
    ex: exerciseById(p, se.exerciseId),
    se,
    week: s.week,
    gym: settings.gym,
    history: historyFor(getSessions(), se.key, s.id),
    lighter: s.lighter,
  };
}

/** Log the step on screen and start the rest timer if one follows. */
export function logCurrentStep(s: WorkoutSession, values: { weightKg?: number; reps?: number; rir?: number }) {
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
  delete next.rest;
  saveSession(next);
}

export function skipExercise(s: WorkoutSession, index: number) {
  const next = copy(s);
  const se = next.exercises[index];
  if (!se) return;
  se.skipped = true;
  const open = nextOpenExercise(next, index + 1);
  if (open !== null) next.current = open;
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

export function setDrop(s: WorkoutSession, exIndex: number, kg: number) {
  const next = copy(s);
  const se = next.exercises[exIndex];
  if (!se) return;
  se.dropToKg = kg;
  saveSession(next);
}

export function finishWorkout(s: WorkoutSession, jointPain: boolean) {
  const next = copy(s);
  next.finishedAt = Date.now();
  next.jointPain = jointPain;
  delete next.rest;
  saveSession(next);
}

export function discardWorkout(s: WorkoutSession) {
  deleteSession(s.id);
}
