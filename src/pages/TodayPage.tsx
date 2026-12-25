import { useEffect, useState } from 'preact/hooks';
import { DayContent, dayStats, homeMinutes, type EasyMap } from '../components/DayContent';
import { PlaceSwitch } from '../components/PlaceSwitch';
import { RecoveryCheck } from '../components/RecoveryCheck';
import { IconCheck, IconChevronRight, IconDrop, IconGear, IconPlay } from '../components/icons';
import { toast } from '../components/ui';
import { WeekStrip } from '../components/WeekStrip';
import { exportBackup } from '../lib/backup';
import { addDays, formatLong, todayISO, type ISODate } from '../lib/dates';
import { homeDone, homeEasier, homeItems, homeStage, nextHomeWorkout } from '../lib/home';
import { dayTitle, phaseLabel } from '../lib/labels';
import { historyKey, loadKind } from '../lib/engine';
import { phaseForWeek, program as p } from '../lib/program';
import { href } from '../lib/route';
import { addWorkout, atHome, beforeSwitch, isGym, lastWeek, moveSession, programEnd, programProgress, sessionsOn, trainingOn, weekDates, weekNumber } from '../lib/schedule';
import { activeSession, getSessions } from '../lib/sessions';
import { updateSettings, type AppSettings } from '../lib/settings';
import { backupDue, dayStatus, finishedOn, isRunDone, isWorkoutDone, lighterOffer, missedWorkout, recoveryCheckDue } from '../lib/status';
import { feelText, type RunSession } from '../lib/run';
import { activeRun, finishedRunsOn } from '../lib/runs';
import { drinkMoreAdvice } from '../lib/water';
import { measurementDue, pendingCheck, type DayLogs, type Measurement } from '../lib/body';
import { CheckCard, DailyLog, LogSummary, PantryReminder } from '../components/DailyLog';
import type { PlannedMeal } from '../lib/pantry';
import { applyUpdate, isInstalled, isIPhone, useUpdateReady } from '../lib/pwa';
import { sessionTitle } from '../lib/labels';
import { easierFor, setsText, workSetCount, type Easier } from '../lib/workout';
import type { SessionKey, WorkoutKey } from '../lib/types';
import { goToWorkout, startWorkout } from '../lib/workout-actions';
import type { WorkoutSession } from '../lib/workout';

/** Today's date, refreshed when the app comes back to the front (it may stay open overnight). */
export function useToday(): ISODate {
  const [today, setToday] = useState(todayISO());
  useEffect(() => {
    const on = () => document.visibilityState === 'visible' && setToday(todayISO());
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  return today;
}

function timeOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function TodayPage({
  settings,
  sessions,
  runs,
  days,
  measurements,
  planned,
}: {
  settings: AppSettings;
  sessions: WorkoutSession[];
  runs: RunSession[];
  days: DayLogs;
  measurements: Measurement[];
  planned: PlannedMeal[];
}) {
  const today = useToday();
  const updateReady = useUpdateReady();
  const end = programEnd(p, settings);
  const status = today < settings.startDate ? 'before' : today > end ? 'after' : 'during';
  const defaultSelected = status === 'before' ? settings.startDate : today;
  const [selected, setSelected] = useState<ISODate>(defaultSelected);
  useEffect(() => setSelected(defaultSelected), [defaultSelected]);

  const inProgram = (d: ISODate) => d >= settings.startDate && d <= end;
  // The week on the calendar, and the week of the gym program (they differ after time at home).
  const week = Math.min(Math.max(weekNumber(settings, selected), 1), lastWeek(p, settings));
  const training = trainingOn(settings, selected);
  const isHome = training.place === 'home';
  const phase = phaseForWeek(p, training.week);
  const list = inProgram(selected) ? sessionsOn(settings, selected) : [];
  const progress = Math.round(programProgress(p, settings, today) * 100);
  const isToday = selected === today;
  const active = activeSession(sessions);
  const gymToday = list.filter((k): k is WorkoutKey => k !== 'run');
  const nextGym = gymToday.find((k) => !isWorkoutDone(sessions, selected, k));
  const doneHere = finishedOn(sessions, selected);
  // What the next workout will lighten by itself: after a break, or where it hurt.
  const easier: [string, Easier][] =
    isToday && status === 'during' && nextGym && !active && !isHome
      ? p.workouts[nextGym].exercises.flatMap((ex): [string, Easier][] => {
          const kind = loadKind(ex, settings.gym);
          const e = easierFor(p, ex, kind, historyKey(ex, kind), settings.gym, sessions, today, training.week);
          return e ? [[ex.id, e]] : [];
        })
      : [];
  const easy: EasyMap = Object.fromEntries(easier.map(([id, e]) => [id, e.reason]));
  const stage = homeStage(sessions);
  const homeBreaks =
    isToday && status === 'during' && nextGym && !active && isHome
      ? homeItems(nextGym, settings.homeKit, stage.learning, settings.homeShort).map(({ ex }) => homeEasier(p, ex, settings.homeKit, sessions, today))
      : [];
  const breakDays = Math.max(0, ...[...easier.map(([, e]) => e), ...homeBreaks].map((e) => (e?.reason === 'break' ? e.days : 0)));
  const stats = inProgram(selected) ? dayStats(p, settings, selected, easy) : null;
  const minutes = isHome && nextGym && inProgram(selected) ? homeMinutes(p, settings, nextGym, selected) : null;
  const hasRun = list.includes('run');
  const runDone = isRunDone(runs, selected);
  const runsHere = finishedRunsOn(runs, selected);
  const running = activeRun(runs);
  const drinkMore = gymToday.length > 0 && drinkMoreAdvice(sessions);
  const offer = status === 'during' ? lighterOffer(p, settings, sessions, today) : null;
  const askWeek = status === 'during' && isToday && !active ? recoveryCheckDue(p, settings, sessions, today) : null;
  const missed = status === 'during' && !active ? missedWorkout(p, settings, sessions, today) : null;
  // Looking at a missed day: anything planned there and not done can come to today.
  const missedHere = status === 'during' && inProgram(selected) && selected < today && !beforeSwitch(settings, selected) ? list.filter((k) => (k === 'run' ? !runDone : !isWorkoutDone(sessions, selected, k))) : [];
  const doToday = (from: ISODate, k: SessionKey) => {
    updateSettings((s) => moveSession(s, from, k, today, 'move'));
    setSelected(today);
    toast(`${sessionTitle(p, k)} is on today.`);
  };
  // At home he can train on a day without a workout, unless he trained today or yesterday.
  const offerHome =
    isHome && isToday && status === 'during' && !active && !missed && gymToday.length === 0 && ![today, addDays(today, -1)].some((d) => finishedOn(sessions, d).length > 0)
      ? nextHomeWorkout(sessions, today, (k) => Array.from({ length: 7 }, (_, i) => addDays(today, i + 1)).find((d) => sessionsOn(settings, d).includes(k)) ?? null)
      : null;
  const showBackup = backupDue(settings, sessions, Date.now());
  const check = status === 'during' ? pendingCheck(p, settings, days, today, settings.kcalChecks) : null;
  const measureDue = status === 'during' && measurementDue(measurements, today);
  const canLog = inProgram(selected) && selected <= today;
  const restDay = list.length === 0;

  let action: { label: string; run: () => void } | null = null;
  if (active) {
    action = { label: 'Continue workout', run: goToWorkout };
  } else if (running) {
    action = { label: running.choice === 'bike' ? 'Continue bike' : 'Continue run', run: () => (location.hash = '#/run') };
  } else if (isToday && status === 'during' && nextGym) {
    action = {
      label: 'Start workout',
      run: () => {
        if (!startWorkout(nextGym, today, settings)) toast('Another workout is still open.');
      },
    };
  } else if (isToday && status === 'during' && hasRun && !runDone) {
    action = { label: 'Start run', run: () => (location.hash = '#/run') };
  }
  const runLink = isToday && status === 'during' && hasRun && !runDone && !running && action?.label === 'Start workout';

  return (
    <div class={`screen${action ? ' has-action' : ''}`}>
      <div class="topbar">
        <div class="wordmark">REP COACH</div>
        <div class="topbar-right">
          {status !== 'after' && <span class="phase-chip">{isHome ? 'At home' : phaseLabel(phase.name)}</span>}
          <a class="icon-btn" href={href('settings')} aria-label="Settings">
            <IconGear />
          </a>
        </div>
      </div>

      {updateReady && !active && !running && (
        <div class="soft-card offer-card">
          <span>
            <b>A new version is ready.</b> It takes a second, and your data stays.
          </span>
          <button type="button" class="btn-outline" style="align-self:flex-start" onClick={applyUpdate}>
            Update
          </button>
        </div>
      )}
      <InstallHint />

      {status === 'after' ? (
        <>
          <AfterProgram end={end} />
          <PlaceSwitch settings={settings} sessions={sessions} runs={runs} today={today} busy={active !== null || running !== null} />
        </>
      ) : (
        <>
          <div>
            <div class="dateline">
              {formatLong(selected)} · {isHome ? 'At home' : `Week ${Math.min(training.week, p.weeks)} of ${p.weeks}`}
            </div>
            <h1 class="title">{inProgram(selected) ? dayTitle(p, list) : 'Before you start'}</h1>
          </div>

          {(isToday || status === 'before') && <PlaceSwitch settings={settings} sessions={sessions} runs={runs} today={today} busy={active !== null || running !== null} />}

          {status === 'before' && (
            <div class="soft-card">
              Week 1 starts {formatLong(settings.startDate)}. Tap a day below to preview it.{' '}
              <a href={href('settings')}>Change start date</a>
            </div>
          )}

          {active && (
            <div class="soft-card">
              <b>{p.workouts[active.workout].name} is in progress</b> (started {timeOf(active.startedAt)}). Tap Continue workout to carry on.
            </div>
          )}

          <WeekStrip
            dates={weekDates(settings, week)}
            settings={settings}
            today={today}
            selected={selected}
            inProgram={inProgram}
            onSelect={setSelected}
            statusOf={(d) => dayStatus(settings, sessions, d, today, runs)}
          />

          {!isToday && status === 'during' && (
            <button type="button" class="link-btn" style="padding:0;min-height:32px" onClick={() => setSelected(today)}>
              Back to today
            </button>
          )}

          {missedHere.length > 0 && (
            <div class="cue-card offer-card">
              <span>
                <b>Not done on {formatLong(selected)}.</b>
                {missedHere.some(isGym) && sessionsOn(settings, today).some(isGym) && ' Today already has a gym workout, and two in one day is a lot. A free day is better.'}
              </span>
              <span class="tag-row">
                {missedHere.map((k) => (
                  <button type="button" class="btn-outline" onClick={() => doToday(selected, k)}>
                    Do {sessionTitle(p, k)} today
                  </button>
                ))}
              </span>
            </div>
          )}

          {missed && isToday && (
            <div class="cue-card offer-card">
              <span>
                <b>
                  You missed {p.workouts[missed.workout].name} on {formatLong(missed.date)}.
                </b>{' '}
                Today is free for it.
                {missed.nextTo === 'tomorrow' && ' You also have gym tomorrow. If you are still tired then, move that one a day later in Plan.'}
                {missed.nextTo === 'yesterday' && ' You trained yesterday, so tomorrow may be better if you are still sore.'}
              </span>
              <span class="tag-row">
                <button type="button" class="btn-outline" onClick={() => doToday(missed.date, missed.workout)}>
                  Do it today
                </button>
                <button type="button" class="btn-plain" onClick={() => updateSettings((s) => ({ ...s, missedSkipped: [...s.missedSkipped, `${missed.date}:${missed.workout}`].slice(-60) }))}>
                  Leave it out
                </button>
              </span>
            </div>
          )}

          {offerHome && (
            <div class="soft-card offer-card">
              <span>
                <b>{homeDone(sessions).length === 0 ? 'Want to start today?' : 'Feel like training today?'}</b> {hasRun && !runDone ? 'There is a run today. You can do a workout first, or do it instead.' : 'No workout is planned, but you can do one.'}
              </span>
              <button
                type="button"
                class="btn-outline"
                style="align-self:flex-start"
                onClick={() => {
                  updateSettings((s) => addWorkout(s, offerHome, today));
                  toast(`${p.workouts[offerHome].name} is on today.`);
                }}
              >
                Do {p.workouts[offerHome].name} today
              </button>
            </div>
          )}

          {check && <CheckCard check={check} settings={settings} />}

          {(isToday || status === 'before') && <PantryReminder planned={planned} settings={settings} today={today} />}

          {breakDays > 0 && (
            <div class="cue-card">
              {isHome ? (
                <>
                  <b>Welcome back after {breakDays} days.</b> Today is a bit easier, with half the sets, so you are not too sore. If it goes well, you are back where you were next
                  time.
                </>
              ) : (
                <>
                  <b>Welcome back{homeDone(sessions).length ? ' to the gym' : ''} after {breakDays} days.</b> Today is about {p.rules.break.dropPercent}% lighter, with half the sets, so you are not too sore. If it goes well, you
                  are back at your old weights next time.
                </>
              )}
            </div>
          )}

          {askWeek !== null && <RecoveryCheck week={askWeek} />}

          {offer && (
            <div class="cue-card offer-card">
              <span>
                {offer.reason === 'pain' ? (
                  <>
                    <b>You marked joint pain.</b> A lighter week helps: half the sets, same weights.
                  </>
                ) : offer.reason === 'tired' ? (
                  <>
                    <b>Last week was tiring.</b> A lighter week helps you recover: half the sets, same weights. You keep your strength.
                  </>
                ) : (
                  <>
                    <b>{offer.stalled} exercises stopped improving.</b> A lighter week with half the sets often gets things moving again.
                  </>
                )}
              </span>
              <span class="tag-row">
                <button
                  type="button"
                  class="btn-outline"
                  onClick={() => {
                    updateSettings((s) => ({ ...s, lighterWeeks: [...s.lighterWeeks, offer.week] }));
                    toast(`${offer.week === weekNumber(settings, today) ? 'This' : 'Next'} week is now a lighter week.`);
                  }}
                >
                  Make {offer.week === weekNumber(settings, today) ? 'this' : 'next'} week lighter
                </button>
                <button type="button" class="btn-plain" onClick={() => updateSettings((s) => ({ ...s, lighterDeclinedWeeks: [...s.lighterDeclinedWeeks, offer.week] }))}>
                  Not now
                </button>
              </span>
            </div>
          )}

          {doneHere.map((s) => (
            <a class="card done-card" href={href('history', s.id)}>
              <span style="color:var(--accent);display:flex">
                <IconCheck size={22} />
              </span>
              <span class="small" style="flex:1">
                <b>{p.workouts[s.workout].name} done</b> at {timeOf(s.finishedAt as number)},{' '}
                {setsText(workSetCount(s))}. Tap to see them.
              </span>
              <IconChevronRight />
            </a>
          ))}

          <div class="card">
            {isHome ? (
              <div class="progress-head">
                <span>Workouts at home</span>
                <span>{homeDone(sessions).length} done</span>
              </div>
            ) : (
              <>
                <div class="progress-head">
                  <span>{p.weeks}-week program</span>
                  <span>{status === 'before' ? 'Not started' : `${progress}%`}</span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" style={{ width: `${status === 'before' ? 0 : progress}%` }} />
                </div>
              </>
            )}
            {minutes && selected >= today && (
              <div class="rir-chips choice" style="grid-template-columns:1fr 1fr;margin:8px 0" role="radiogroup" aria-label="How long">
                {[false, true].map((short) => (
                  <button type="button" role="radio" aria-checked={settings.homeShort === short} class={`rir-chip${settings.homeShort === short ? ' on' : ''}`} onClick={() => updateSettings((s) => ({ ...s, homeShort: short }))}>
                    {short ? `Short, ${minutes.short} min` : `Full, ${minutes.full} min`}
                  </button>
                ))}
              </div>
            )}
            {stats && (
              <div class="stats">
                {stats.exercises > 0 && (
                  <span>
                    <b>{stats.exercises}</b>exercises
                  </span>
                )}
                {stats.hardSets > 0 && (
                  <span>
                    <b>{stats.hardSets}</b>sets
                  </span>
                )}
                <span>
                  <b>~{stats.minutesMax ? `${stats.minutes}-${stats.minutesMax}` : stats.minutes}</b>min
                </span>
              </div>
            )}
            <div class="small muted" style="margin-top:8px">
              {isHome ? (
                <>
                  {stage.learning && `Your first ${homeDone(sessions).length + stage.left} workouts are for learning the moves, with fewer sets. `}
                  {stage.volume && !settings.homeShort && 'You have the basics now, so the big exercises get one more set. '}
                  {atHome(settings) && `Your gym program waits at week ${training.week}. `}
                  <a href={href('help', 'home')}>
                    How it works
                  </a>
                </>
              ) : (
                <>
                  {phase.name} phase, weeks {phase.fromWeek}-{phase.toWeek}: {phase.focus.toLowerCase()}.
                </>
              )}
            </div>
          </div>

          {runsHere.map((r) => (
            <div class="card" style="display:flex;gap:10px;align-items:center">
              <span style="color:var(--accent);display:flex">
                <IconCheck size={22} />
              </span>
              <span class="small">
                <b>{r.choice === 'bike' ? 'Bike done' : 'Run done'}</b> at {timeOf(r.finishedAt as number)}, {Math.max(1, Math.round((r.durationSec ?? 0) / 60))} min
                {r.feel ? `, ${feelText(r.feel)}` : ''}.
              </span>
            </div>
          ))}

          {drinkMore && (
            <div class="water-card">
              <IconDrop />
              <div>
                <b>Your sweat checks:</b> you often lose more than 1% of your body weight in a workout. Drink a bit more: a few sips at every rest.
              </div>
            </div>
          )}

          {canLog && !restDay && <LogSummary date={selected} days={days} planned={planned} settings={settings} isToday={isToday} />}

          <DayContent p={p} settings={settings} date={selected} runLink={runLink} easy={easy} />

          {canLog && restDay && <DailyLog date={selected} days={days} planned={planned} settings={settings} isToday={isToday} />}

          {measureDue && isToday && (
            <div class="soft-card">
              <b>Measurements and photos are due.</b> Waist, chest and both upper arms, every 4 weeks. <a href={href('progress')}>Add them in Progress</a>
            </div>
          )}

          {showBackup && (
            <div class="card offer-card">
              <span class="small sub">
                <b>Back up your workouts.</b> iPhone can clear website data, so save a backup file about once a week.
              </span>
              <button
                type="button"
                class="btn-outline"
                style="align-self:flex-start"
                onClick={async () => {
                  if (await exportBackup(settings, getSessions())) {
                    updateSettings((s) => ({ ...s, lastBackupAt: Date.now() }));
                    toast('Backup saved.');
                  }
                }}
              >
                Save a backup now
              </button>
            </div>
          )}
        </>
      )}

      {action && (
        <div class="action-bar">
          <button type="button" class="btn-grad" onClick={action.run}>
            <IconPlay />
            {action.label}
          </button>
        </div>
      )}
    </div>
  );
}

const HINT_KEY = 'rep-coach-install-hint';

/** In Safari on the iPhone only: how to put the app on the Home Screen. */
function InstallHint() {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HINT_KEY) === 'hidden';
    } catch {
      return true;
    }
  });
  if (hidden || !isIPhone() || isInstalled()) return null;
  return (
    <div class="soft-card offer-card">
      <span>
        <b>Put Rep Coach on your Home Screen.</b> It then opens full screen and keeps your data safer.
      </span>
      <span class="tag-row">
        <a class="btn-outline" href={href('help', 'install')}>
          Show me how
        </a>
        <button
          type="button"
          class="btn-plain"
          onClick={() => {
            setHidden(true);
            try {
              localStorage.setItem(HINT_KEY, 'hidden');
            } catch {
              // Hidden until the page is opened again.
            }
          }}
        >
          Not now
        </button>
      </span>
    </div>
  );
}

function AfterProgram({ end }: { end: ISODate }) {
  return (
    <>
      <div>
        <div class="dateline">Finished {formatLong(end)}</div>
        <h1 class="title">Program complete</h1>
      </div>
      <div class="card sub">
        All {p.weeks} weeks are done. Check your body weight, measurements and lifts, then plan the next 12 weeks. You can also set a new start date
        in <a href={href('settings')}>Settings</a>.
      </div>
    </>
  );
}
