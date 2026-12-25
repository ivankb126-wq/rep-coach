import { useState } from 'preact/hooks';
import { CheckCard, DailyLog } from '../components/DailyLog';
import { IconBack, IconClose } from '../components/icons';
import { Sheet, toast } from '../components/ui';
import {
  dayTotals,
  latestCheck,
  measurementDue,
  pendingCheck,
  recovery,
  sevenDayAverage,
  weeklyAverages,
  type DayLogs,
  type Measurement,
} from '../lib/body';
import { formatLong, formatShort, isValidISO, type ISODate } from '../lib/dates';
import { formatKg } from '../lib/engine';
import { deleteMeasurement, photoToDataUrl, saveMeasurement } from '../lib/log';
import { program as p } from '../lib/program';
import { homeDone } from '../lib/home';
import { armRows, homeArmRows, homeRows, mainLifts, sessionCounts } from '../lib/progress';
import { goBack, href } from '../lib/route';
import type { PlannedMeal } from '../lib/pantry';
import type { RunSession } from '../lib/run';
import { atHome, lastWeek, programEnd, trainingOn, weekDates, weekNumber } from '../lib/schedule';
import { newId } from '../lib/sessions';
import type { AppSettings } from '../lib/settings';
import type { WorkoutSession } from '../lib/workout';
import { HistoryList, historyRows } from './HistoryPage';
import { useToday } from './TodayPage';

const n = p.nutrition;

interface Props {
  settings: AppSettings;
  sessions: WorkoutSession[];
  runs: RunSession[];
  days: DayLogs;
  measurements: Measurement[];
}

function clampWeek(settings: AppSettings, w: number): number {
  return Math.min(Math.max(w, 1), lastWeek(p, settings));
}

export function ProgressPage({ settings, sessions, runs, days, measurements }: Props) {
  const today = useToday();
  const weekNow = weekNumber(settings, today);
  const week = clampWeek(settings, weekNow);
  const isHome = atHome(settings);
  const homeLifts = homeRows(sessions);
  const started = today >= settings.startDate;
  const pending = pendingCheck(p, settings, days, today, settings.kcalChecks);
  const lifts = mainLifts(p, settings.gym, sessions);
  const arms = [...(isHome ? homeArmRows(sessions) : []), ...armRows(p, settings.gym, sessions), ...(isHome ? [] : homeArmRows(sessions))];
  const counts = sessionCounts(p, settings, sessions, runs, today);
  const thisWeek = weekDates(settings, week).filter((d) => d <= today);
  const rec = recovery(days, thisWeek);
  const past = historyRows(sessions, runs);
  const foodDays = thisWeek.filter((d) => dayTotals(p, days[d]).kcal > 0);
  const food = foodDays.length
    ? {
        kcal: Math.round(foodDays.reduce((a, d) => a + dayTotals(p, days[d]).kcal, 0) / foodDays.length),
        protein: Math.round(foodDays.reduce((a, d) => a + dayTotals(p, days[d]).proteinG, 0) / foodDays.length),
      }
    : null;

  return (
    <div class="screen">
      <div>
        <div class="dateline">{started ? (isHome ? 'At home' : `Week ${Math.min(trainingOn(settings, today).week, p.weeks)} of ${p.weeks}`) : `Starts ${formatLong(settings.startDate)}`}</div>
        <h1 class="title">Progress</h1>
      </div>

      <WeightCard settings={settings} days={days} today={today} />
      {pending && <CheckCard check={pending} settings={settings} />}

      {(isHome || homeLifts.length > 0) && (
        <div class="card">
          <div class="card-head">At home · {homeDone(sessions).length} {homeDone(sessions).length === 1 ? 'workout' : 'workouts'}</div>
          {homeLifts.length === 0 ? (
            <div class="small muted">Your exercises show here after your first workout at home.</div>
          ) : (
            homeLifts.map((l) => (
              <div class="lift-row" style="flex-direction:column;align-items:stretch;gap:2px">
                <span>{l.name}</span>
                <span class="small">
                  {l.sessions > 1 && <span class="muted">{l.from} → </span>}
                  <b>{l.to}</b>
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {(!isHome || lifts.length > 0) && <div class="card">
        <div class="card-head">Main lifts since week 1</div>
        {lifts.length === 0 ? (
          <div class="small muted">Your lifts show here after your first workout.</div>
        ) : (
          lifts.map((l) => (
            <div class="lift-row">
              <span>{l.name}</span>
              <span>
                <span class="muted">{l.from} → </span>
                <b>{l.to}</b>
              </span>
            </div>
          ))
        )}
      </div>}

      <div class="tile-grid">
        <div class="tile">
          <div class="tile-label">{homeDone(sessions).length > 0 || isHome ? 'Workouts done' : 'Gym sessions done'}</div>
          <div class="tile-value">
            {counts.gymDone} of {counts.gymPlanned}
          </div>
          <div class="tile-sub">
            runs {counts.runsDone} of {counts.runsPlanned}
          </div>
        </div>
        <div class="tile">
          <div class="tile-label">Food this week</div>
          <div class="tile-value">{food ? `${food.kcal.toLocaleString('en-GB')}` : '--'}</div>
          <div class="tile-sub">{food ? `kcal a day · ${food.protein} g protein` : 'nothing logged yet'}</div>
        </div>
        <div class="tile">
          <div class="tile-label">Creatine this week</div>
          <div class="tile-value">
            {rec.creatineDays} of {thisWeek.length || 7}
          </div>
          <div class="tile-sub">
            days, {n.creatineG.min}-{n.creatineG.max} g
          </div>
        </div>
        <div class="tile">
          <div class="tile-label">Sleep this week</div>
          <div class={`tile-value${rec.sleepAvg !== null && rec.sleepAvg < n.sleepH.min ? ' warning-text' : ''}`}>{rec.sleepAvg !== null ? `${formatKg(rec.sleepAvg)} h` : '--'}</div>
          <div class="tile-sub">
            average, aim {n.sleepH.min}-{n.sleepH.max}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">Right arm vs left arm</div>
        {arms.length === 0 ? (
          <div class="small muted">The right arm leads on one-arm exercises; the left is matched, never pushed further. This fills in after your first workout.</div>
        ) : (
          arms.map((a) => (
            <div class="lift-row" style="flex-direction:column;align-items:stretch;gap:2px">
              <span>{a.name}</span>
              <span class="small">
                <span class="muted">Right {a.rightFrom} → </span>
                <b>{a.rightTo}</b>
                {a.leftTo && <span class="muted"> · left {a.leftTo}</span>}
              </span>
            </div>
          ))
        )}
      </div>

      {past.length > 0 && (
        <div class="card">
          <div class="card-head">Past workouts</div>
          <HistoryList rows={past.slice(0, 3)} />
          {past.length > 3 && (
            <a class="btn-plain" style="margin-top:8px;width:100%" href={href('history')}>
              See all {past.length}
            </a>
          )}
        </div>
      )}

      <Measurements list={measurements} today={today} inProgram={started && today <= programEnd(p, settings)} />

      <a class="btn-plain" href={href('log', today)}>
        Open today's log
      </a>
    </div>
  );
}

// ---------------- Body weight ----------------

function WeightCard({ settings, days, today }: { settings: AppSettings; days: DayLogs; today: ISODate }) {
  const weekNow = weekNumber(settings, today);
  const avgs = weeklyAverages(p, settings, days, clampWeek(settings, weekNow)).filter((a) => a.week <= weekNow);
  const now = sevenDayAverage(days, today);
  const check = latestCheck(p, settings, days, today);
  const cur = avgs[avgs.length - 1];
  const prev = avgs[avgs.length - 2];
  const shown = avgs.slice(-6);
  const lo = Math.min(...shown.map((a) => a.avgKg));
  const hi = Math.max(...shown.map((a) => a.avgKg));
  const span = Math.max(hi - lo, 0.5);
  const chip = check ? (check.advice === 'onTarget' ? 'On target' : check.advice === 'more' ? 'Gaining slowly' : 'Gaining fast') : null;
  const change = cur && prev && cur.week === prev.week + 1 ? cur.avgKg - prev.avgKg : null;

  return (
    <div class="card">
      <div class="weight-head">
        <div class="card-head" style="margin:0">
          Body weight, weekly average
        </div>
        {chip && <span class={`status-chip${check?.advice === 'onTarget' ? '' : ' warn'}`}>{chip}</span>}
      </div>
      {avgs.length === 0 ? (
        <div class="small muted" style="margin-top:6px">
          No weigh-ins yet. Weigh yourself each morning in the daily log; the app shows weekly averages, so single days don't matter.
        </div>
      ) : (
        <>
          <div class="weight-now">
            <span class="weigh-big">{(now?.avgKg ?? (cur as { avgKg: number }).avgKg).toFixed(1)} kg</span>
            <span class="small muted">
              {change !== null ? `${change >= 0 ? '+' : ''}${change.toFixed(1)} this week · ` : ''}aim +{n.gainKgPerWeek.min}-{n.gainKgPerWeek.max} a week
            </span>
          </div>
          <div class="bars" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}>
            {shown.map((a, i) => (
              <div class="bar-col">
                <div class="bar-kg">{a.avgKg.toFixed(1)}</div>
                <div class={`bar${i === shown.length - 1 && a.week === weekNow ? ' now' : ''}`} style={{ height: `${Math.round(14 + ((a.avgKg - lo) / span) * 56)}px` }} />
              </div>
            ))}
          </div>
          <div class="bars-labels" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}>
            {shown.map((a) => (
              <div>{a.week === 0 ? 'Start' : `Wk ${a.week}`}</div>
            ))}
          </div>
          <div class="small muted" style="margin-top:6px">
            {shown.some((a) => a.week === 1) && 'Week 1 jump is water from more food and creatine, as expected. '}
            {check ? '' : 'The first 2-week check comes after week 4.'}
          </div>
        </>
      )}
    </div>
  );
}

// ---------------- Measurements and photos ----------------

function Measurements({ list, today, inProgram }: { list: Measurement[]; today: ISODate; inProgram: boolean }) {
  const [sheet, setSheet] = useState<Measurement | 'new' | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const first = list[0];
  const last = list[list.length - 1];
  const due = inProgram && measurementDue(list, today);
  const rows: { key: 'waistCm' | 'chestCm' | 'armRightCm' | 'armLeftCm'; label: string }[] = [
    { key: 'waistCm', label: 'Waist' },
    { key: 'chestCm', label: 'Chest' },
    { key: 'armRightCm', label: 'Right upper arm' },
    { key: 'armLeftCm', label: 'Left upper arm' },
  ];

  return (
    <div class="card">
      <div class="card-head">Measurements and photos</div>
      {due && <div class="soft-card" style="margin-bottom:8px">{list.length ? 'Four weeks since the last ones: time to measure again.' : 'Measure once at the start, then every 4 weeks.'}</div>}
      {first && last ? (
        <>
          {rows.map((r) =>
            first[r.key] !== undefined || last[r.key] !== undefined ? (
              <div class="lift-row">
                <span>{r.label}</span>
                <span>
                  {first !== last && first[r.key] !== undefined && <span class="muted">{formatKg(first[r.key] as number)} → </span>}
                  <b>{last[r.key] !== undefined ? `${formatKg(last[r.key] as number)} cm` : '--'}</b>
                </span>
              </div>
            ) : null,
          )}
          <div class="measure-list">
            {[...list].reverse().map((m) => (
              <div class="measure-entry">
                <button type="button" class="link-btn" style="padding:0;min-height:44px" onClick={() => setSheet(m)}>
                  {formatShort(m.date)}
                </button>
                <div class="thumbs">
                  {m.photos.map((src, i) => (
                    <button type="button" class="thumb" aria-label={`Photo ${i + 1} from ${formatShort(m.date)}`} onClick={() => setPhoto(src)}>
                      <img src={src} alt="" />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        !due && <div class="small muted">Waist, chest and both upper arms every 4 weeks, with photos. They stay on this phone and go in the backup.</div>
      )}
      <button type="button" class={due ? 'btn-outline' : 'btn-plain'} style="margin-top:8px;width:100%" onClick={() => setSheet('new')}>
        Add measurements
      </button>
      {sheet && <MeasureSheet entry={sheet === 'new' ? null : sheet} today={today} onClose={() => setSheet(null)} />}
      {photo && (
        <div class="photo-view" role="dialog" aria-label="Photo" onClick={() => setPhoto(null)}>
          <img src={photo} alt="Progress photo" />
          <button type="button" class="icon-btn photo-close" aria-label="Close">
            <IconClose />
          </button>
        </div>
      )}
    </div>
  );
}

function MeasureSheet({ entry, today, onClose }: { entry: Measurement | null; today: ISODate; onClose: () => void }) {
  const [date, setDate] = useState(entry?.date ?? today);
  const [vals, setVals] = useState<Record<string, string>>({
    waistCm: entry?.waistCm !== undefined ? formatKg(entry.waistCm) : '',
    chestCm: entry?.chestCm !== undefined ? formatKg(entry.chestCm) : '',
    armRightCm: entry?.armRightCm !== undefined ? formatKg(entry.armRightCm) : '',
    armLeftCm: entry?.armLeftCm !== undefined ? formatKg(entry.armLeftCm) : '',
  });
  const [photos, setPhotos] = useState<string[]>(entry?.photos ?? []);
  const [busy, setBusy] = useState(false);
  const num = (t: string | undefined) => {
    const v = Number.parseFloat((t ?? '').replace(',', '.'));
    return Number.isFinite(v) && v > 10 && v < 300 ? Math.round(v * 10) / 10 : undefined;
  };
  const fields: [string, string][] = [
    ['waistCm', 'Waist, at the belly button'],
    ['chestCm', 'Chest, at nipple height'],
    ['armRightCm', 'Right upper arm, flexed'],
    ['armLeftCm', 'Left upper arm, flexed'],
  ];
  const any = fields.some(([k]) => num(vals[k]) !== undefined) || photos.length > 0;

  const save = () => {
    const m: Measurement = { id: entry?.id ?? newId(), date: isValidISO(date) ? date : today, photos };
    for (const [k] of fields) {
      const v = num(vals[k]);
      if (v !== undefined) (m as unknown as Record<string, number>)[k] = v;
    }
    saveMeasurement(m);
    toast('Measurements saved.');
    onClose();
  };

  return (
    <Sheet title={entry ? `Measurements, ${formatShort(entry.date)}` : 'New measurements'} onClose={onClose}>
      <div class="small muted">Morning, before breakfast, tape snug but not tight. Same spots every time.</div>
      {fields.map(([k, label]) => (
        <label class="measure-field">
          <span>{label}</span>
          <span class="measure-input">
            <input
              class="sweat-input"
              inputMode="decimal"
              placeholder="--"
              value={vals[k]}
              onInput={(e) => {
                const v = (e.target as HTMLInputElement).value;
                setVals((cur) => ({ ...cur, [k]: v }));
              }}
            />
            <span class="muted">cm</span>
          </span>
        </label>
      ))}
      <label class="measure-field">
        <span>Date</span>
        <input class="sweat-input" type="date" value={date} max={today} onInput={(e) => setDate((e.target as HTMLInputElement).value)} />
      </label>

      <div>
        <div class="small" style="font-weight:600;margin-bottom:4px">
          Photos
        </div>
        <div class="small muted" style="margin-bottom:8px">
          Front, side and back, same place and light each time. They stay on this phone and in your backup file.
        </div>
        <div class="thumbs">
          {photos.map((src, i) => (
            <div class="thumb">
              <img src={src} alt={`Photo ${i + 1}`} />
              <button type="button" class="thumb-remove" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos(photos.filter((_, j) => j !== i))}>
                <IconClose size={14} />
              </button>
            </div>
          ))}
        </div>
        <label class="btn-plain" style="cursor:pointer;margin-top:8px">
          {busy ? 'Adding...' : 'Add photos'}
          <input
            type="file"
            accept="image/*"
            multiple
            style="display:none"
            onChange={async (e) => {
              const input = e.target as HTMLInputElement;
              const files = [...(input.files ?? [])];
              input.value = '';
              if (!files.length) return;
              setBusy(true);
              const added: string[] = [];
              for (const f of files) {
                try {
                  added.push(await photoToDataUrl(f));
                } catch {
                  toast('One photo could not be read.');
                }
              }
              setPhotos((cur) => [...cur, ...added]);
              setBusy(false);
            }}
          />
        </label>
      </div>

      <button type="button" class="btn-save" disabled={!any || busy} onClick={save}>
        Save
      </button>
      {entry && (
        <button
          type="button"
          class="link-btn"
          onClick={() => {
            deleteMeasurement(entry.id);
            toast('Measurements deleted.');
            onClose();
          }}
        >
          Delete these measurements
        </button>
      )}
    </Sheet>
  );
}

// ---------------- Daily log page ----------------

export function LogPage({ settings, days, planned, param }: { settings: AppSettings; days: DayLogs; planned: PlannedMeal[]; param: string }) {
  const today = useToday();
  const date = isValidISO(param) && param <= today ? param : today;
  return (
    <div class="screen">
      <div class="topbar">
        <button type="button" class="back-link" onClick={() => goBack('today')}>
          <IconBack size={20} />
          Back
        </button>
        <div class="small muted" style="font-weight:600">
          {date === today ? 'Today' : formatLong(date)}
        </div>
      </div>
      <h1 class="title">Daily log</h1>
      <DailyLog date={date} days={days} planned={planned} settings={settings} isToday={date === today} />
    </div>
  );
}
