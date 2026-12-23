import { useEffect, useRef, useState } from 'preact/hooks';
import { DayContent } from '../components/DayContent';
import { IconChevronRight } from '../components/icons';
import { Sheet, toast } from '../components/ui';
import { WeekStrip } from '../components/WeekStrip';
import { formatLong, formatRange, weekdayName, type ISODate } from '../lib/dates';
import { dayTitle, sessionTitle } from '../lib/labels';
import { program as p } from '../lib/program';
import { href } from '../lib/route';
import {
  moveSession,
  programEnd,
  resetWeek,
  sessionsOn,
  warningsFor,
  weekDates,
  weekHasMoves,
  weekNumber,
} from '../lib/schedule';
import { updateSettings, type AppSettings } from '../lib/settings';
import type { Phase, SessionKey } from '../lib/types';
import { useToday } from './TodayPage';
import { dayStatus, finishedOn, isRunDone, isWorkoutDone } from '../lib/status';
import type { RunSession } from '../lib/run';
import type { WorkoutSession } from '../lib/workout';

export function PlanPage({ settings, sessions, runs }: { settings: AppSettings; sessions: WorkoutSession[]; runs: RunSession[] }) {
  const today = useToday();
  const currentWeek = weekNumber(settings, today);
  const end = programEnd(p, settings);
  const [openDate, setOpenDate] = useState<ISODate | null>(null);
  const currentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'center' });
  }, []);

  const inProgram = (d: ISODate) => d >= settings.startDate && d <= end;

  return (
    <div class="screen">
      <div>
        <div class="dateline">
          {formatRange(settings.startDate, end)} ·{' '}
          {currentWeek < 1 ? 'starts soon' : currentWeek > p.weeks ? 'finished' : `week ${currentWeek} of ${p.weeks}`}
        </div>
        <h1 class="title">Plan</h1>
      </div>
      <div class="small sub">
        {p.summary} Tap a day to see it or move it. <a href={href('settings')}>Start date and weekly days</a>
      </div>

      {p.phases.map((ph) => (
        <>
          <PhaseHead ph={ph} />
          {weeksOf(ph).map((w) => {
            const dates = weekDates(settings, w);
            const warnings = warningsFor(settings, dates, w > 1);
            const cls = ['week-card'];
            if (w === currentWeek) cls.push('current');
            if (w < currentWeek) cls.push('past');
            return (
              <div class={cls.join(' ')} ref={w === currentWeek ? currentRef : undefined}>
                <div class="week-head">
                  <span>
                    <b>Week {w}</b>
                    {w === currentWeek && <span class="now-pill">This week</span>}
                    {settings.lighterWeeks.includes(w) && <span class="now-pill">Lighter</span>}
                  </span>
                  <span class="muted">{formatRange(dates[0] ?? '', dates[6] ?? '')}</span>
                </div>
                <WeekStrip dates={dates} settings={settings} today={today} selected="" inProgram={inProgram} onSelect={setOpenDate} statusOf={(d) => dayStatus(settings, sessions, d, today, runs)} />
                {warnings.length > 0 && (
                  <div class="warn-list">
                    {warnings.map((wn) => (
                      <span>{wn.text}</span>
                    ))}
                  </div>
                )}
                {weekHasMoves(settings, w) && (
                  <button
                    type="button"
                    class="link-btn"
                    style="padding:0;min-height:36px"
                    onClick={() => {
                      updateSettings((s) => resetWeek(s, w));
                      toast(`Week ${w} is back to the usual days.`);
                    }}
                  >
                    Undo moves this week
                  </button>
                )}
              </div>
            );
          })}
        </>
      ))}

      {openDate && <DaySheet settings={settings} sessions={sessions} runs={runs} today={today} date={openDate} onClose={() => setOpenDate(null)} />}
    </div>
  );
}

function weeksOf(ph: Phase): number[] {
  return Array.from({ length: ph.toWeek - ph.fromWeek + 1 }, (_, i) => ph.fromWeek + i);
}

function PhaseHead({ ph }: { ph: Phase }) {
  const sets =
    ph.sets.rule === 'fixed' ? `${ph.sets.count} sets on every exercise` : ph.sets.rule === 'asWritten' ? 'Sets as written' : '+1 set on exercises with 3';
  const rir = ph.rir.min === ph.rir.max ? `about ${ph.rir.min}` : `${ph.rir.min}-${ph.rir.max}`;
  return (
    <div>
      <div class="phase-head">
        <h2>{ph.name} phase</h2>
        <span class="phase-sub">
          Weeks {ph.fromWeek}-{ph.toWeek}
        </span>
      </div>
      <div class="phase-sub">
        {sets} · {rir} reps in reserve · {ph.focus}
      </div>
    </div>
  );
}

function DaySheet({ settings, sessions, runs, today, date, onClose }: { settings: AppSettings; sessions: WorkoutSession[]; runs: RunSession[]; today: ISODate; date: ISODate; onClose: () => void }) {
  const end = programEnd(p, settings);
  const week = weekNumber(settings, date);
  const list = sessionsOn(settings, date);
  const [moving, setMoving] = useState<SessionKey | null>(null);
  const inProgram = date >= settings.startDate && date <= end;

  if (!inProgram) {
    return (
      <Sheet title={formatLong(date)} onClose={onClose}>
        <p class="sub">This day is outside the {p.weeks}-week program.</p>
      </Sheet>
    );
  }

  // Done sessions stay where they are, and nothing moves into the past.
  const movable = list.filter((k) => (k === 'run' ? !isRunDone(runs, date) : !isWorkoutDone(sessions, date, k)));
  const others = weekDates(settings, week).filter((d) => d !== date && d >= today);
  // A missed day from an earlier week can still come to today.
  if (date < today && !others.includes(today) && today <= end) others.push(today);

  function doMove(session: SessionKey, to: ISODate, mode: 'move' | 'swap') {
    updateSettings((s) => moveSession(s, date, session, to, mode));
    toast(mode === 'swap' ? `Swapped ${weekdayName(date)} and ${weekdayName(to)}.` : `Moved ${sessionTitle(p, session)} to ${weekdayName(to)}.`);
    onClose();
  }

  return (
    <Sheet title={`${formatLong(date)} · Week ${week}`} onClose={onClose}>
      <h1 class="title" style="font-size:26px">
        {dayTitle(p, list)}
      </h1>

      {finishedOn(sessions, date).map((s) => (
        <a class="history-row" href={href('history', s.id)}>
          <span>
            <b>{p.workouts[s.workout].name} done</b>
            <span class="small muted">See every set</span>
          </span>
          <IconChevronRight />
        </a>
      ))}

      {movable.length > 0 && others.length > 0 && (
        <div class="card">
          <div class="card-title">Move this day</div>
          {moving === null ? (
            <div class="tag-row" style="margin-top:6px">
              {movable.map((k) => (
                <button type="button" class="btn-outline" onClick={() => setMoving(k)}>
                  Move {sessionTitle(p, k)}
                </button>
              ))}
            </div>
          ) : (
            <div class="move-grid" style="margin-top:6px">
              <div class="small muted">Move {sessionTitle(p, moving)} to:</div>
              {others.map((d) => {
                const there = sessionsOn(settings, d);
                return (
                  <div class="move-row">
                    <span>
                      <b>{weekdayName(d)}</b> <span class="muted small">{there.length ? dayTitle(p, there) : 'Rest'}</span>
                    </span>
                    <span class="btns">
                      {there.length > 0 && date >= today && (
                        <button type="button" class="btn-plain" onClick={() => doMove(moving, d, 'swap')}>
                          Swap
                        </button>
                      )}
                      <button type="button" class="btn-outline" onClick={() => doMove(moving, d, 'move')}>
                        {there.length ? 'Add' : 'Move'}
                      </button>
                    </span>
                  </div>
                );
              })}
              <button type="button" class="link-btn" onClick={() => setMoving(null)}>
                Cancel
              </button>
              <div class="small muted">
                Only this week changes. Keep at least one day between gym sessions. To change every week, use Settings.
              </div>
            </div>
          )}
        </div>
      )}

      <DayContent p={p} settings={settings} date={date} week={week} />
    </Sheet>
  );
}
