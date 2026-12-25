import { useState } from 'preact/hooks';
import { exportBackup, importBackup, parseBackup } from '../lib/backup';
import { formatShort } from '../lib/dates';
import { DEFAULT_GYM, formatKg } from '../lib/engine';
import { weekDates } from '../lib/schedule';
import { parseKgList, updateSettings, type AppSettings } from '../lib/settings';
import type { WorkoutSession } from '../lib/workout';
import { BottleTips } from './HomeParts';
import { KitPicker } from './PlaceSwitch';
import { toast } from './ui';

function KgListField({ id, label, help, value, onSave }: { id: string; label: string; help: string; value: number[]; onSave: (v: number[]) => void }) {
  const [text, setText] = useState(value.map(formatKg).join(', '));
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const list = parseKgList(text);
    if (list.length === 0) {
      setError('Type the weights, for example: 2, 4, 6, 8, 10, 12.5');
      return;
    }
    setError(null);
    onSave(list);
    setText(list.map(formatKg).join(', '));
  };
  return (
    <div class="field">
      <label for={id}>{label}</label>
      <textarea
        id={id}
        class="input kg-list"
        rows={2}
        value={text}
        onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
        onBlur={save}
      />
      <span class="small muted">{help}</span>
      {error && <span class="small warning-text">{error}</span>}
    </div>
  );
}

export function GymSection({ settings }: { settings: AppSettings }) {
  const g = settings.gym;
  const setGym = (change: Partial<AppSettings['gym']>) => updateSettings((s) => ({ ...s, gym: { ...s.gym, ...change } }));
  return (
    <>
      <h2 class="section">Your gym</h2>
      <div class="card" style="display:flex;flex-direction:column;gap:12px">
        <div class="small muted">The app picks your next weight from what your gym has. Not sure yet? Keep these and check on your next visit.</div>
        <KgListField
          key={`d${g.dumbbellsKg.join(',')}`}
          id="dumbbells"
          label="Dumbbells (kg each)"
          help="Separate with commas. Write halves with a dot: 12.5 (not 12,5)."
          value={g.dumbbellsKg}
          onSave={(v) => setGym({ dumbbellsKg: v })}
        />
        <KgListField key={`p${g.platesKg.join(',')}`} id="plates" label="Weight plates (kg)" help="Used to round barbell and Smith machine weights." value={g.platesKg} onSave={(v) => setGym({ platesKg: v })} />
        <div class="day-select-row">
          <span>Empty barbell</span>
          <select class="select" value={String(g.barbellKg)} onChange={(e) => setGym({ barbellKg: Number((e.target as HTMLSelectElement).value) })}>
            {[10, 15, 20].map((kg) => (
              <option value={String(kg)}>{kg} kg</option>
            ))}
          </select>
        </div>
        <label class="toggle-row">
          <span>
            <b>Smith machine</b>
            <span class="small muted" style="display:block">
              The gym has one.
            </span>
          </span>
          <input type="checkbox" class="switch" checked={g.smithMachine} onChange={(e) => setGym({ smithMachine: (e.target as HTMLInputElement).checked })} />
        </label>
        {g.smithMachine && (
          <label class="toggle-row">
            <span>
              <b>Squat on the Smith machine</b>
              <span class="small muted" style="display:block">
                Fine to start with. Smith and barbell squats are tracked separately.
              </span>
            </span>
            <input type="checkbox" class="switch" checked={g.squatOnSmith} onChange={(e) => setGym({ squatOnSmith: (e.target as HTMLInputElement).checked })} />
          </label>
        )}
        <button
          type="button"
          class="link-btn"
          onClick={() => {
            setGym({ ...DEFAULT_GYM, dumbbellsKg: [...DEFAULT_GYM.dumbbellsKg], platesKg: [...DEFAULT_GYM.platesKg] });
            toast('Gym equipment reset.');
          }}
        >
          Reset to the defaults (2 kg dumbbell steps)
        </button>
      </div>
    </>
  );
}

export function HomeSection({ settings }: { settings: AppSettings }) {
  return (
    <>
      <h2 class="section">Your home</h2>
      <div class="card" style="display:flex;flex-direction:column;gap:10px">
        <div class="small muted">For workouts at home. To switch between gym and home, use the buttons on Today. Tap what you have:</div>
        <KitPicker kit={settings.homeKit} />
        <div class="small" style="font-weight:600">
          Weights from bottles
        </div>
        <BottleTips />
      </div>
    </>
  );
}

const REST_OPTIONS = [60, 90, 120, 150, 180];

export function RestSection({ settings }: { settings: AppSettings }) {
  const row = (label: string, programText: string, value: number | null, set: (v: number | null) => void) => (
    <div class="day-select-row">
      <span>{label}</span>
      <select class="select" value={value === null ? '' : String(value)} onChange={(e) => set((e.target as HTMLSelectElement).value ? Number((e.target as HTMLSelectElement).value) : null)}>
        <option value="">As planned ({programText})</option>
        {REST_OPTIONS.map((sec) => (
          <option value={String(sec)}>
            {Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <>
      <h2 class="section">Rest times</h2>
      <div class="card" style="display:flex;flex-direction:column;gap:8px">
        {row('Big lifts', '1:30-2:00', settings.restCompoundSec, (v) => updateSettings((s) => ({ ...s, restCompoundSec: v })))}
        {row('Small lifts', '1:30', settings.restIsolationSec, (v) => updateSettings((s) => ({ ...s, restIsolationSec: v })))}
        <div class="small muted">Applies to workouts you start after changing it. You can always add 30 s on the rest screen.</div>
      </div>
    </>
  );
}

export function LighterWeeksSection({ settings }: { settings: AppSettings }) {
  if (settings.lighterWeeks.length === 0) return null;
  return (
    <>
      <h2 class="section">Lighter weeks</h2>
      <div class="card" style="display:flex;flex-direction:column;gap:6px">
        {[...settings.lighterWeeks].sort((a, b) => a - b).map((w) => (
          <div class="day-select-row">
            <span>Week from {formatShort(weekDates(settings, w)[0] ?? '')}: half the sets</span>
            <button type="button" class="btn-plain" onClick={() => updateSettings((s) => ({ ...s, lighterWeeks: s.lighterWeeks.filter((x) => x !== w), lighterDeclinedWeeks: [...s.lighterDeclinedWeeks, w] }))}>
              Back to normal
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

export function BackupSection({ settings, sessions }: { settings: AppSettings; sessions: WorkoutSession[] }) {
  const [pending, setPending] = useState<{ text: string; count: number; runs: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const finished = sessions.filter((s) => s.finishedAt !== undefined).length;
  const last = settings.lastBackupAt ? new Date(settings.lastBackupAt) : null;

  return (
    <>
      <h2 class="section">Backup</h2>
      <div class="card" style="display:flex;flex-direction:column;gap:10px">
        <div class="small sub">
          Everything you log stays on this phone. iPhone can clear website data, so save a backup file about once a week (Files app, iCloud Drive or
          email it to yourself).
        </div>
        <div class="small muted">
          {finished} workout{finished === 1 ? '' : 's'} logged. {last ? `Last backup: ${last.getDate()}.${last.getMonth() + 1}.${last.getFullYear()}.` : 'No backup yet.'}
        </div>
        <button
          type="button"
          class="btn-outline"
          onClick={async () => {
            if (await exportBackup(settings, sessions)) {
              updateSettings((s) => ({ ...s, lastBackupAt: Date.now() }));
              toast('Backup saved.');
            }
          }}
        >
          Export backup
        </button>
        <label class="btn-plain" style="cursor:pointer">
          Import backup
          <input
            type="file"
            accept="application/json,.json"
            style="display:none"
            onChange={async (e) => {
              const input = e.target as HTMLInputElement;
              const file = input.files?.[0];
              input.value = '';
              if (!file) return;
              try {
                const text = await file.text();
                const parsed = parseBackup(text);
                setError(null);
                setPending({ text, count: parsed.sessions.length, runs: parsed.runs.length });
              } catch (err) {
                setError(err instanceof Error ? err.message : 'That file could not be read.');
              }
            }}
          />
        </label>
        {error && <div class="small warning-text">{error}</div>}
        {pending && (
          <div class="cue-card" style="display:flex;flex-direction:column;gap:8px">
            <span>
              This backup has {pending.count} workout{pending.count === 1 ? '' : 's'} and {pending.runs} run{pending.runs === 1 ? '' : 's'}. Importing <b>replaces everything</b> on this phone with it.
            </span>
            <span class="tag-row">
              <button
                type="button"
                class="btn-outline"
                onClick={async () => {
                  try {
                    const r = await importBackup(pending.text);
                    toast(`Backup imported: ${r.sessions} workout${r.sessions === 1 ? '' : 's'}, ${r.runs} run${r.runs === 1 ? '' : 's'}.`);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Import failed. Nothing was changed.');
                  }
                  setPending(null);
                }}
              >
                Replace with backup
              </button>
              <button type="button" class="btn-plain" onClick={() => setPending(null)}>
                Cancel
              </button>
            </span>
          </div>
        )}
      </div>
    </>
  );
}

