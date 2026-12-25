// Logged sets and the sheet to correct one: used during a workout and for past workouts.
import { useState } from 'preact/hooks';
import { formatKg, nudge, type LoadKind, type Step } from '../lib/engine';
import { shownExercise, type Shown } from '../lib/guides';
import { homeExercise, homeSetText, levelOf, type HomeExercise } from '../lib/home';
import { program as p } from '../lib/program';
import type { AppSettings } from '../lib/settings';
import { editSet } from '../lib/workout-actions';
import { exerciseById, isGymExercise, stepLabel, type LoggedSet, type SessionExercise, type WorkoutSession } from '../lib/workout';
import { Sheet } from './ui';

/** Name, photos and cue on screen: the swap if one is chosen for today. */
export function shownOf(se: SessionExercise): Shown {
  if (!isGymExercise(se)) return { name: homeExercise(se.exerciseId)?.name ?? 'Home exercise', datasetId: '', cue: '' };
  return shownExercise(exerciseById(p, se.exerciseId), se.kind, se.swapId);
}

export function weightLabel(kind: LoadKind): string {
  if (kind === 'assisted') return 'Assistance, kg';
  if (kind === 'dumbbell') return 'Kg each';
  if (kind === 'smith') return 'Plates kg (no bar)';
  return 'Weight, kg';
}

export function setValue(s: LoggedSet, se: Pick<SessionExercise, 'kind' | 'exerciseId'>): string {
  if (s.kind === 'bike') return 'done';
  const kind = se.kind;
  if (kind === 'home') return homeSetText(homeExercise(se.exerciseId) as HomeExercise, s);
  const w = s.weightKg !== undefined ? `${formatKg(s.weightKg)} kg` : '';
  const r = s.reps !== undefined ? ` × ${s.reps}` : '';
  const rir = s.rir !== undefined ? ` · ${s.rir >= 3 ? '3+' : s.rir} left` : '';
  return `${kind === 'assisted' && w ? `${w} help` : w}${r}${rir}`;
}

export interface EditTarget {
  ex: number;
  set: number;
}

/** The logged sets of an exercise you already finished, to correct one. */
export function LoggedSets({ s, exIndex, onEdit }: { s: WorkoutSession; exIndex: number; onEdit: (t: EditTarget) => void }) {
  const se = s.exercises[exIndex] as SessionExercise;
  return (
    <div class="swap-panel">
      {se.sets.map((x, i) =>
        x.kind === 'bike' ? null : (
          <button type="button" class="swap-choice" onClick={() => onEdit({ ex: exIndex, set: i })}>
            <b>{stepLabel(se.steps[i] as Step)}</b>
            <span class="small muted">{setValue(x, se)}. Tap to change.</span>
          </button>
        ),
      )}
    </div>
  );
}

export function EditSetSheet({ s, target, settings, onClose }: { s: WorkoutSession; target: EditTarget; settings: AppSettings; onClose: () => void }) {
  const se = s.exercises[target.ex] as SessionExercise;
  const index = target.set;
  const set = se.sets[index] as LoggedSet;
  const homeLevel = isGymExercise(se) ? null : levelOf(homeExercise(se.exerciseId) as HomeExercise, set.level);
  const hasWeight = homeLevel === null || homeLevel.load !== undefined;
  const label = isGymExercise(se) ? weightLabel(se.kind) : 'Weight, kg';
  const [weightText, setWeightText] = useState(formatKg(set.weightKg ?? 0));
  const typed = Number.parseFloat(weightText);
  const weight = Number.isFinite(typed) && typed >= 0 ? typed : null;
  const step1 = (dir: 1 | -1) =>
    setWeightText(formatKg(isGymExercise(se) ? nudge(se.kind, weight ?? 0, dir, settings.gym) : Math.max(0, (weight ?? 0) + dir * (homeLevel?.load?.step ?? 0))));
  const [reps, setReps] = useState(set.reps ?? 0);
  const [rir, setRir] = useState<number | undefined>(set.rir);
  const step = se.steps[index] as Step;
  return (
    <Sheet title={`Change ${stepLabel(step).toLowerCase()}`} onClose={onClose}>
      <div class={hasWeight ? 'steppers' : ''}>
        {hasWeight && <div class="stepper">
          <div class="stepper-label">{label}</div>
          <div class="stepper-row">
            <button type="button" class="step-btn" aria-label="Less" onClick={() => step1(-1)}>
              −
            </button>
            <label class="stepper-value">
              <input
                class="big-input"
                inputMode="decimal"
                aria-label={label}
                value={weightText}
                onInput={(e) => setWeightText((e.target as HTMLInputElement).value.replace(',', '.'))}
              />
            </label>
            <button type="button" class="step-btn" aria-label="More" onClick={() => step1(1)}>
              +
            </button>
          </div>
        </div>}
        <div class="stepper">
          <div class="stepper-label">Reps</div>
          <div class="stepper-row">
            <button type="button" class="step-btn" aria-label="Fewer reps" onClick={() => setReps(Math.max(0, reps - 1))}>
              −
            </button>
            <span class="stepper-value">
              <span class="big-num">{reps}</span>
            </span>
            <button type="button" class="step-btn" aria-label="More reps" onClick={() => setReps(reps + 1)}>
              +
            </button>
          </div>
        </div>
      </div>
      {rir !== undefined && (
        <div class="rir-chips">
          {[0, 1, 2, 3].map((v) => (
            <button type="button" class={`rir-chip${rir === v ? ' on' : ''}`} onClick={() => setRir(v)}>
              {v === 3 ? '3+' : v}
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        class="btn-save"
        disabled={weight === null || reps < 1}
        onClick={() => {
          if (weight === null) return;
          editSet(s, target.ex, index, { weightKg: weight, reps, ...(rir !== undefined ? { rir } : {}) });
          onClose();
        }}
      >
        Save
      </button>
    </Sheet>
  );
}
