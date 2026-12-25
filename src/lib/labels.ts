import type { Place } from './schedule';
import type { Program, SessionKey } from './types';

/** Label in the week strip: "Gym A", at home "A", "Run", "Rest", "A+Run". */
export function stripLabel(list: SessionKey[], place: Place = 'gym'): string {
  if (list.length === 0) return 'Rest';
  if (list.length === 1) return list[0] === 'run' ? 'Run' : place === 'home' ? `${list[0]}` : `Gym ${list[0]}`;
  return list.map((k) => (k === 'run' ? 'Run' : k)).join('+');
}

/** Short label for the Plan grid: "A", "Run", "". */
export function gridLabel(list: SessionKey[]): string {
  if (list.length === 0) return '';
  return list.map((k) => (k === 'run' ? 'Run' : k)).join('+');
}

export function sessionTitle(p: Program, k: SessionKey): string {
  return k === 'run' ? 'Easy run' : p.workouts[k].name;
}

/** Page title for a day: "Workout A", "Easy run", "Workout A + run", "Rest day". */
export function dayTitle(p: Program, list: SessionKey[]): string {
  if (list.length === 0) return p.restDay.title;
  if (list.length === 1) return sessionTitle(p, list[0] as SessionKey);
  return list.map((k, i) => (i === 0 ? sessionTitle(p, k) : k === 'run' ? 'run' : sessionTitle(p, k))).join('+');
}

export function phaseLabel(name: string): string {
  return `${name} phase`;
}
