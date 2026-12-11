import { useEffect, useRef, useState } from 'preact/hooks';
import { IconBack, IconPlay } from '../components/icons';
import { toast } from '../components/ui';
import { formatShort, type ISODate } from '../lib/dates';
import { beep, unlockAudio, useNow, useWakeLock } from '../lib/device';
import { formatClock } from '../lib/engine';
import { program as p } from '../lib/program';
import { href } from '../lib/route';
import {
  elapsedSec,
  finishRun,
  maxSec,
  pauseRun,
  plannedRun,
  plannedSec,
  resumeRun,
  roundOf,
  runChoices,
  runMinutes,
  runPosition,
  twoHardInARow,
  type RunChoice,
  type RunFeel,
  type RunSession,
  type RunStep,
} from '../lib/run';
import { activeRun, deleteRun, saveRun } from '../lib/runs';
import { isGym, runIndexInWeek, sessionsOn, weekNumber } from '../lib/schedule';
import { newId } from '../lib/sessions';
import type { AppSettings } from '../lib/settings';
import { isWorkoutDone } from '../lib/status';
import type { WorkoutKey } from '../lib/types';
import type { WorkoutSession } from '../lib/workout';
import { useToday } from './TodayPage';

const BIG_WORD: Record<RunStep['kind'], string> = { walk: 'WALK', jog: 'JOG', fast: 'FASTER', bike: 'BIKE' };
const FEELS: { v: RunFeel; label: string }[] = [
  { v: 'easy', label: 'Easy' },
  { v: 'ok', label: 'OK' },
  { v: 'hard', label: 'Hard' },
];

function minutes(sec: number): string {
  return `${Math.max(1, Math.round(sec / 60))} min`;
}

function weekOf(settings: AppSettings, date: ISODate): number {
  return Math.min(Math.max(weekNumber(settings, date), 1), p.weeks);
}

export function RunPage({ settings, sessions, runs, param }: { settings: AppSettings; sessions: WorkoutSession[]; runs: RunSession[]; param: string }) {
  const active = activeRun(runs);
  if (active) return <RunTimer r={active} />;
  const done = param ? runs.find((r) => r.id === param && r.finishedAt !== undefined) : undefined;
  if (done) return <RunDone r={done} runs={runs} />;
  return <RunStart settings={settings} sessions={sessions} runs={runs} />;
}

function RunHeader({ label, right }: { label: string; right?: string }) {
  return (
    <div class="w-header">
      <a class="w-back" href={href('today')}>
        <IconBack size={20} />
        {label}
      </a>
      {right && <div class="w-meta">{right}</div>}
    </div>
  );
}

// ---------------- Before the run ----------------

function RunStart({ settings, sessions, runs }: { settings: AppSettings; sessions: WorkoutSession[]; runs: RunSession[] }) {
  const today = useToday();
  const week = weekOf(settings, today);
  const { index, count } = runIndexInWeek(settings, today);
  const suggestEasier = twoHardInARow(runs);
  const choices = runChoices(p, week, index >= 0 && index === count - 1, suggestEasier);
  const [choice, setChoice] = useState<RunChoice>(choices.includes('easier') ? 'easier' : 'plan');
  const picked = choices.includes(choice) ? choice : 'plan';
  const run = plannedRun(p, week, picked);
  const gymToday = sessionsOn(settings, today).filter(isGym) as WorkoutKey[];
  const gymLeft = gymToday.some((k) => !isWorkoutDone(sessions, today, k));
  const recent = runs.filter((r) => r.finishedAt !== undefined).slice(-8).reverse();

  const start = () => {
    unlockAudio();
    saveRun({ id: newId(), date: today, week, choice: run.choice, summary: run.summary, steps: run.steps, startedAt: Date.now(), pausedMs: 0 });
  };

  return (
    <div class="w-screen">
      <RunHeader label="Today" right={`Week ${week} of ${p.weeks}`} />
      <div class="w-body">
        <h1 class="title">{picked === 'bike' ? 'Bike instead' : "Today's run"}</h1>

        {gymLeft && (
          <div class="cue-card">
            <b>Gym is on today too.</b> Lift first and run afterwards, or keep them at least 6 hours apart.
          </div>
        )}
        {suggestEasier && (
          <div class="cue-card">
            <b>Your last two runs felt hard.</b> Repeating the easier run from the block before is a good idea. It is picked below; you can still
            choose the planned run.
          </div>
        )}

        <div class="run-choices" role="radiogroup" aria-label="Which run">
          {choices.map((c) => {
            const r = plannedRun(p, week, c);
            const on = c === picked;
            return (
              <button type="button" role="radio" aria-checked={on} class={`run-choice${on ? ' on' : ''}`} onClick={() => setChoice(c)}>
                <span class="run-choice-head">
                  <b>{r.title}</b>
                  <span class="muted">{runMinutes(r.steps)}</span>
                </span>
                <span class="small sub">{c === 'bike' ? `${r.summary}, if your legs feel beaten up.` : `${r.summary}.`}</span>
              </button>
            );
          })}
        </div>

        <div class="soft-card">{p.runNotes.easy}</div>
        <div class="small muted">
          The screen stays on and changes colour at every switch, with a beep. iPhone cannot beep while it is locked, so keep the app open. {p.runNotes.snack}
        </div>

        {recent.length > 0 && (
          <>
            <h2 class="section">Recent runs</h2>
            <div class="card run-log">
              {recent.map((r) => (
                <div class="run-log-row">
                  <span>
                    <b>{formatShort(r.date)}</b>
                    <span class="muted"> · {r.choice === 'bike' ? 'Bike' : `Week ${r.week}${r.choice === 'faster' ? ', faster' : r.choice === 'easier' ? ', easier' : ''}`}</span>
                  </span>
                  <span class="sub">
                    {minutes(r.durationSec ?? 0)}
                    {r.feel ? ` · ${FEELS.find((f) => f.v === r.feel)?.label}` : ''}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}

        <div class="w-action">
          <button type="button" class="btn-grad" onClick={start}>
            <IconPlay />
            {picked === 'bike' ? 'Start bike' : 'Start run'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- During the run ----------------

function RunTimer({ r }: { r: RunSession }) {
  const paused = r.pausedAt !== undefined;
  const now = useNow(!paused, 250);
  const wake = useWakeLock(true);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const elapsed = elapsedSec(r, now);
  const pos = runPosition(r.steps, elapsed);
  const total = maxSec(r.steps);
  const planned = plannedSec(r.steps);
  const key = `${pos.index}-${pos.extra}-${pos.complete}`;
  const lastKey = useRef(key);

  useEffect(() => {
    if (wake === 'unsupported' || wake === 'failed') toast('This phone could not keep the screen on. Set Auto-Lock to a longer time while you run.');
  }, [wake]);

  // Sound and buzz at every switch (only while the app is on screen).
  useEffect(() => {
    if (lastKey.current === key) return;
    lastKey.current = key;
    if (document.visibilityState === 'visible') beep();
  }, [key]);

  // Planned time over: save it and show how it went.
  useEffect(() => {
    if (pos.complete && !paused) {
      saveRun(finishRun(r, Date.now()));
      location.replace(href('run', r.id));
    }
  }, [pos.complete, paused, r]);

  const end = () => {
    saveRun(finishRun(r, Date.now()));
    location.replace(href('run', r.id));
  };

  const next = r.steps[pos.index + 1];
  const round = roundOf(r.steps, pos.index);
  const kind = paused ? 'paused' : pos.step.kind;
  const word = BIG_WORD[pos.step.kind];
  const showLabel = pos.step.label.toUpperCase() !== word;

  return (
    <div class={`run-screen run-${kind}`}>
      <div class="run-top">
        <span>{r.choice === 'bike' ? 'Easy bike' : `Week ${r.week} run`}</span>
        <span class="run-time">
          {formatClock(elapsed)} / {formatClock(pos.extra || total === planned ? total : planned)}
        </span>
      </div>
      <div class="run-bar" aria-hidden="true">
        <div style={{ width: `${Math.min(100, (elapsed / total) * 100)}%` }} />
      </div>

      <div class="run-main" aria-live="polite">
        <div class="run-word">{paused ? 'PAUSED' : word}</div>
        {showLabel && !paused && <div class="run-label">{pos.step.label}</div>}
        <div class="run-clock" role="timer" aria-label={`${formatClock(pos.remainingSec)} left`}>
          {formatClock(pos.remainingSec)}
        </div>
        {pos.extra ? (
          <div class="run-sub">Planned time done. Keep jogging easy if it feels good, or finish now.</div>
        ) : (
          round.of > 1 && (
            <div class="run-sub">
              {BIG_WORD[pos.step.kind].charAt(0) + BIG_WORD[pos.step.kind].slice(1).toLowerCase()} {round.n} of {round.of}
            </div>
          )
        )}
        {!pos.extra && (
          <div class="run-next">
            {next ? (
              <>
                Next: <b>{next.label}</b> {formatClock(next.sec)}
              </>
            ) : pos.step.maxSec ? (
              <>Then up to {minutes(pos.step.maxSec - pos.step.sec)} more if it feels easy</>
            ) : (
              'Last part'
            )}
          </div>
        )}
      </div>

      <div class="run-btns">
        {confirmEnd ? (
          <div class="run-confirm">
            <div>End now? The time so far is saved.</div>
            <div class="run-confirm-btns">
              <button type="button" class="run-btn" onClick={end}>
                End and save
              </button>
              <button type="button" class="run-btn ghost" onClick={() => setConfirmEnd(false)}>
                Keep going
              </button>
            </div>
            <button
              type="button"
              class="run-link"
              onClick={() => {
                deleteRun(r.id);
                location.replace(href('today'));
                toast('Run deleted.');
              }}
            >
              Started by mistake? Delete it
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              class="run-btn big"
              onClick={() => {
                unlockAudio();
                saveRun(paused ? resumeRun(r, Date.now()) : pauseRun(r, Date.now()));
              }}
            >
              {paused ? 'Resume' : 'Pause'}
            </button>
            <button type="button" class="run-btn ghost" onClick={() => (pos.extra ? end() : setConfirmEnd(true))}>
              {pos.extra ? 'Finish' : 'End run'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ---------------- After the run ----------------

function RunDone({ r, runs }: { r: RunSession; runs: RunSession[] }) {
  const [feel, setFeel] = useState<RunFeel | undefined>(r.feel);
  const hardStreak = feel === 'hard' && twoHardInARow(runs.map((x) => (x.id === r.id ? { ...x, feel } : x)));
  const canRepeat = plannedRun(p, r.week, 'easier').choice === 'easier';
  const bike = r.choice === 'bike';
  const duration = r.durationSec ?? 0;
  const short = duration < plannedSec(r.steps) - 60;

  const pick = (f: RunFeel) => {
    setFeel(f);
    saveRun({ ...r, feel: f });
  };

  return (
    <div class="w-screen">
      <RunHeader label="Today" />
      <div class="w-body">
        <h1 class="title">{bike ? 'Bike done' : 'Run done'}</h1>
        <div class="card">
          <div class="stats" style="margin-top:0">
            <span>
              <b>{formatClock(duration)}</b>time
            </span>
            <span>
              <b>{formatClock(plannedSec(r.steps))}</b>planned
            </span>
          </div>
          <div class="small muted" style="margin-top:6px">
            {r.summary}.{short ? ' Ended early, and that is fine: it still counts.' : ''}
          </div>
        </div>

        <div>
          <div class="small" style="font-weight:600;margin-bottom:6px">
            How did it feel?
          </div>
          <div class="rir-chips" style="grid-template-columns:repeat(3,minmax(0,1fr))" role="radiogroup" aria-label="How it felt">
            {FEELS.map((f) => (
              <button type="button" role="radio" aria-checked={feel === f.v} class={`rir-chip${feel === f.v ? ' on' : ''}`} onClick={() => pick(f.v)}>
                {f.label}
              </button>
            ))}
          </div>
          <div class="small muted" style="margin-top:6px">
            {p.runNotes.easy}
          </div>
        </div>

        {hardStreak && (
          <div class="cue-card">
            <b>Two hard runs in a row.</b>{' '}
            {canRepeat
              ? 'Next time, repeat the run from the block before. The run screen will pick it for you.'
              : 'Next time, slow the jogs right down until you could talk, or swap the run for 30 min on the bike.'}
          </div>
        )}
        {!bike && <div class="small muted">{p.runNotes.snack}</div>}

        <div class="w-action">
          <button
            type="button"
            class="btn-grad"
            disabled={!feel}
            onClick={() => {
              location.hash = '#/today';
              toast(bike ? 'Bike saved.' : 'Run saved.');
            }}
          >
            Done
          </button>
          {!feel && <div class="small muted center">Tap how it felt.</div>}
        </div>
      </div>
    </div>
  );
}

