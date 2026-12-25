import { IconBack } from '../components/icons';
import { BackupSection, GymSection, HomeSection, LighterWeeksSection, RestSection } from '../components/SettingsSections';
import type { WorkoutSession } from '../lib/workout';
import { formatLong, isValidISO, mondayOf, todayISO } from '../lib/dates';
import { program as p } from '../lib/program';
import { href } from '../lib/route';
import type { RunSession } from '../lib/run';
import { atHome, changeTemplate, defaultTemplate, normalizeStart, programEnd, templateStartsOn, templateWarnings } from '../lib/schedule';
import { updateSettings, type AppSettings, type ColorTheme } from '../lib/settings';
import type { SessionKey } from '../lib/types';

const THEMES: { id: ColorTheme; name: string; swatch: string }[] = [
  { id: 'deep', name: 'Deep Sea', swatch: 'linear-gradient(135deg, #34E0A1, #3B82F6)' },
  { id: 'bloom', name: 'Deep Sea Bloom', swatch: 'linear-gradient(135deg, #3B82F6, #8B5CF6, #EC4899)' },
];

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Rest' },
  { value: 'A', label: 'Workout A' },
  { value: 'B', label: 'Workout B' },
  { value: 'C', label: 'Workout C' },
  { value: 'run', label: 'Run' },
];

function toValue(list: SessionKey[]): string {
  return list.join('+');
}

function fromValue(v: string): SessionKey[] {
  return v ? (v.split('+') as SessionKey[]) : [];
}

export function SettingsPage({ settings, sessions, runs }: { settings: AppSettings; sessions: WorkoutSession[]; runs: RunSession[] }) {
  const today = todayISO();
  const monday = mondayOf(today);
  const trained = [...sessions, ...runs].some((x) => x.date >= monday && x.date <= today);
  const changeDays = (next: SessionKey[][]) => updateSettings((s) => changeTemplate(s, next, today, trained));
  const startsOn = templateStartsOn(settings, today);
  const end = programEnd(p, settings);
  const warnings = templateWarnings(settings.weekTemplate);
  const counts = new Map<SessionKey, number>();
  for (const d of settings.weekTemplate) for (const k of d) counts.set(k, (counts.get(k) ?? 0) + 1);
  const missing = (['A', 'B', 'C'] as const).filter((k) => !counts.get(k));
  const isDefault = JSON.stringify(settings.weekTemplate) === JSON.stringify(defaultTemplate(p));

  return (
    <div class="screen">
      <div class="topbar">
        <a class="icon-btn" href={href('today')} aria-label="Back to Today" style="margin-left:-12px">
          <IconBack />
        </a>
        <span />
      </div>
      <h1 class="title">Settings</h1>

      <a class="btn-plain" href={href('help')}>
        Help: install, timers, offline use
      </a>

      <h2 class="section">Program</h2>
      <div class="card" style="display:flex;flex-direction:column;gap:10px">
        <div class="sub small">{p.name}</div>
        {settings.segments?.length ? (
          <div class="small sub">
            {atHome(settings)
              ? `You train at home now, and the gym program waits. Switch back to Gym on Today and it carries on.`
              : `The gym program ends ${formatLong(end)}, counted without your weeks at home.`}
          </div>
        ) : (
          <>
            <div class="field">
              <label for="start">Start date (Monday of week 1)</label>
              <input
                id="start"
                class="input"
                type="date"
                value={settings.startDate}
                onChange={(e) => {
                  const v = (e.target as HTMLInputElement).value;
                  if (isValidISO(v)) updateSettings((s) => ({ ...s, startDate: normalizeStart(v) }));
                }}
              />
            </div>
            <div class="small muted">
              Week 1 starts {formatLong(settings.startDate)}. The program ends {formatLong(end)}. Weeks always start on a Monday; pick any day and
              the app uses the Monday of that week.
            </div>
          </>
        )}
      </div>

      <h2 class="section">Weekly days</h2>
      <div class="card" style="display:flex;flex-direction:column;gap:8px">
        <div class="small muted">These apply to every week from now on; days that have passed stay as they were. To move one day in one week, tap that day in the Plan tab.</div>
        {startsOn && (
          <div class="soft-card small">
            <b>Your new days start on {formatLong(startsOn)}.</b> This week stays as it is, because you already trained.
          </div>
        )}
        {settings.weekTemplate.map((list, i) => {
          const value = toValue(list);
          const known = OPTIONS.some((o) => o.value === value);
          return (
            <div class="day-select-row">
              <span>{DAY_NAMES[i]}</span>
              <select
                class="select"
                aria-label={`${DAY_NAMES[i]} session`}
                value={value}
                onChange={(e) => {
                  const next = fromValue((e.target as HTMLSelectElement).value);
                  changeDays(settings.weekTemplate.map((d, j) => (j === i ? next : d)));
                }}
              >
                {!known && <option value={value}>{list.map((k) => (k === 'run' ? 'Run' : `Workout ${k}`)).join(' + ')}</option>}
                {OPTIONS.map((o) => (
                  <option value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          );
        })}
        {(warnings.length > 0 || missing.length > 0) && (
          <div class="warn-list" style="margin-top:4px">
            {missing.map((k) => (
              <span>Workout {k} is not in your week.</span>
            ))}
            {warnings.map((w) => (
              <span>{w}</span>
            ))}
          </div>
        )}
        {!isDefault && (
          <button
            type="button"
            class="link-btn"
            onClick={() => changeDays(defaultTemplate(p))}
          >
            Back to the program's days (Mon A, Tue run, Wed B, Fri C, Sat run)
          </button>
        )}
      </div>

      <h2 class="section">Right arm</h2>
      <div class="card">
        <label class="toggle-row">
          <span>
            <b>Extra right-arm set</b>
            <span class="small muted" style="display:block">
              Weeks 1-{p.extraRightArmSet.untilWeek}: one extra right-arm-only set on the incline curl and the overhead triceps extension. At home: on the curl and the triceps extension, after your first workouts.
            </span>
          </span>
          <input
            type="checkbox"
            class="switch"
            checked={settings.extraRightArmSet}
            onChange={(e) => updateSettings((s) => ({ ...s, extraRightArmSet: (e.target as HTMLInputElement).checked }))}
          />
        </label>
      </div>

      <HomeSection settings={settings} />
      <GymSection settings={settings} />
      <RestSection settings={settings} />
      <LighterWeeksSection settings={settings} />
      <BackupSection settings={settings} sessions={sessions} />

      <h2 class="section">Colours</h2>
      <div class="card">
        <div class="theme-options">
          {THEMES.map((t) => (
            <button
              type="button"
              class="theme-option"
              aria-pressed={settings.colorTheme === t.id}
              onClick={() => updateSettings((s) => ({ ...s, colorTheme: t.id }))}
            >
              <span class="theme-swatch" style={{ background: t.swatch }} />
              {t.name}
            </button>
          ))}
        </div>
      </div>

      <h2 class="section">Research behind the plan</h2>
      <div class="card">
        <ul class="credits">
          {p.research.map((r) => (
            <li>
              <b>{r.topic}:</b> {r.url ? <a href={r.url}>{r.study}</a> : r.study}. {r.finding}.
            </li>
          ))}
        </ul>
      </div>

      <h2 class="section">About</h2>
      <div class="card small sub">
        Rep Coach, a personal app for the {p.name}. No account: everything you log stays on this phone. Version {__APP_VERSION__}.
      </div>
    </div>
  );
}
