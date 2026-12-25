import { useState } from 'preact/hooks';
import { EditSetSheet, LoggedSets, setValue, shownOf, type EditTarget } from '../components/SetEditor';
import { IconBack, IconChevronRight } from '../components/icons';
import { toast } from '../components/ui';
import { formatLong } from '../lib/dates';
import { program as p } from '../lib/program';
import { goBack, href } from '../lib/route';
import { feelText, type RunSession } from '../lib/run';
import { discardWorkout } from '../lib/workout-actions';
import type { AppSettings } from '../lib/settings';
import { elapsedText, setsText, stepLabel, workSetCount, type WorkoutSession } from '../lib/workout';

type Row = { at: number; workout: WorkoutSession; run?: undefined } | { at: number; run: RunSession; workout?: undefined };

/** Finished workouts and runs, newest first. */
export function historyRows(sessions: WorkoutSession[], runs: RunSession[]): Row[] {
  const a: Row[] = sessions.filter((s) => s.finishedAt !== undefined).map((workout) => ({ at: workout.startedAt, workout }));
  const b: Row[] = runs.filter((r) => r.finishedAt !== undefined).map((run) => ({ at: run.startedAt, run }));
  return [...a, ...b].sort((x, y) => y.at - x.at);
}

export function HistoryList({ rows }: { rows: Row[] }) {
  return (
    <div class="ex-list">
      {rows.map((r) => (
        <a class="history-row" href={r.workout ? href('history', r.workout.id) : href('run', r.run.id)}>
          <span>
            <b>{r.workout ? p.workouts[r.workout.workout].name : r.run.choice === 'bike' ? 'Bike' : 'Run'}</b>
            <span class="small muted">
              {formatLong(r.workout ? r.workout.date : r.run.date)} ·{' '}
              {r.workout
                ? `${r.workout.place === 'home' ? 'at home, ' : ''}${setsText(workSetCount(r.workout))}`
                : `${Math.max(1, Math.round((r.run.durationSec ?? 0) / 60))} min${r.run.feel ? `, ${feelText(r.run.feel)}` : ''}`}
            </span>
          </span>
          <IconChevronRight />
        </a>
      ))}
    </div>
  );
}

/** #/history lists everything done; #/history/<id> shows one workout, set by set, to look back or correct. */
export function HistoryPage({ settings, sessions, runs, param }: { settings: AppSettings; sessions: WorkoutSession[]; runs: RunSession[]; param: string }) {
  const s = param ? sessions.find((x) => x.id === param && x.finishedAt !== undefined) : undefined;
  const rows = historyRows(sessions, runs);
  return (
    <div class="screen">
      <div class="topbar">
        <button type="button" class="back-link" onClick={() => goBack(param ? 'history' : 'progress')}>
          <IconBack size={20} />
          Back
        </button>
      </div>
      {s ? (
        <PastWorkout key={s.id} s={s} settings={settings} />
      ) : (
        <>
          <h1 class="title">Past workouts</h1>
          {rows.length === 0 ? (
            <div class="card small muted">Everything you finish shows here, set by set. You can also correct a mistake.</div>
          ) : (
            <>
              <div class="sub small">Tap a workout to see every set, or to correct one.</div>
              <HistoryList rows={rows} />
            </>
          )}
        </>
      )}
    </div>
  );
}

function PastWorkout({ s, settings }: { s: WorkoutSession; settings: AppSettings }) {
  const [fixing, setFixing] = useState<number | null>(null);
  const [edit, setEdit] = useState<EditTarget | null>(null);
  const [confirm, setConfirm] = useState(false);
  const skipped = s.exercises.filter((e) => !e.sets.some((x) => x.kind !== 'bike'));
  return (
    <>
      <div>
        <div class="dateline">
          {formatLong(s.date)} · {s.place === 'home' ? 'At home' : `Week ${s.week}`}
          {s.lighter ? ' · lighter week' : ''}
        </div>
        <h1 class="title">{p.workouts[s.workout].name}</h1>
      </div>
      <div class="card">
        <div class="stats" style="margin-top:0">
          <span>
            <b>{elapsedText((s.finishedAt as number) - s.startedAt)}</b>time
          </span>
          <span>
            <b>{workSetCount(s)}</b>
            {workSetCount(s) === 1 ? 'set' : 'sets'}
          </span>
          {(s.waterMl ?? 0) > 0 && (
            <span>
              <b>{s.waterMl}</b>ml water
            </span>
          )}
        </div>
        {s.jointPain && <div class="small warning-text" style="margin-top:6px">You marked joint pain that day{s.exercises.some((e) => e.pain) ? `: ${s.exercises.filter((e) => e.pain).map((e) => shownOf(e).name).join(', ')}` : ''}.</div>}
      </div>
      <div class="ex-list">
        {s.exercises.map((e, i) => {
          if (skipped.includes(e)) return null;
          return (
            <div class="card past-exercise">
              <div class="past-head">
                <b>{shownOf(e).name}</b>
                <button type="button" class="btn-plain" aria-expanded={fixing === i} onClick={() => setFixing(fixing === i ? null : i)}>
                  {fixing === i ? 'Done' : 'Correct'}
                </button>
              </div>
              {fixing === i ? (
                <LoggedSets s={s} exIndex={i} onEdit={setEdit} />
              ) : (
                e.sets.map((x, j) => {
                  const step = e.steps[j];
                  if (x.kind === 'bike' || !step) return null;
                  return (
                    <div class={`past-set${x.kind === 'warmup' ? ' muted' : ''}`}>
                      <span>{stepLabel(step)}</span>
                      <span>{setValue(x, e)}</span>
                    </div>
                  );
                })
              )}
              {settings.exerciseNotes[e.key] && <div class="small muted">Your note: {settings.exerciseNotes[e.key]}</div>}
            </div>
          );
        })}
      </div>
      {skipped.length > 0 && <div class="small muted">Not done: {skipped.map((e) => shownOf(e).name).join(', ')}.</div>}
      <div class="small muted">{s.place === 'home' ? 'A correction also changes what the app suggests next time.' : 'A correction also changes the weights the app suggests next time.'}</div>
      {confirm ? (
        <div class="card small">
          Delete this workout and all its sets? This cannot be undone.
          <div class="tag-row" style="margin-top:8px">
            <button
              type="button"
              class="btn-plain"
              onClick={() => {
                discardWorkout(s);
                toast('Workout deleted.');
                location.hash = href('history');
              }}
            >
              Delete
            </button>
            <button type="button" class="btn-outline" onClick={() => setConfirm(false)}>
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <button type="button" class="link-btn" style="color:var(--muted)" onClick={() => setConfirm(true)}>
          Delete this workout
        </button>
      )}
      {edit && <EditSetSheet s={s} target={edit} settings={settings} onClose={() => setEdit(null)} />}
    </>
  );
}
