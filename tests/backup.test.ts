import { describe, expect, it } from 'vitest';
import { buildBackup, parseBackup } from '../src/lib/backup';
import { DEFAULT_GYM } from '../src/lib/engine';
import { program as p } from '../src/lib/program';
import { cleanSettings, defaultSettings } from '../src/lib/settings';
import { currentStep, newSession } from '../src/lib/workout';

describe('backup round trip', () => {
  it('exports and imports settings and workouts unchanged', () => {
    const settings = {
      ...defaultSettings(p, '2026-12-05'),
      overrides: { '2026-12-08': ['A' as const] },
      gym: { ...DEFAULT_GYM, dumbbellsKg: [2, 4, 6, 8, 10, 12.5], squatOnSmith: false },
      restCompoundSec: 150,
      lighterWeeks: [5],
      lastBackupAt: 123,
    };
    const s = newSession(p, 'B', '2026-12-09', 1, { extraRightArm: true, lighter: false, gym: settings.gym, rest: { compound: 150, isolation: null } }, 1000, 'b1');
    const se = s.exercises[0]!;
    se.sets.push({ kind: currentStep(se)!.kind, at: 2000 });
    s.finishedAt = 5000;
    s.jointPain = false;

    const run = { id: 'r1', date: '2026-12-08', week: 1, choice: 'plan' as const, summary: 'x', steps: [{ kind: 'jog' as const, label: 'Jog', sec: 60 }], startedAt: 1, pausedMs: 0, finishedAt: 61_001, durationSec: 60, feel: 'ok' as const };
    const days = { '2026-12-09': { weightKg: 67.4, meals: ['breakfast'], creatine: true, sleepH: 7.5 } };
    const measurements = [{ id: 'm1', date: '2026-12-07', waistCm: 78, photos: ['data:image/jpeg;base64,AAAA'] }];
    const planned = [{ date: '2026-12-09', slot: 'dinner' as const, id: 'sarma', title: 'Sarma', kcal: 900, proteinG: 45 }];
    const text = JSON.stringify(buildBackup(settings, [s], new Date('2026-12-09T20:00:00Z'), [run, { id: 2 }] as never, days, measurements, planned));
    const back = parseBackup(text);
    expect(back.runs).toEqual([run]);
    expect(back.days).toEqual(days);
    expect(back.measurements).toEqual(measurements);
    expect(back.planned).toEqual(planned);
    expect(back.settings).toEqual(cleanSettings(p, settings));
    expect(back.settings.gym.dumbbellsKg).toEqual([2, 4, 6, 8, 10, 12.5]);
    expect(back.settings.restCompoundSec).toBe(150);
    expect(back.sessions).toEqual([s]);
  });

  it('reads backups made before runs existed', () => {
    expect(parseBackup('{"app":"rep-coach","version":1,"sessions":[]}').runs).toEqual([]);
    expect(parseBackup('{"app":"rep-coach","version":1,"sessions":[]}').planned).toEqual([]);
  });

  it('refuses files that are not a Rep Coach backup', () => {
    expect(() => parseBackup('hello')).toThrow('not a Rep Coach backup');
    expect(() => parseBackup('{"app":"trophy-room","sessions":[]}')).toThrow('not a Rep Coach backup');
    expect(() => parseBackup('{"app":"rep-coach","version":9,"sessions":[]}')).toThrow('newer version');
  });

  it('skips broken workout records and repairs settings', () => {
    const back = parseBackup(JSON.stringify({ app: 'rep-coach', version: 1, settings: { startDate: 'x' }, sessions: [{ id: 1 }] }));
    expect(back.sessions).toEqual([]);
    expect(back.settings.weekTemplate).toEqual(defaultSettings(p).weekTemplate);
  });
});
