import { useEffect, useState } from 'preact/hooks';
import { DayContent, dayStats } from '../components/DayContent';
import { IconGear, IconPlay } from '../components/icons';
import { toast } from '../components/ui';
import { WeekStrip } from '../components/WeekStrip';
import { formatLong, todayISO, type ISODate } from '../lib/dates';
import { dayTitle, phaseLabel } from '../lib/labels';
import { phaseForWeek, program as p } from '../lib/program';
import { href } from '../lib/route';
import { programEnd, programProgress, sessionsOn, weekDates, weekNumber } from '../lib/schedule';
import type { AppSettings } from '../lib/settings';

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

export function TodayPage({ settings }: { settings: AppSettings }) {
  const today = useToday();
  const end = programEnd(p, settings);
  const status = today < settings.startDate ? 'before' : today > end ? 'after' : 'during';
  const defaultSelected = status === 'before' ? settings.startDate : today;
  const [selected, setSelected] = useState<ISODate>(defaultSelected);
  useEffect(() => setSelected(defaultSelected), [defaultSelected]);

  const inProgram = (d: ISODate) => d >= settings.startDate && d <= end;
  const week = Math.min(Math.max(weekNumber(settings, selected), 1), p.weeks);
  const phase = phaseForWeek(p, week);
  const list = inProgram(selected) ? sessionsOn(settings, selected) : [];
  const stats = inProgram(selected) ? dayStats(p, settings, selected, week) : null;
  const progress = Math.round(programProgress(p, settings, today) * 100);
  const isToday = selected === today;
  const showAction = isToday && status === 'during' && list.length > 0;
  const gymFirst = list.find((k) => k !== 'run');

  return (
    <div class={`screen${showAction ? ' has-action' : ''}`}>
      <div class="topbar">
        <div class="wordmark">REP COACH</div>
        <div class="topbar-right">
          {status !== 'after' && <span class="phase-chip">{phaseLabel(phase.name)}</span>}
          <a class="icon-btn" href={href('settings')} aria-label="Settings">
            <IconGear />
          </a>
        </div>
      </div>

      {status === 'after' ? (
        <AfterProgram end={end} />
      ) : (
        <>
          <div>
            <div class="dateline">
              {formatLong(selected)} · Week {week} of {p.weeks}
            </div>
            <h1 class="title">{inProgram(selected) ? dayTitle(p, list) : 'Before you start'}</h1>
          </div>

          {status === 'before' && (
            <div class="soft-card">
              Week 1 starts {formatLong(settings.startDate)}. Tap a day below to preview it.{' '}
              <a href={href('settings')}>Change start date</a>
            </div>
          )}

          <WeekStrip
            dates={weekDates(settings, week)}
            settings={settings}
            today={today}
            selected={selected}
            inProgram={inProgram}
            onSelect={setSelected}
          />

          {!isToday && status === 'during' && (
            <button type="button" class="link-btn" style="padding:0;min-height:32px" onClick={() => setSelected(today)}>
              Back to today
            </button>
          )}

          <div class="card">
            <div class="progress-head">
              <span>{p.weeks}-week program</span>
              <span>{status === 'before' ? 'Not started' : `${progress}%`}</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style={{ width: `${status === 'before' ? 0 : progress}%` }} />
            </div>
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
              {phase.name} phase, weeks {phase.fromWeek}-{phase.toWeek}: {phase.focus.toLowerCase()}.
            </div>
          </div>

          <DayContent p={p} settings={settings} date={selected} week={week} />
        </>
      )}

      {showAction && (
        <div class="action-bar">
          <button
            type="button"
            class="btn-grad"
            onClick={() =>
              toast(gymFirst ? 'The workout screen comes in the next update (milestone 2).' : 'The run timer comes in milestone 4.')
            }
          >
            <IconPlay />
            {gymFirst ? 'Start workout' : 'Start run'}
          </button>
        </div>
      )}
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
        All {p.weeks} weeks are done. Re-check body weight, measurements and lifts, then plan the next 12 weeks. You can also set a new start date
        in <a href={href('settings')}>Settings</a>.
      </div>
    </>
  );
}
