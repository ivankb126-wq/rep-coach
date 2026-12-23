import { useState } from 'preact/hooks';
import { dayTotals, kcalChangeFor, kcalTarget, sevenDayAverage, type DayLog, type DayLogs, type TwoWeekCheck } from '../lib/body';
import { formatLong, type ISODate } from '../lib/dates';
import { formatKg } from '../lib/engine';
import { updateDay } from '../lib/log';
import { clearPlanned, isEaten, pantryReminder, plannedEntryId, plannedFor, togglePlanned, type PlannedMeal } from '../lib/pantry';
import { program as p } from '../lib/program';
import { href } from '../lib/route';
import { newId } from '../lib/sessions';
import { updateSettings, type AppSettings } from '../lib/settings';
import { IconCheck, IconChevronRight, IconClose } from './icons';
import { RecipePicker } from './PantryMeals';
import { toast } from './ui';

const n = p.nutrition;

function parseNum(text: string, lo: number, hi: number): number | null {
  const v = Number.parseFloat(text.replace(',', '.'));
  return Number.isFinite(v) && v >= lo && v <= hi ? v : null;
}

/** Progress ring for protein or calories. */
export function Ring({ value, target, label, unit, color, size = 76 }: { value: number; target: number; label: string; unit: string; color: string; size?: number }) {
  const r = size / 2 - 6;
  const c = 2 * Math.PI * r;
  const share = Math.min(1, target > 0 ? value / target : 0);
  return (
    <div class="ring-stat">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" stroke-width="8" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          stroke-width="8"
          stroke-linecap="round"
          stroke-dasharray={c.toFixed(1)}
          stroke-dashoffset={(c * (1 - share)).toFixed(1)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div>
        <div class="ring-stat-label">{label}</div>
        <div class="ring-stat-value">
          {value.toLocaleString('en-GB')}
          {unit && <span> {unit}</span>}
        </div>
      </div>
    </div>
  );
}

export function FoodRings({ date, days, settings, size }: { date: ISODate; days: DayLogs; settings: AppSettings; size?: number }) {
  const t = dayTotals(p, days[date]);
  const kcal = kcalTarget(p, settings);
  return (
    <div class="ring-row">
      <Ring value={t.proteinG} target={n.proteinG.min} label={`Protein, aim ${n.proteinG.min}-${n.proteinG.max} g`} unit="g" color="var(--accent)" size={size} />
      <Ring value={t.kcal} target={kcal} label={`Calories, aim ${kcal.toLocaleString('en-GB')}`} unit="" color="var(--water-icon)" size={size} />
    </div>
  );
}

// ---------------- The full log for one day ----------------

export function DailyLog({ date, days, planned, settings, isToday }: { date: ISODate; days: DayLogs; planned: PlannedMeal[]; settings: AppSettings; isToday: boolean }) {
  const log = days[date] ?? {};
  const fromPantry = plannedFor(planned, date, log);
  // A Pantry Planner meal takes the place of the program's meal at that time of day.
  const template = n.meals.filter((m) => !fromPantry.some((x) => x.slot === m.id));
  const order = (slot: string) => ['breakfast', 'lunch', 'snack', 'dinner', 'dessert'].indexOf(slot);
  const rows = [...template.map((meal) => ({ slot: meal.id, meal, plan: null })), ...fromPantry.map((plan) => ({ slot: plan.slot as string, meal: null, plan }))].sort(
    (a, b) => order(a.slot) - order(b.slot),
  );
  return (
    <>
      <WeighIn date={date} days={days} isToday={isToday} />

      <h2 class="section">Food</h2>
      <div class="card">
        <FoodRings date={date} days={days} settings={settings} />
      </div>
      <div class="meal-list">
        {rows.map(({ meal: m, plan }) => {
          if (plan) return <PlannedRow date={date} meal={plan} on={isEaten(log, plan)} />;
          if (!m) return null;
          const on = log.meals?.includes(m.id) ?? false;
          return (
            <button
              type="button"
              role="checkbox"
              aria-checked={on}
              class={`meal-row${on ? ' on' : ''}`}
              onClick={() =>
                updateDay(date, (d) => {
                  const meals = on ? (d.meals ?? []).filter((x) => x !== m.id) : [...(d.meals ?? []), m.id];
                  const next: DayLog = { ...d, meals };
                  if (meals.length === 0) delete next.meals;
                  return next;
                })
              }
            >
              <span class="meal-check" aria-hidden="true">
                {on && <IconCheck size={16} />}
              </span>
              <span class="meal-text">
                <span class="meal-head">
                  <b>{m.name}</b>
                  <span class="muted">
                    {m.kcal} kcal · {m.proteinG} g
                  </span>
                </span>
                <span class="small muted">{m.example}</span>
              </span>
            </button>
          );
        })}
      </div>
      <Extras date={date} days={days} settings={settings} hide={fromPantry.map(plannedEntryId)} />
      <a class="pantry-link" href={href('meals')}>
        <span>{planned.some((m) => m.date >= date) ? 'Meals from Pantry Planner' : 'Plan your meals with Pantry Planner'}</span>
        <IconChevronRight />
      </a>

      <h2 class="section">Recovery</h2>
      <button
        type="button"
        role="checkbox"
        aria-checked={log.creatine === true}
        class={`meal-row${log.creatine ? ' on' : ''}`}
        onClick={() =>
          updateDay(date, (d) => {
            const next = { ...d };
            if (d.creatine) delete next.creatine;
            else next.creatine = true;
            return next;
          })
        }
      >
        <span class="meal-check" aria-hidden="true">
          {log.creatine && <IconCheck size={16} />}
        </span>
        <span class="meal-text">
          <b>Creatine</b>
          <span class="small muted">
            {n.creatineG.min}-{n.creatineG.max} g, any time of day. Every day keeps your muscles topped up.
          </span>
        </span>
      </button>
      <Sleep date={date} hours={log.sleepH} />
    </>
  );
}

const SLOT_NAME: Record<PlannedMeal['slot'], string> = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Snack', dinner: 'Dinner', dessert: 'Dessert' };

function PlannedRow({ date, meal, on }: { date: ISODate; meal: PlannedMeal; on: boolean }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} class={`meal-row${on ? ' on' : ''}`} onClick={() => updateDay(date, (d) => togglePlanned(d, meal))}>
      <span class="meal-check" aria-hidden="true">
        {on && <IconCheck size={16} />}
      </span>
      <span class="meal-text">
        <span class="meal-head">
          <b>{SLOT_NAME[meal.slot]}</b>
          <span class="muted">
            {meal.kcal} kcal · {meal.proteinG} g
          </span>
        </span>
        <span class="small muted">{meal.title}</span>
      </span>
    </button>
  );
}

function WeighIn({ date, days, isToday }: { date: ISODate; days: DayLogs; isToday: boolean }) {
  const kg = days[date]?.weightKg;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const value = parseNum(text, 30, 250);
  const avg = sevenDayAverage(days, date);

  const save = () => {
    if (value === null) return;
    updateDay(date, (d) => ({ ...d, weightKg: Math.round(value * 10) / 10 }));
    setEditing(false);
    setText('');
  };

  return (
    <div class="card weigh-card">
      <div class="card-title">{isToday ? 'Morning weight' : 'Weight'}</div>
      {kg !== undefined && !editing ? (
        <div class="weigh-row">
          <span class="weigh-big">{kg.toFixed(1)} kg</span>
          <span class="small muted" style="flex:1">
            {avg && avg.count > 1 ? `7-day average ${avg.avgKg.toFixed(1)} kg` : 'The average shows after a few weigh-ins.'}
          </span>
          <button
            type="button"
            class="btn-plain"
            onClick={() => {
              setText(kg.toFixed(1));
              setEditing(true);
            }}
          >
            Change
          </button>
        </div>
      ) : (
        <>
          <div class="sweat-row">
            <input
              class="sweat-input"
              inputMode="decimal"
              aria-label="Weight, kg"
              placeholder="Weight, kg"
              value={text}
              onInput={(e) => setText((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => e.key === 'Enter' && save()}
            />
            <button type="button" class="btn-outline" disabled={value === null} onClick={save}>
              Save
            </button>
            {kg !== undefined && (
              <button
                type="button"
                class="btn-plain"
                onClick={() => {
                  updateDay(date, (d) => {
                    const next = { ...d };
                    delete next.weightKg;
                    return next;
                  });
                  setEditing(false);
                }}
              >
                Remove
              </button>
            )}
          </div>
          <div class="small muted" style="margin-top:6px">
            After the toilet, before you eat or drink. Single days jump around with water; the app looks at the 7-day average.
          </div>
        </>
      )}
    </div>
  );
}

function Extras({ date, days, settings, hide }: { date: ISODate; days: DayLogs; settings: AppSettings; hide: string[] }) {
  // Ticked Pantry Planner meals already show in the meal list.
  const extras = (days[date]?.extras ?? []).filter((e) => !hide.includes(e.id));
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [kcalText, setKcalText] = useState('');
  const [proteinText, setProteinText] = useState('');
  const kcal = parseNum(kcalText, 0, 5000);
  const protein = proteinText.trim() === '' ? 0 : parseNum(proteinText, 0, 300);
  const ok = kcal !== null && protein !== null && (kcal > 0 || protein > 0);

  const add = () => {
    if (!ok || kcal === null || protein === null) return;
    updateDay(date, (d) => ({ ...d, extras: [...(d.extras ?? []), { id: newId(), name: name.trim() || 'Extra food', kcal: Math.round(kcal), proteinG: Math.round(protein) }] }));
    setName('');
    setKcalText('');
    setProteinText('');
    setOpen(false);
  };

  return (
    <>
      {extras.length > 0 && (
        <div class="card run-log">
          {extras.map((e) => (
            <div class="run-log-row" style="align-items:center">
              <span>{e.name}</span>
              <span class="sub" style="display:flex;align-items:center;gap:4px">
                {e.kcal} kcal · {e.proteinG} g
                <button
                  type="button"
                  class="icon-btn"
                  aria-label={`Remove ${e.name}`}
                  onClick={() => updateDay(date, (d) => {
                      const left = (d.extras ?? []).filter((x) => x.id !== e.id);
                      const next: DayLog = { ...d, extras: left };
                      if (left.length === 0) delete next.extras;
                      return next;
                    })}
                >
                  <IconClose size={18} />
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
      {open ? (
        <div class="card add-food">
          <input class="sweat-input" aria-label="What you ate (optional)" placeholder="What you ate (optional)" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          <div class="sweat-row">
            <input class="sweat-input" inputMode="numeric" aria-label="Calories, kcal" placeholder="kcal" value={kcalText} onInput={(e) => setKcalText((e.target as HTMLInputElement).value)} />
            <input class="sweat-input" inputMode="numeric" aria-label="Protein, g" placeholder="Protein g" value={proteinText} onInput={(e) => setProteinText((e.target as HTMLInputElement).value)} />
          </div>
          <div class="tag-row">
            <button type="button" class="btn-outline" disabled={!ok} onClick={add}>
              Add
            </button>
            <button type="button" class="btn-plain" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div class="tag-row">
          <button type="button" class="btn-plain" onClick={() => setPicking(true)}>
            Add a recipe
          </button>
          <button type="button" class="btn-plain" onClick={() => setOpen(true)}>
            Add other food
          </button>
        </div>
      )}
      {picking && <RecipePicker date={date} days={days} settings={settings} onClose={() => setPicking(false)} />}
    </>
  );
}

function Sleep({ date, hours }: { date: ISODate; hours: number | undefined }) {
  const set = (h: number | undefined) =>
    updateDay(date, (d) => {
      const next = { ...d };
      if (h === undefined) delete next.sleepH;
      else next.sleepH = Math.min(14, Math.max(0, h));
      return next;
    });
  const low = hours !== undefined && hours < n.sleepH.min;
  return (
    <div class="card">
      <div class="weigh-row">
        <div style="flex:1">
          <b>Sleep last night</b>
          <div class="small muted">
            Aim for {n.sleepH.min}-{n.sleepH.max} hours. Muscle is built while you sleep.
          </div>
        </div>
        <div class="sleep-stepper">
          <button type="button" class="step-btn" aria-label="Less sleep" onClick={() => set((hours ?? 7.5) - 0.5)}>
            −
          </button>
          <span class={`sleep-value${low ? ' warning-text' : ''}`} aria-live="polite">
            {hours === undefined ? '--' : `${formatKg(hours)} h`}
          </span>
          <button type="button" class="step-btn" aria-label="More sleep" onClick={() => set((hours ?? 6.5) + 0.5)}>
            +
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- Small pieces for Today and Progress ----------------

/** Compact card on Today: rings and weigh-in, with a link to the full log. */
export function LogSummary({ date, days, planned, settings, isToday }: { date: ISODate; days: DayLogs; planned: PlannedMeal[]; settings: AppSettings; isToday: boolean }) {
  const log = days[date] ?? {};
  const next = plannedFor(planned, date, log).find((m) => !isEaten(log, m));
  const bits = [
    log.weightKg !== undefined ? `${formatKg(log.weightKg)} kg` : isToday ? 'No weigh-in yet' : 'No weigh-in',
    log.creatine ? 'creatine taken' : 'no creatine yet',
    log.sleepH !== undefined ? `${formatKg(log.sleepH)} h sleep` : null,
  ].filter(Boolean);
  return (
    <a class="card log-summary" href={href('log', date)}>
      <div class="progress-head" style="margin-bottom:6px">
        <span>Food and body</span>
        <span style="color:var(--accent)">Open daily log</span>
      </div>
      <FoodRings date={date} days={days} settings={settings} size={56} />
      {next && isToday && (
        <div class="small sub" style="margin-top:6px">
          <b>{SLOT_NAME[next.slot]}:</b> {next.title}
        </div>
      )}
      <div class="small muted" style="margin-top:6px">{bits.join(' · ')}</div>
    </a>
  );
}

/** Keeps the two apps in step: a new target to send, or a week that has run out. */
export function PantryReminder({ planned, settings, today }: { planned: PlannedMeal[]; settings: AppSettings; today: ISODate }) {
  const kcal = kcalTarget(p, settings);
  const r = pantryReminder(settings.pantryKcalSent, kcal, planned, today);
  if (!r) return null;
  // Hiding means: stop reminding until the link is used again.
  const hide = () => (r.kind === 'target' ? updateSettings((s) => ({ ...s, pantryKcalSent: null })) : clearPlanned());
  return (
    <div class="cue-card offer-card">
      <span>
        {r.kind === 'target' ? (
          <>
            <b>Pantry Planner still plans for {r.sent.toLocaleString('en-GB')} kcal.</b> Your target is now {kcal.toLocaleString('en-GB')}.
          </>
        ) : (
          <>
            <b>Your Pantry Planner week ended on {formatLong(r.date)}.</b> Make a new plan there and paste it here.
          </>
        )}
      </span>
      <span class="tag-row">
        <a class="btn-outline" href={href('meals')}>
          {r.kind === 'target' ? 'Send the new target' : 'Paste my week'}
        </a>
        <button type="button" class="btn-plain" onClick={hide}>
          Hide
        </button>
      </span>
    </div>
  );
}

/** The 2-week body weight check (spec 7), with one clear instruction. */
export function CheckCard({ check, settings }: { check: TwoWeekCheck; settings: AppSettings }) {
  const target = kcalTarget(p, settings);
  const change = kcalChangeFor(check.advice);
  const rate = `${check.ratePerWeek >= 0 ? '+' : ''}${formatKg(check.ratePerWeek)} kg a week`;
  const answer = (apply: boolean) => {
    updateSettings((s) => ({ ...s, kcalChecks: [...s.kcalChecks, check.week], kcalExtra: apply ? s.kcalExtra + change : s.kcalExtra }));
    if (apply && change !== 0) toast(`New target: ${(target + change).toLocaleString('en-GB')} kcal a day.${settings.pantryKcalSent !== null ? ' Send it to Pantry Planner too.' : ''}`);
  };
  return (
    <div class={check.advice === 'onTarget' ? 'soft-card offer-card' : 'cue-card offer-card'}>
      <span>
        <b>2-week check, weeks {check.week - 2} to {check.week}:</b> {rate} (aim {n.gainKgPerWeek.min}-{n.gainKgPerWeek.max}).{' '}
        {check.advice === 'more' && 'Add about 200 kcal a day, for example a glass of milk and a slice of bread with peanut butter.'}
        {check.advice === 'onTarget' && 'On target, keep going.'}
        {check.advice === 'less' && 'A bit fast, so some of it is fat. Cut about 150-200 kcal a day.'}
      </span>
      <span class="tag-row">
        {change !== 0 ? (
          <>
            <button type="button" class="btn-outline" onClick={() => answer(true)}>
              {change > 0 ? 'Raise' : 'Lower'} my target to {(target + change).toLocaleString('en-GB')}
            </button>
            <button type="button" class="btn-plain" onClick={() => answer(false)}>
              Not now
            </button>
          </>
        ) : (
          <button type="button" class="btn-outline" onClick={() => answer(false)}>
            Got it
          </button>
        )}
      </span>
    </div>
  );
}
