// Parts of the workout screens used both in the gym and at home.
import { useState } from 'preact/hooks';
import { useNow } from '../lib/device';
import { swapsFor } from '../lib/guides';
import { program as p } from '../lib/program';
import { href } from '../lib/route';
import { activeSession } from '../lib/sessions';
import type { AppSettings } from '../lib/settings';
import { elapsedText, exerciseById, isExerciseDone, isGymExercise, totalSteps, type SessionExercise, type WorkoutSession } from '../lib/workout';
import { canSwap, discardWorkout, goToExercise, skipExercise, swapExercise, undoLastSet } from '../lib/workout-actions';
import { IconBack } from './icons';
import { LoggedSets, shownOf, type EditTarget } from './SetEditor';
import { Sheet, toast } from './ui';

export function WorkoutHeader({ s, backLabel, onBack, right }: { s: WorkoutSession; backLabel: string; onBack?: () => void; right?: string }) {
  const now = useNow(true, 1000);
  const { done, total } = totalSteps(s);
  const pct = total ? Math.round((done / total) * 100) : 0;
  const elapsed = elapsedText(now - s.startedAt);
  return (
    <>
      <div class="w-header">
        {onBack ? (
          <button type="button" class="w-back" onClick={onBack}>
            <IconBack size={20} />
            {backLabel}
          </button>
        ) : (
          <a class="w-back" href={href('today')}>
            <IconBack size={20} />
            {backLabel}
          </a>
        )}
        <div class="w-meta">{right ? `${right} · ${elapsed}` : elapsed}</div>
      </div>
      <div class="w-progress" aria-hidden="true">
        <div style={{ width: `${pct}%` }} />
      </div>
    </>
  );
}

export function ExercisesSheet({ s, settings, onEdit, onClose }: { s: WorkoutSession; settings: AppSettings; onEdit: (t: EditTarget) => void; onClose: () => void }) {
  const [fixing, setFixing] = useState<number | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [swapping, setSwapping] = useState<number | null>(null);
  const cur = s.exercises[s.current] as SessionExercise;
  return (
    <Sheet title={p.workouts[s.workout].name} onClose={onClose}>
      <div class="move-grid">
        {s.exercises.map((e, i) => {
          const ex = isGymExercise(e) ? exerciseById(p, e.exerciseId) : null;
          const shown = shownOf(e);
          const swaps = ex ? swapsFor(ex.id, settings.gym.smithMachine) : [];
          const done = e.sets.length >= e.steps.length;
          const status = done ? 'Done' : e.skipped ? 'Skipped' : e.sets.length ? `${e.sets.length} of ${e.steps.length} logged` : 'To do';
          return (
            <div class="move-row">
              <span>
                <b>{shown.name}</b> <span class="muted small">{i === s.current ? 'Now' : status}</span>
                {ex && shown.swap && <span class="muted small" style="display:block">Instead of {ex.name.toLowerCase()}</span>}
              </span>
              {done && (
                <span class="btns">
                  <button type="button" class="btn-plain" aria-expanded={fixing === i} onClick={() => setFixing(fixing === i ? null : i)}>
                    Change sets
                  </button>
                </span>
              )}
              {fixing === i && <LoggedSets s={s} exIndex={i} onEdit={onEdit} />}
              {!done && i !== s.current && (
                <span class="btns">
                  <button
                    type="button"
                    class="btn-outline"
                    onClick={() => {
                      goToExercise(s, i);
                      onClose();
                    }}
                  >
                    Do now
                  </button>
                </span>
              )}
              {!done && i === s.current && (
                <span class="btns">
                  <button
                    type="button"
                    class="btn-plain"
                    onClick={() => {
                      skipExercise(s, i);
                      onClose();
                    }}
                  >
                    Skip
                  </button>
                </span>
              )}
              {(swaps.length > 0 || shown.swap) && canSwap(s, i) && (
                <span class="btns">
                  <button type="button" class="btn-plain" aria-expanded={swapping === i} onClick={() => setSwapping(swapping === i ? null : i)}>
                    Swap
                  </button>
                </span>
              )}
              {swapping === i && (
                <div class="swap-panel">
                  {ex && shown.swap && (
                    <button
                      type="button"
                      class="swap-choice"
                      onClick={() => {
                        swapExercise(s, i, null, settings);
                        onClose();
                      }}
                    >
                      <b>Back to {ex.name.toLowerCase()}</b>
                      <span class="small muted">As in your plan.</span>
                    </button>
                  )}
                  {swaps
                    .filter((w) => w.datasetId !== e.swapId)
                    .map((w) => (
                      <button
                        type="button"
                        class="swap-choice"
                        onClick={() => {
                          swapExercise(s, i, w.datasetId, settings);
                          onClose();
                          toast(`${w.name} for today.`);
                        }}
                      >
                        <b>{w.name}</b>
                        <span class="small muted">{w.why}</span>
                      </button>
                    ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div class="small muted">
        {s.place === 'home'
          ? 'Do them in any order. Skipped exercises can be done at the end.'
          : 'Machine busy? Do another exercise now and come back later, or swap it for today (before its first set). Swaps keep their own history, so your plan exercise is not affected. Skipped exercises can be done at the end.'}
      </div>
      {cur.sets.length > 0 && (
        <button
          type="button"
          class="link-btn"
          onClick={() => {
            undoLastSet(s, s.current);
            onClose();
          }}
        >
          Undo the last logged set
        </button>
      )}
      <button
        type="button"
        class="link-btn"
        onClick={() => {
          s.exercises.forEach((e, i) => {
            if (!isExerciseDone(e)) skipExercise(activeSession() ?? s, i);
          });
          onClose();
        }}
      >
        End the workout here
      </button>
      {!confirmDiscard ? (
        <button type="button" class="link-btn" style="color:var(--muted)" onClick={() => setConfirmDiscard(true)}>
          Delete this workout
        </button>
      ) : (
        <div class="card small">
          Delete this workout and everything logged in it? This cannot be undone.
          <div class="tag-row" style="margin-top:8px">
            <button
              type="button"
              class="btn-plain"
              onClick={() => {
                discardWorkout(s);
                location.hash = '#/today';
              }}
            >
              Delete
            </button>
            <button type="button" class="btn-outline" onClick={() => setConfirmDiscard(false)}>
              Keep it
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

