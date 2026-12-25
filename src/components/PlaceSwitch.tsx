// "Gym or Home" on Today: from now on, or for one day.
import { useState } from 'preact/hooks';
import { mondayOf, type ISODate } from '../lib/dates';
import type { HomeKit } from '../lib/home';
import { program as p } from '../lib/program';
import type { RunSession } from '../lib/run';
import { atHome, lateReturn, resumeWeek, setPlaceDay, switchPlace, trainingOn, type GymDone, type Place } from '../lib/schedule';
import { updateSettings, type AppSettings } from '../lib/settings';
import type { WorkoutSession } from '../lib/workout';
import { IconCheck } from './icons';
import { BottleTips } from './HomeParts';
import { Sheet, toast } from './ui';

export const gymDone = (sessions: WorkoutSession[]): GymDone[] => sessions.filter((s) => s.finishedAt !== undefined && s.place !== 'home').map((s) => ({ date: s.date, week: s.week }));

const KIT: { id: keyof HomeKit; label: string }[] = [
  { id: 'band', label: 'Resistance band with a door anchor' },
  { id: 'bar', label: 'Pull-up bar' },
];

/** What he has at home. Used in the switch and in Settings. */
export function KitPicker({ kit }: { kit: HomeKit }) {
  return (
    <div class="pick-list">
      {KIT.map((k) => (
        <button type="button" class={`pick${kit[k.id] ? ' on' : ''}`} aria-pressed={kit[k.id]} onClick={() => updateSettings((s) => ({ ...s, homeKit: { ...s.homeKit, [k.id]: !s.homeKit[k.id] } }))}>
          <span>{k.label}</span>
          {kit[k.id] && <IconCheck size={16} />}
        </button>
      ))}
    </div>
  );
}

interface Props {
  settings: AppSettings;
  sessions: WorkoutSession[];
  runs: RunSession[];
  today: ISODate;
  /** A workout is open: the switch waits. */
  busy: boolean;
}

export function PlaceSwitch({ settings, sessions, runs, today, busy }: Props) {
  const [open, setOpen] = useState<Place | null>(null);
  const now = trainingOn(settings, today).place;
  const usual: Place = atHome(settings) ? 'home' : 'gym';
  const back = resumeWeek(p, settings, gymDone(sessions), today);

  const tap = (to: Place) => {
    if (to === now) return;
    if (busy) toast('Finish the workout that is open first.');
    else if (to === usual) {
      updateSettings((s) => setPlaceDay(s, today, to));
      toast(to === 'home' ? 'Back to home for today.' : 'Back to the gym for today.');
    } else setOpen(to);
  };
  const always = (to: Place) => {
    const anyDone = [...sessions, ...runs].some((x) => x.finishedAt !== undefined && x.date >= settings.startDate);
    updateSettings((s) => {
      const next = switchPlace(p, s, to, today, gymDone(sessions), anyDone);
      // Nothing done yet: the calendar starts this week, so notes about its old weeks go too.
      return anyDone ? next : { ...next, lighterWeeks: [], lighterDeclinedWeeks: [], weekChecks: [], kcalChecks: [], missedSkipped: [] };
    });
    setOpen(null);
    toast(to === 'home' ? 'You train at home now. The gym program waits.' : 'Back at the gym. Welcome!');
  };
  const once = (to: Place) => {
    updateSettings((s) => setPlaceDay(s, today, to));
    setOpen(null);
    toast(to === 'home' ? 'At home, only today.' : 'At the gym, only today.');
  };

  return (
    <>
      <div class="rir-chips choice" style="grid-template-columns:1fr 1fr" role="radiogroup" aria-label="Where you train">
        {(['gym', 'home'] as const).map((x) => (
          <button type="button" role="radio" aria-checked={now === x} class={`rir-chip${now === x ? ' on' : ''}`} onClick={() => tap(x)}>
            {x === 'gym' ? 'Gym' : 'Home'}
          </button>
        ))}
      </div>
      {open === 'home' && (
        <Sheet title="Train at home" onClose={() => setOpen(null)}>
          <p class="sub" style="margin:0">
            The same days and the same muscles, with exercises you can do at home. Your 12-week gym program waits{' '}
            {gymDone(sessions).some((x) => x.date >= settings.startDate) ? `at week ${back}` : 'and starts at week 1 when you go'}. Runs, food and weigh-ins carry on.
          </p>
          <div class="card small sub">
            <b>You need:</b> a strong backpack, a few bottles filled with sand or water, a sturdy chair and a wall.
            <div style="margin-top:6px">
              <BottleTips />
            </div>
          </div>
          <div class="small" style="font-weight:600">
            Do you also have one of these?
          </div>
          <KitPicker kit={settings.homeKit} />
          <div class="small muted">Not needed, but they train your back much better. You can change this later in Settings.</div>
          <button type="button" class="btn-save" onClick={() => always('home')}>
            At home from today
          </button>
          <button type="button" class="btn-outline" onClick={() => once('home')}>
            Only today
          </button>
        </Sheet>
      )}
      {open === 'gym' && (
        <Sheet title="Back at the gym" onClose={() => setOpen(null)}>
          <p class="sub" style="margin:0">
            {back === 1
              ? `You start at week 1 of ${p.weeks}: lighter weights and time to learn the lifts.`
              : mondayOf(today) === mondayOf(gymDone(sessions).pop()?.date ?? '1970-01-01')
                ? `You carry on in week ${back} of ${p.weeks}.`
                : `You carry on at week ${back} of ${p.weeks}, the last one you trained.`}{' '}
            {lateReturn(gymDone(sessions), today) && `Week ${back} begins on Monday, so it is a full week. The days until then are extra. `}
            If you have been away from the gym for 2 weeks or more, the first time back is lighter. What you did at home stays saved.
          </p>
          <button type="button" class="btn-save" onClick={() => always('gym')}>
            At the gym from today
          </button>
          <button type="button" class="btn-outline" onClick={() => once('gym')}>
            Only today
          </button>
        </Sheet>
      )}
    </>
  );
}
