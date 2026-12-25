// The set screen for a home workout: a version of the exercise instead of a gym weight.
import { useEffect, useState } from 'preact/hooks';
import { NoteRow } from '../components/ExerciseNote';
import { RIGHT_ARM_SAFETY } from '../components/ExerciseRow';
import { BottleTips, HomeGuide, HomePhotos, WRISTS_NOTE } from '../components/HomeParts';
import { IconCheck, IconClose } from '../components/icons';
import { EditSetSheet, setValue, type EditTarget } from '../components/SetEditor';
import { ExercisesSheet, WorkoutHeader } from '../components/WorkoutParts';
import { unlockAudio } from '../lib/device';
import { formatClock, formatKg, restAfter, type Step } from '../lib/engine';
import { home, homeHistory, levelOf, type HomeExercise, type HomeSuggestion } from '../lib/home';
import { program as p } from '../lib/program';
import { getSessions } from '../lib/sessions';
import type { AppSettings } from '../lib/settings';
import { currentStep, isExerciseDone, painStreak, stepLabel, type SessionExercise, type WorkoutSession } from '../lib/workout';
import { homeChoices, homeStep, logCurrentStep, pickHome } from '../lib/workout-actions';

function GuideSheet({ ex, settings, level, onClose }: { ex: HomeExercise; settings: AppSettings; level: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div class="guide-overlay" role="dialog" aria-modal="true" aria-label="Exercise guide">
      <div class="topbar">
        <button type="button" class="back-link" onClick={onClose}>
          <IconClose size={20} />
          Back to the set
        </button>
        <div class="small muted" style="font-weight:600">
          Exercise guide
        </div>
      </div>
      <HomeGuide ex={ex} kit={settings.homeKit} level={level} />
    </div>
  );
}

export function HomeSetView({ s, settings }: { s: WorkoutSession; settings: AppSettings }) {
  const [sheet, setSheet] = useState<'exercises' | 'guide' | EditTarget | null>(null);
  const se = s.exercises[s.current] as SessionExercise;
  const step = currentStep(se) as Step;
  const sug = homeStep(s, s.current, settings, step);
  const { ex, level } = sug;
  const noWorkYet = !se.sets.some((x) => x.kind === 'work');
  const stepKey = `${s.id}-${s.current}-${level.id}-${se.sets.map((x) => `${x.weightKg}x${x.reps}x${x.rir}`).join()}`;
  const canPick = step.kind === 'work' && step.side !== 'left';
  const { easier, harder } = canPick ? homeChoices(s, s.current, settings, { level: level.id, kg: sug.kg }) : { easier: null, harder: null };
  const isWarmup = step.kind === 'bike';
  const hurtTimes = painStreak(homeHistory(getSessions(), ex.id, s.id));

  return (
    <div class="w-screen">
      <WorkoutHeader s={s} backLabel={p.workouts[s.workout].name} right={`Exercise ${s.current + 1} of ${s.exercises.length}`} />
      <div class="w-body">
        {isWarmup ? (
          <WarmUp s={s} step={step} />
        ) : (
          <>
            <div>
              <h1 class="title" style="font-size:30px">
                {level.name}
              </h1>
              <div class="small muted note-line" style="margin-top:2px">
                <span>
                  At home{ex.levels.length > 1 ? ` · version ${ex.levels.indexOf(level) + 1} of ${ex.levels.length}` : ''}
                  {level.perLeg ? ' · reps per leg' : ''}
                </span>
                <NoteRow key={se.key} noteKey={se.key} name={ex.name} note={settings.exerciseNotes[se.key]} />
              </div>
            </div>

            <HomePhotos level={level} onOpen={() => setSheet('guide')} />

            {noWorkYet && se.easyFor && (
              <div class="cue-card">
                {se.easyFor === 'pain' ? (
                  <>
                    <b>This hurt last time.</b> So today is easier, with half the sets. Stop if it hurts again.
                    {hurtTimes > 1 && ' It has hurt more than once now: leave this one out for a week or two. If it goes on for a few weeks, see a doctor or physiotherapist.'}
                  </>
                ) : (
                  <>
                    <b>First time back.</b> A bit easier, with half the sets. If it goes well, next time you are back where you were.
                  </>
                )}
              </div>
            )}

            <div class="card set-list">
              {se.steps.map((st, i) => {
                const logged = se.sets[i];
                const isNow = i === se.sets.length;
                if (logged) {
                  const editable = logged.kind !== 'bike';
                  return (
                    <button type="button" class="set-row done" aria-label={`${stepLabel(st)}: ${setValue(logged, se)}${editable ? ', tap to change' : ''}`} disabled={!editable} onClick={() => editable && setSheet({ ex: s.current, set: i })}>
                      <span class="muted">{stepLabel(st)}</span>
                      <span class="set-val">
                        {setValue(logged, se)}
                        <IconCheck size={14} />
                      </span>
                    </button>
                  );
                }
                return (
                  <div class={`set-row${isNow ? ' now' : ''}`}>
                    <span>{isNow ? `${stepLabel(st)} · now` : stepLabel(st)}</span>
                    <span>{isNow ? `target ${sug.maxReps !== undefined ? sug.reps : `${sug.range.min}-${sug.range.max}`} reps` : 'to do'}</span>
                  </div>
                );
              })}
            </div>

            <StepPanel key={stepKey} s={s} se={se} step={step} sug={sug} />

            {(easier || harder) && (
              <div class="card" style="display:flex;flex-direction:column;gap:8px">
                <div class="small sub">Wrong version for you today? Change it before the set.</div>
                <div class="tag-row">
                  {easier && (
                    <button type="button" class="btn-plain" onClick={() => pickHome(s, s.current, easier)}>
                      Easier: {levelOf(ex, easier.level).short}
                    </button>
                  )}
                  {harder && (
                    <button type="button" class="btn-plain" onClick={() => pickHome(s, s.current, harder)}>
                      Harder: {levelOf(ex, harder.level).short}
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        <button type="button" class="link-btn" onClick={() => setSheet('exercises')}>
          All exercises, skip or change order
        </button>
      </div>

      {sheet === 'exercises' && <ExercisesSheet s={s} settings={settings} onEdit={setSheet} onClose={() => setSheet(null)} />}
      {sheet === 'guide' && <GuideSheet ex={ex} settings={settings} level={level.id} onClose={() => setSheet(null)} />}
      {sheet && typeof sheet === 'object' && <EditSetSheet s={s} target={sheet} settings={settings} onClose={() => setSheet(null)} />}
    </div>
  );
}

function WarmUp({ s, step }: { s: WorkoutSession; step: Step & { kind: 'bike' } }) {
  const done = () => {
    unlockAudio();
    logCurrentStep(s, {});
  };
  return (
    <>
      <div>
        <h1 class="title" style="font-size:30px">
          Warm up
        </h1>
        <div class="small muted" style="margin-top:2px">
          At home · about {step.minutes} minutes
        </div>
      </div>
      <div class="card">
        <ol class="guide-steps">
          {home.warmup.moves.map((m) => (
            <li>{m}</li>
          ))}
        </ol>
      </div>
      <details class="card">
        <summary class="small" style="font-weight:600">
          How to fill your bottles
        </summary>
        <div style="margin-top:8px">
          <BottleTips />
        </div>
      </details>
      <div class="w-action">
        <button type="button" class="btn-grad" onClick={done}>
          Done, start the first exercise
        </button>
      </div>
    </>
  );
}

function StepPanel({ s, se, step, sug }: { s: WorkoutSession; se: SessionExercise; step: Step; sug: HomeSuggestion }) {
  const { ex, level } = sug;
  const [weight, setWeight] = useState<number | null>(sug.kg);
  const [typed, setTyped] = useState(formatKg(sug.kg));
  const [reps, setReps] = useState(sug.reps);
  const [rir, setRir] = useState<number | null>(null);
  const load = level.load;
  const nudge = (dir: 1 | -1) => {
    const kg = Math.max(0, Math.round(((weight ?? 0) + dir * (load?.step ?? 0)) * 100) / 100);
    setWeight(kg);
    setTyped(formatKg(kg));
  };

  const lastOfExercise = se.sets.length + 1 >= se.steps.length;
  const lastOfWorkout = lastOfExercise && !s.exercises.some((e, i) => i !== s.current && !isExerciseDone(e));
  const rest = restAfter(p, step, se.restSec, lastOfWorkout);
  let doneLabel = 'Done';
  if (step.kind === 'work' && step.side === 'right') doneLabel = 'Done, now left arm';
  else if (lastOfWorkout) doneLabel = 'Done, finish workout';
  else if (rest > 0) doneLabel = `Done, start ${formatClock(rest)} rest`;

  const canDone = reps > 0 && rir !== null && (!load || weight !== null);
  const onDone = () => {
    unlockAudio();
    logCurrentStep(s, { weightKg: load ? (weight ?? 0) : 0, reps, level: level.id, ...(rir !== null ? { rir } : {}) });
  };
  const side = step.kind === 'work' && step.side ? (step.side === 'right' ? 'Right arm' : 'Left arm') : step.kind === 'extraRight' ? 'Right arm only' : null;

  return (
    <>
      <div class={`target-line${side ? ' with-side' : ''}`}>
        {side && <span class="side-chip">{side}</span>}
        <span>{sug.target}</span>
      </div>

      <div class={load ? 'steppers' : ''}>
        {load && (
          <div class="stepper">
            <div class="stepper-label">{load.kind === 'bag' ? 'Kg in the bag' : ex.side === 'oneArm' ? 'Kg in the hand' : 'Kg in each hand'}</div>
            <div class="stepper-row">
              <button type="button" class="step-btn" aria-label="Less" onClick={() => nudge(-1)}>
                −
              </button>
              <label class="stepper-value">
                <input
                  class="big-input"
                  inputMode="decimal"
                  aria-label="Weight, kg"
                  placeholder="--"
                  value={typed}
                  onInput={(e) => {
                    const t = (e.target as HTMLInputElement).value.replace(',', '.');
                    setTyped(t);
                    const n = Number.parseFloat(t);
                    setWeight(Number.isFinite(n) && n >= 0 ? n : null);
                  }}
                />
              </label>
              <button type="button" class="step-btn" aria-label="More" onClick={() => nudge(1)}>
                +
              </button>
            </div>
          </div>
        )}
        <div class="stepper">
          <div class="stepper-label">Reps{level.perLeg ? ' per leg' : ''}</div>
          <div class="stepper-row">
            <button type="button" class="step-btn" aria-label="Fewer reps" onClick={() => setReps(Math.max(0, reps - 1))}>
              −
            </button>
            <span class="stepper-value">
              <span class="big-num">{reps}</span>
            </span>
            <button type="button" class="step-btn" aria-label="More reps" disabled={sug.maxReps !== undefined && reps >= sug.maxReps} onClick={() => setReps(Math.min(sug.maxReps ?? 60, reps + 1))}>
              +
            </button>
          </div>
        </div>
      </div>

      <div>
        <div class="small" style="font-weight:600;margin-bottom:6px">
          How many more could you have done?
        </div>
        <div class="rir-chips" role="radiogroup" aria-label="Reps in reserve">
          {[0, 1, 2, 3].map((v) => (
            <button type="button" role="radio" aria-checked={rir === v} class={`rir-chip${rir === v ? ' on' : ''}`} onClick={() => setRir(v)}>
              {v === 3 ? '3+' : v}
            </button>
          ))}
        </div>
        {rir === 0 && ex.noFailure && <div class="warning-text small" style="margin-top:6px">Stop 1-2 short on this one, so you don't lose your balance or form.</div>}
      </div>

      <div class="cue-card">
        <b>Cue:</b> {level.cue}
      </div>
      {ex.wrists && !load && <div class="small warning-text">{WRISTS_NOTE}</div>}
      {ex.side === 'oneArm' && <div class="small warning-text">{RIGHT_ARM_SAFETY}</div>}

      <div class="w-action">
        <button type="button" class="btn-grad" disabled={!canDone} onClick={onDone}>
          {doneLabel}
        </button>
        {!canDone && (!load || weight !== null) && <div class="small muted center">Tap how many reps you had left.</div>}
        {!canDone && load && weight === null && <div class="small muted center">Enter the weight you used.</div>}
      </div>
    </>
  );
}
