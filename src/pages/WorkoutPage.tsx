import { useEffect, useRef, useState } from 'preact/hooks';
import { GuideView } from '../components/GuideView';
import { IconBack, IconCheck, IconClose, IconDrop } from '../components/icons';
import { ExercisePhotos } from '../components/ExercisePhotos';
import { RIGHT_ARM_SAFETY } from '../components/ExerciseRow';
import { NoteRow } from '../components/ExerciseNote';
import { EditSetSheet, LoggedSets, setValue, shownOf, weightLabel, type EditTarget } from '../components/SetEditor';
import { Sheet, toast } from '../components/ui';
import { beep, unlockAudio, useNow, useWakeLock } from '../lib/device';
import {
  formatClock,
  formatKg,
  nudge,
  restAfter,
  restRemainingSec,
  restTotalSec,
  weightText,
  type LoadKind,
  type Step,
} from '../lib/engine';
import { swapsFor } from '../lib/guides';
import { program as p } from '../lib/program';
import { guideWeek, LibraryView } from './ExercisesPage';
import { href } from '../lib/route';
import { activeSession, getSessions, useSessions } from '../lib/sessions';
import { getSettings, updateSettings, type AppSettings } from '../lib/settings';
import {
  addRestTime,
  addWater,
  setSweatAfter,
  setSweatBefore,
  canSwap,
  contextFor,
  discardWorkout,
  endRest,
  finishWorkout,
  goToExercise,
  logCurrentStep,
  setDrop,
  setPractice,
  skipExercise,
  swapExercise,
  undoLastSet,
} from '../lib/workout-actions';
import {
  currentStep,
  elapsedText,
  dropSuggestion,
  exerciseById,
  isExerciseDone,
  isSessionComplete,
  painStreak,
  practiceDue,
  practiceResult,
  progressionHint,
  progressionSets,
  stalledNow,
  stepLabel,
  suggestFor,
  totalSteps,
  type SessionExercise,
  type WorkoutSession,
} from '../lib/workout';
import { isFirstRestOfExercise, sweatCheckDue, sweatResult, SIP_ML } from '../lib/water';

const EQUIPMENT: Record<LoadKind, string> = {
  barbell: 'Barbell',
  smith: 'Smith machine',
  dumbbell: 'Dumbbells',
  machine: 'Machine',
  cable: 'Cable',
  assisted: 'Assisted machine or band',
};

/** Full-screen how-to guide during a workout; closing it returns to the set. */
/** Week shown in the guide: the workout's own week. */
function guideWeekFor(s: WorkoutSession, settings: AppSettings): number {
  return s.week >= 1 && s.week <= p.weeks ? s.week : guideWeek(settings);
}

function GuideOverlay({ se, settings, week, onClose }: { se: SessionExercise; settings: AppSettings; week: number; onClose: () => void }) {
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
      {se.swapId ? <LibraryView datasetId={se.swapId} /> : <GuideView ex={exerciseById(p, se.exerciseId)} settings={settings} week={week} inWorkout />}
    </div>
  );
}

export function WorkoutPage({ settings }: { settings: AppSettings }) {
  const sessions = useSessions();
  const s = sessions ? activeSession(sessions) : null;
  const wake = useWakeLock(!!s);

  useEffect(() => {
    if (wake === 'unsupported' || wake === 'failed') {
      toast('This phone could not keep the screen on. Set Auto-Lock to a longer time while you train.');
    }
  }, [wake]);

  if (!sessions) return <div class="screen" />;
  if (!s) {
    return (
      <div class="screen">
        <h1 class="title" style="margin-top:28px">
          No workout running
        </h1>
        <div class="card sub">
          Start one from <a href={href('today')}>Today</a>.
        </div>
      </div>
    );
  }
  if (s.rest) return <RestView s={s} settings={settings} />;
  if (isSessionComplete(s)) return <FinishView s={s} settings={settings} />;
  return <SetView s={s} settings={settings} />;
}

function WorkoutHeader({ s, backLabel, onBack, right }: { s: WorkoutSession; backLabel: string; onBack?: () => void; right?: string }) {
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

// ---------------- Set screen ----------------

function SetView({ s, settings }: { s: WorkoutSession; settings: AppSettings }) {
  const [sheet, setSheet] = useState<'exercises' | 'guide' | EditTarget | null>(null);
  const se = s.exercises[s.current] as SessionExercise;
  const step = currentStep(se) as Step;
  const c = contextFor(s, s.current, settings);
  const sug = suggestFor(c, step);
  const ex = c.ex;
  const stalled = stalledNow(p, c.history, se.kind);
  const noWorkYet = progressionSets(se).length === 0;
  const drop = stalled && noWorkYet && se.dropToKg === undefined ? dropSuggestion(c) : null;
  // Correcting a set starts the next one from the corrected numbers.
  const stepKey = `${s.id}-${s.current}-${se.sets.map((x) => `${x.weightKg}x${x.reps}x${x.rir}`).join()}`;
  const shown = shownOf(se);
  const askPractice = !se.practice && practiceDue(p, s, se, getSessions(), settings.practiceSkippedOn);

  return (
    <div class="w-screen">
      <WorkoutHeader s={s} backLabel={p.workouts[s.workout].name} right={`Exercise ${s.current + 1} of ${s.exercises.length}`} />
      <div class="w-body">
        <div>
          <h1 class="title" style="font-size:30px">
            {shown.name}
          </h1>
          <div class="small muted note-line" style="margin-top:2px">
            <span>
              {shown.swap ? `Swapped for ${ex.name.toLowerCase()}` : ex.region === 'lower' ? 'Lower body' : 'Upper body'} · {EQUIPMENT[se.kind]}
              {ex.perLeg ? ' · reps per leg' : ''}
            </span>
            <NoteRow key={se.key} noteKey={se.key} name={shown.name} note={settings.exerciseNotes[se.key]} />
          </div>
        </div>

        <ExercisePhotos datasetId={shown.datasetId} name={shown.name} onOpen={() => setSheet('guide')} />

        {drop !== null && (
          <div class="cue-card" style="display:flex;flex-direction:column;gap:8px">
            <span>
              <b>No progress for {p.rules.stall.sessions} sessions.</b> Check sleep and food first. If those are fine, go about{' '}
              {p.rules.stall.dropPercent}% lighter today. Next time you go back to {weightText(se.kind, drop.returnKg)}, and that often gets you past it.
            </span>
            <button type="button" class="btn-outline" style="align-self:flex-start" onClick={() => setDrop(s, s.current, drop)}>
              Lighter today: {weightText(se.kind, drop.dropToKg)}
            </button>
          </div>
        )}

        {noWorkYet && (se.easyFor === 'break' || se.easyFor === 'pain') && se.returnKg !== undefined && (
          <div class="cue-card">
            {se.easyFor === 'break' ? (
              <>
                <b>First time back.</b> A bit lighter, with half the sets. If it goes well, next time you are back at {weightText(se.kind, se.returnKg)}.
              </>
            ) : (
              <>
                <b>This hurt last time.</b> So today is a bit lighter, with half the sets. Stop if it hurts again.
                {painStreak(c.history) > 1 && ' It has hurt more than once now: try a swap that does not hurt. If it goes on for a few weeks, see a doctor or physiotherapist.'}
              </>
            )}
          </div>
        )}

        {askPractice && (
          <div class="cue-card offer-card">
            <span>
              <b>Practice set (optional).</b> Learn what 2 reps left really feels like. Remember the rep where you think 2 are left, then keep going until you
              can't do another one with good form.
            </span>
            <span class="tag-row">
              <button type="button" class="btn-outline" onClick={() => setPractice(s, s.current, true)}>
                Do it
              </button>
              <button type="button" class="btn-plain" onClick={() => updateSettings((x) => ({ ...x, practiceSkippedOn: s.date }))}>
                Not today
              </button>
            </span>
          </div>
        )}

        <div class="card set-list">
          {se.steps.map((st, i) => {
            const logged = se.sets[i];
            const isNow = i === se.sets.length;
            if (logged) {
              const editable = logged.kind !== 'bike';
              return (
                <button type="button" class="set-row done" aria-label={`${stepLabel(st)}: ${setValue(logged, se.kind)}${editable ? ', tap to change' : ''}`} disabled={!editable} onClick={() => editable && setSheet({ ex: s.current, set: i })}>
                  <span class="muted">{stepLabel(st)}</span>
                  <span class="set-val">
                    {setValue(logged, se.kind)}
                    <IconCheck size={14} />
                  </span>
                </button>
              );
            }
            return (
              <div class={`set-row${isNow ? ' now' : ''}`}>
                <span>{isNow ? `${stepLabel(st)} · now` : stepLabel(st)}</span>
                <span>{isNow ? (st.kind === 'bike' ? `${p.warmup.bikeMin} min` : `target ${targetShort(st, sug.reps, ex)}`) : 'to do'}</span>
              </div>
            );
          })}
        </div>

        {totalSteps(s).done === 0 && <SweatBefore s={s} settings={settings} />}

        <StepPanel key={stepKey} s={s} se={se} step={step} sug={sug} />

        <button type="button" class="link-btn" onClick={() => setSheet('exercises')}>
          All exercises, skip or change order
        </button>
      </div>

      {sheet === 'exercises' && <ExercisesSheet s={s} settings={settings} onEdit={setSheet} onClose={() => setSheet(null)} />}
      {sheet === 'guide' && <GuideOverlay se={se} settings={settings} week={guideWeekFor(s, settings)} onClose={() => setSheet(null)} />}
      {sheet && typeof sheet === 'object' && (
        <EditSetSheet s={s} target={sheet} settings={settings} onClose={() => setSheet(null)} />
      )}
    </div>
  );
}

function targetShort(st: Step, reps: number, ex: { reps: { min: number; max: number } }): string {
  if (st.kind === 'warmup') return `× ${st.reps}`;
  if (st.kind === 'work' && st.side === 'left') return `${reps} reps`;
  return `${ex.reps.min}-${ex.reps.max} reps`;
}

function StepPanel({ s, se, step, sug }: { s: WorkoutSession; se: SessionExercise; step: Step; sug: ReturnType<typeof suggestFor> }) {
  const ex = exerciseById(p, se.exerciseId);
  const shown = shownOf(se);
  const [weight, setWeight] = useState<number | null>(sug.weightKg);
  const [typed, setTyped] = useState(sug.weightKg !== null ? formatKg(sug.weightKg) : '');
  const [reps, setReps] = useState(sug.reps);
  const [rir, setRir] = useState<number | null>(null);
  // Practice set: he goes to the last rep, so nothing is left; he only says where 2 seemed left.
  const practice = se.practice === true && step.kind === 'work' && step.set === step.of;
  const [guess, setGuess] = useState(Math.max(1, sug.reps - 2));
  const needsRir = !practice && (step.kind === 'work' || step.kind === 'extraRight');

  const changeWeight = (kg: number | null) => {
    setWeight(kg);
    setTyped(kg !== null ? formatKg(kg) : '');
  };

  // Done button text: what happens next.
  const isLastStepOfExercise = se.sets.length + 1 >= se.steps.length;
  const othersOpen = s.exercises.some((e, i) => i !== s.current && !isExerciseDone(e));
  const lastOfWorkout = isLastStepOfExercise && !othersOpen;
  const rest = restAfter(p, step, se.restSec, lastOfWorkout);
  let doneLabel = 'Done';
  if (step.kind === 'bike') doneLabel = 'Done, start warm-up sets';
  else if (step.kind === 'work' && step.side === 'right') doneLabel = 'Done, now left arm';
  else if (lastOfWorkout) doneLabel = 'Done, finish workout';
  else if (rest > 0) doneLabel = `Done, start ${formatClock(rest)} rest`;

  const canDone = step.kind === 'bike' || (weight !== null && weight >= 0 && reps > 0 && (!needsRir || rir !== null));

  const onDone = () => {
    unlockAudio();
    if (step.kind === 'bike') {
      logCurrentStep(s, {});
      return;
    }
    if (practice) {
      logCurrentStep(s, { weightKg: weight ?? 0, reps, rir: 0, guess: Math.min(guess, reps) });
      return;
    }
    logCurrentStep(s, { weightKg: weight ?? 0, reps, ...(needsRir && rir !== null ? { rir } : {}) });
  };

  if (step.kind === 'bike') {
    return (
      <>
        <div class="card">
          <div class="card-title">Warm up on the bike</div>
          <div class="sub small">{sug.target} Then two light warm-up sets of {shown.name.toLowerCase()}. Warm-up sets never count for progress.</div>
        </div>
        <div class="w-action">
          <button type="button" class="btn-grad" onClick={onDone}>
            {doneLabel}
          </button>
        </div>
      </>
    );
  }

  const side = step.kind === 'work' && step.side ? (step.side === 'right' ? 'Right arm' : 'Left arm') : step.kind === 'extraRight' ? 'Right arm only' : null;

  return (
    <>
      <div class={`target-line${side ? ' with-side' : ''}`}>
        {side && <span class="side-chip">{side}</span>}
        <span>{practice ? 'Practice set: remember the rep where you think 2 are left, then go on until you can do no more with good form.' : sug.target}</span>
      </div>
      {se.kind === 'smith' && <div class="small muted">Smith machine: count only the plates, not the bar.</div>}

      <div class="steppers">
        <div class="stepper">
          <div class="stepper-label">{weightLabel(se.kind)}</div>
          <div class="stepper-row">
            <button type="button" class="step-btn" aria-label="Less" onClick={() => changeWeight(nudge(se.kind, weight ?? 0, -1, gym()))}>
              −
            </button>
            <label class="stepper-value">
              <input
                class="big-input"
                inputMode="decimal"
                aria-label={weightLabel(se.kind)}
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
            <button type="button" class="step-btn" aria-label="More" onClick={() => changeWeight(nudge(se.kind, weight ?? 0, 1, gym()))}>
              +
            </button>
          </div>
        </div>
        <div class="stepper">
          <div class="stepper-label">{practice ? 'Reps in total' : `Reps${ex.perLeg ? ' per leg' : ''}`}</div>
          <div class="stepper-row">
            <button type="button" class="step-btn" aria-label="Fewer reps" onClick={() => setReps(Math.max(0, reps - 1))}>
              −
            </button>
            <span class="stepper-value">
              <span class="big-num">{reps}</span>
            </span>
            <button
              type="button"
              class="step-btn"
              aria-label="More reps"
              disabled={sug.maxReps !== undefined && reps >= sug.maxReps}
              onClick={() => setReps(Math.min(sug.maxReps ?? 60, reps + 1))}
            >
              +
            </button>
          </div>
        </div>
      </div>

      {practice && (
        <div class="stepper">
          <div class="stepper-label">I thought 2 were left at rep</div>
          <div class="stepper-row">
            <button type="button" class="step-btn" aria-label="Earlier rep" onClick={() => setGuess(Math.max(1, Math.min(guess, reps) - 1))}>
              −
            </button>
            <span class="stepper-value">
              <span class="big-num">{Math.min(guess, reps)}</span>
            </span>
            <button type="button" class="step-btn" aria-label="Later rep" disabled={guess >= reps} onClick={() => setGuess(Math.min(reps, guess + 1))}>
              +
            </button>
          </div>
        </div>
      )}
      {practice && (
        <button type="button" class="link-btn" onClick={() => setPractice(s, s.current, false)}>
          Do a normal set instead
        </button>
      )}

      {needsRir && (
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
          {rir === 0 && ex.noFailure && <div class="warning-text small" style="margin-top:6px">Stop 1-2 short on this lift.</div>}
        </div>
      )}

      <div class="cue-card">
        <b>Cue:</b> {shown.cue}
        {ex.noFailure ? ' Never to failure on this lift.' : ''}
      </div>
      {ex.side === 'oneArm' && <div class="small warning-text">{RIGHT_ARM_SAFETY}</div>}

      <div class="w-action">
        <button type="button" class="btn-grad" disabled={!canDone} onClick={onDone}>
          {doneLabel}
        </button>
        {!canDone && needsRir && weight !== null && <div class="small muted center">Tap how many reps you had left.</div>}
        {!canDone && weight === null && <div class="small muted center">Enter the weight you used.</div>}
      </div>
    </>
  );
}

/** The gym list lives in settings; read it at click time. */
function gym(): AppSettings['gym'] {
  return (getSettings() as AppSettings).gym;
}

// ---------------- Rest screen ----------------

function RestView({ s, settings }: { s: WorkoutSession; settings: AppSettings }) {
  const rest = s.rest!;
  const now = useNow(true, 250);
  const remaining = restRemainingSec(rest, now);
  const total = restTotalSec(rest);
  const over = remaining <= 0;
  const beeped = useRef<number | null>(null);

  useEffect(() => {
    if (over && beeped.current !== rest.endsAt && document.visibilityState === 'visible') {
      // Only sound it if the rest ended in the last few seconds (not when reopening much later).
      if (now - rest.endsAt < 5000) beep();
      beeped.current = rest.endsAt;
    }
  }, [over, rest.endsAt, now]);

  const worked = s.exercises[rest.exercise] as SessionExercise;
  const workedEx = exerciseById(p, worked.exerciseId);
  const hint = [practiceResult(worked.sets[worked.sets.length - 1]), progressionHint(contextFor(s, rest.exercise, settings))].filter(Boolean).join(' ');
  const nextSe = s.exercises[s.current] as SessionExercise;
  const nextStep = currentStep(nextSe);
  const nextEx = exerciseById(p, nextSe.exerciseId);
  const nextName = shownOf(nextSe).name;
  const nextSug = nextStep ? suggestFor(contextFor(s, s.current, settings), nextStep) : null;
  const sameExercise = s.current === rest.exercise;
  const workDone = worked.sets.filter((x) => x.kind === 'work' && x.side !== 'left').length;
  const workTotal = worked.steps.filter((x) => x.kind === 'work' && x.side !== 'left').length;

  const nextTitle = nextStep
    ? `${sameExercise ? '' : `${nextName}: `}${stepLabel(nextStep)}${nextSug?.weightKg !== null && nextSug?.weightKg !== undefined ? ` · ${formatKg(nextSug.weightKg)} kg` : ''}${
        nextStep.kind === 'warmup' ? ` × ${nextStep.reps}` : nextStep.kind === 'bike' ? '' : ` × ${nextEx.reps.min}-${nextEx.reps.max}`
      }`
    : 'Finish';
  const goLabel = over ? (sameExercise && nextStep?.kind === 'work' ? `Time for set ${nextStep.set}` : sameExercise ? 'Time for the next set' : `Time for ${nextName.toLowerCase()}`) : 'Start the next set now';
  // Once rest is over the ring is full again, around "Time for set 3".
  const offset = over ? 0 : 628.3 * (1 - (total ? remaining / total : 0));

  return (
    <div class={`w-screen rest-screen${over ? ' over' : ''}`}>
      <WorkoutHeader s={s} backLabel={nextName} onBack={() => endRest(s)} right={workTotal ? `Set ${workDone} of ${workTotal} logged` : undefined} />
      <div class="rest-top">
        <div class="rest-word">{over ? 'REST OVER' : 'REST'}</div>
        <div class="ring-wrap">
          <svg width="240" height="240" viewBox="0 0 240 240" role="img" aria-label={over ? 'Rest is over' : `${formatClock(remaining)} rest left`}>
            <defs>
              <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" style={{ stopColor: 'var(--ring-a)' }} />
                <stop offset="1" style={{ stopColor: 'var(--ring-b)' }} />
              </linearGradient>
            </defs>
            <circle cx="120" cy="120" r="100" fill="none" stroke="var(--surface-2)" stroke-width="14" />
            <circle
              cx="120"
              cy="120"
              r="100"
              fill="none"
              stroke="url(#ring)"
              stroke-width="14"
              stroke-linecap="round"
              stroke-dasharray="628.3"
              stroke-dashoffset={offset.toFixed(1)}
              transform="rotate(-90 120 120)"
            />
          </svg>
          <div class="ring-center">
            {over ? (
              <div class="rest-go" role="alert">
                {goLabel}
              </div>
            ) : (
              <>
                <div class="clock">{formatClock(remaining)}</div>
                <div class="small muted">of {formatClock(total)}</div>
              </>
            )}
          </div>
        </div>
        <div class="rest-btns">
          <button type="button" class="btn-plain" onClick={() => addRestTime(s, 30)}>
            +30 s
          </button>
          {!over && (
            <button type="button" class="btn-plain" onClick={() => endRest(s)}>
              Skip rest
            </button>
          )}
        </div>
        {workedEx.longRestOk && !over && worked.sets[worked.sets.length - 1]?.kind !== 'warmup' && <div class="small sub center">Still out of breath? Take up to 3 min.</div>}
      </div>

      <div class="w-body" style="padding-top:12px">
        {isFirstRestOfExercise(p, worked) && (
          <div class="water-chip">
            <IconDrop />
            <div class="water-chip-text">
              <b>A few sips of water now</b>
              <span>{s.waterMl ?? 0} ml this session</span>
            </div>
            <button type="button" class="btn-water" onClick={() => addWater(s)} aria-label={`Add ${SIP_ML} ml of water`}>
              +{SIP_ML} ml
            </button>
          </div>
        )}
        <div class="card">
          <div class="small muted">Up next</div>
          <div class="up-next">{nextTitle}</div>
          {nextSug && nextStep?.kind !== 'bike' && <div class="small sub" style="margin-top:4px">{nextSug.target}</div>}
        </div>
        {hint && (
          <div class="card hint-card">
            <span class="hint-icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
            </span>
            <span class="small sub">{hint}</span>
          </div>
        )}
        <div class="w-action">
          <button type="button" class={over ? 'btn-grad' : 'btn-idle'} onClick={() => endRest(s)}>
            {goLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- Finish ----------------

function FinishView({ s, settings }: { s: WorkoutSession; settings: AppSettings }) {
  const [pain, setPain] = useState<boolean | null>(null);
  const [hurt, setHurt] = useState<number[]>([]);
  const [unsure, setUnsure] = useState(false);
  const toggleHurt = (i: number) => {
    setUnsure(false);
    setHurt(hurt.includes(i) ? hurt.filter((x) => x !== i) : [...hurt, i]);
  };
  const [fixing, setFixing] = useState<number | null>(null);
  const [edit, setEdit] = useState<EditTarget | null>(null);
  const now = useNow(true, 1000);
  const workSets = s.exercises.reduce((n, e) => n + e.sets.filter((x) => x.kind === 'work' || x.kind === 'extraRight').length, 0);
  const skipped = s.exercises.filter((e) => e.skipped && e.sets.length < e.steps.length);

  const finish = () => {
    finishWorkout(s, pain === true, pain ? hurt : []);
    // Only when he can't say which exercise: then the whole week can be lighter.
    if (pain && hurt.length === 0) updateSettings((x) => ({ ...x, jointPainDate: s.date }));
    location.hash = '#/today';
    toast('Workout saved.');
  };

  return (
    <div class="w-screen">
      <WorkoutHeader s={s} backLabel="Today" />
      <div class="w-body">
        <h1 class="title">Workout done</h1>
        <div class="card">
          <div class="stats" style="margin-top:0">
            <span>
              <b>{elapsedText(now - s.startedAt)}</b>time
            </span>
            <span>
              <b>{workSets}</b>sets
            </span>
            <span>
              <b>{s.exercises.filter((e) => e.sets.some((x) => x.kind === 'work')).length}</b>exercises
            </span>
            {(s.waterMl ?? 0) > 0 && (
              <span>
                <b>{s.waterMl}</b>ml water
              </span>
            )}
          </div>
        </div>

        {s.sweat && <SweatAfter s={s} />}

        <h2 class="section">Next time</h2>
        <div class="ex-list">
          {s.exercises.map((e, i) => {
            if (!e.sets.some((x) => x.kind === 'work')) return null;
            return (
              <div class="card small">
                <b>{shownOf(e).name}</b>
                <div class="sub">
                  {practiceResult(e.sets.find((x) => x.guess !== undefined))}{' '}
                  {pain && hurt.includes(i) ? 'Next time: a bit lighter, with half the sets, because it hurt.' : progressionHint(contextFor(s, i, settings))}
                </div>
                <button type="button" class="link-btn" aria-expanded={fixing === i} onClick={() => setFixing(fixing === i ? null : i)}>
                  Change sets
                </button>
                {fixing === i && <LoggedSets s={s} exIndex={i} onEdit={setEdit} />}
              </div>
            );
          })}
        </div>
        {skipped.length > 0 && (
          <div class="small muted">
            Skipped: {skipped.map((e) => shownOf(e).name).join(', ')}.{' '}
            <button type="button" class="link-btn" style="padding:0;min-height:0" onClick={() => goToExercise(s, s.exercises.indexOf(skipped[0]!))}>
              Do it now
            </button>
          </div>
        )}

        <div>
          <div class="small" style="font-weight:600;margin-bottom:6px">
            Any joint pain today?
          </div>
          <div class="rir-chips choice" style="grid-template-columns:1fr 1fr">
            <button type="button" class={`rir-chip${pain === false ? ' on' : ''}`} onClick={() => setPain(false)}>
              No
            </button>
            <button type="button" class={`rir-chip${pain === true ? ' on' : ''}`} onClick={() => setPain(true)}>
              Yes
            </button>
          </div>
          {pain && (
            <div style="margin-top:10px">
              <div class="small" style="font-weight:600;margin-bottom:6px">
                Which exercises hurt?
              </div>
              <div class="pick-list">
                {s.exercises.map((e, i) =>
                  e.sets.some((x) => x.kind !== 'bike') ? (
                    <button type="button" class={`pick${hurt.includes(i) ? ' on' : ''}`} aria-pressed={hurt.includes(i)} onClick={() => toggleHurt(i)}>
                      <span>{shownOf(e).name}</span>
                      {hurt.includes(i) && <IconCheck size={16} />}
                    </button>
                  ) : null,
                )}
                <button
                  type="button"
                  class={`pick${unsure ? ' on' : ''}`}
                  aria-pressed={unsure}
                  onClick={() => {
                    setHurt([]);
                    setUnsure(!unsure);
                  }}
                >
                  <span>Not sure, or none of these</span>
                  {unsure && <IconCheck size={16} />}
                </button>
              </div>
              <div class="small sub" style="margin-top:6px">
                {unsure ? 'The app will offer a lighter week.' : 'Only these get lighter next time. The rest stays as planned.'}
              </div>
              <div class="small warning-text" style="margin-top:4px">Sharp pain, or pain at the old fracture sites: see a doctor or physiotherapist.</div>
            </div>
          )}
        </div>

        <div class="w-action">
          <button type="button" class="btn-grad" disabled={pain === null || (pain && !unsure && hurt.length === 0)} onClick={finish}>
            Finish workout
          </button>
        </div>
      </div>
      {edit && <EditSetSheet s={s} target={edit} settings={settings} onClose={() => setEdit(null)} />}
    </div>
  );
}

// ---------------- Sweat check (spec 5) ----------------

function parseBodyKg(text: string): number | null {
  const n = Number.parseFloat(text.replace(',', '.'));
  return Number.isFinite(n) && n >= 30 && n <= 250 ? Math.round(n * 10) / 10 : null;
}

function SweatBefore({ s, settings }: { s: WorkoutSession; settings: AppSettings }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const kg = parseBodyKg(text);
  if (s.sweat) {
    return (
      <div class="water-card">
        <IconDrop />
        <div>
          <b>Sweat check:</b> {formatKg(s.sweat.beforeKg)} kg before. Weigh again at the end, in the same clothes.{' '}
          <button type="button" class="link-btn" style="padding:0;min-height:0;display:inline" onClick={() => setSweatBefore(s, null)}>
            Cancel
          </button>
        </div>
      </div>
    );
  }
  if (!sweatCheckDue(getSessions(), s.date, settings.sweatSkippedOn)) return null;
  return (
    <div class="water-card sweat-card">
      <IconDrop />
      <div class="sweat-body">
        <div>
          <b>Monthly sweat check (optional).</b> Weigh yourself now and again after the workout, in the same clothes. Each kg you lose is about 1 litre of
          sweat.
        </div>
        {open ? (
          <div class="sweat-row">
            <input
              class="sweat-input"
              inputMode="decimal"
              aria-label="Your weight now, kg"
              placeholder="Weight, kg"
              value={text}
              onInput={(e) => setText((e.target as HTMLInputElement).value)}
            />
            <button type="button" class="btn-water" disabled={kg === null} onClick={() => kg !== null && setSweatBefore(s, kg)}>
              Save
            </button>
          </div>
        ) : (
          <div class="tag-row">
            <button type="button" class="btn-water" onClick={() => setOpen(true)}>
              Weigh now
            </button>
            <button type="button" class="btn-plain" onClick={() => updateSettings((x) => ({ ...x, sweatSkippedOn: s.date }))}>
              Not today
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function SweatAfter({ s }: { s: WorkoutSession }) {
  const sweat = s.sweat!;
  const [text, setText] = useState('');
  const [skipped, setSkipped] = useState(false);
  const kg = parseBodyKg(text);
  if (sweat.afterKg === undefined) {
    if (skipped) return null;
    return (
      <div class="water-card sweat-card">
        <IconDrop />
        <div class="sweat-body">
          <div>
            <b>Sweat check:</b> you were {formatKg(sweat.beforeKg)} kg before. Weigh yourself again now, in the same clothes and before you drink.
          </div>
          <div class="sweat-row">
            <input
              class="sweat-input"
              inputMode="decimal"
              aria-label="Your weight now, kg"
              placeholder="Weight, kg"
              value={text}
              onInput={(e) => setText((e.target as HTMLInputElement).value)}
            />
            <button type="button" class="btn-water" disabled={kg === null} onClick={() => kg !== null && setSweatAfter(s, kg)}>
              Save
            </button>
            <button type="button" class="btn-plain" onClick={() => setSkipped(true)}>
              Skip
            </button>
          </div>
        </div>
      </div>
    );
  }
  const r = sweatResult(sweat.beforeKg, sweat.afterKg, s.waterMl ?? 0);
  return (
    <div class="water-card">
      <IconDrop />
      <div>
        {r.lossKg <= 0 ? (
          <>
            <b>Sweat check:</b> no weight lost, so you drank enough. Keep it up.
          </>
        ) : (
          <>
            <b>Sweat check:</b> you lost {formatKg(r.lossKg)} kg ({r.percent}% of body weight), about {r.sweatL.toString()} L of sweat
            {(s.waterMl ?? 0) > 0 ? ` counting the ${s.waterMl} ml you drank` : ''}.{' '}
            {r.drinkMore
              ? 'That is more than 1%: drink a bit more during training, a few sips at every rest, and refill after.'
              : 'That is fine. Keep drinking a few sips at rests.'}
          </>
        )}
      </div>
    </div>
  );
}

// ---------------- Sheets ----------------

function ExercisesSheet({ s, settings, onEdit, onClose }: { s: WorkoutSession; settings: AppSettings; onEdit: (t: EditTarget) => void; onClose: () => void }) {
  const [fixing, setFixing] = useState<number | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [swapping, setSwapping] = useState<number | null>(null);
  const cur = s.exercises[s.current] as SessionExercise;
  return (
    <Sheet title={p.workouts[s.workout].name} onClose={onClose}>
      <div class="move-grid">
        {s.exercises.map((e, i) => {
          const ex = exerciseById(p, e.exerciseId);
          const shown = shownOf(e);
          const swaps = swapsFor(ex.id, settings.gym.smithMachine);
          const done = e.sets.length >= e.steps.length;
          const status = done ? 'Done' : e.skipped ? 'Skipped' : e.sets.length ? `${e.sets.length} of ${e.steps.length} logged` : 'To do';
          return (
            <div class="move-row">
              <span>
                <b>{shown.name}</b> <span class="muted small">{i === s.current ? 'Now' : status}</span>
                {shown.swap && <span class="muted small" style="display:block">Instead of {ex.name.toLowerCase()}</span>}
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
                  {shown.swap && (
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
        Machine busy? Do another exercise now and come back later, or swap it for today (before its first set). Swaps keep their own history, so your plan
        exercise is not affected. Skipped exercises can be done at the end.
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

