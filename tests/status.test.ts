import { describe, expect, it } from 'vitest';
import { program as p } from '../src/lib/program';
import { defaultSettings } from '../src/lib/settings';
import { backupDue, dayStatus, lighterOffer } from '../src/lib/status';
import { plannedRun } from '../src/lib/run';
import { currentStep, newSession, type WorkoutSession } from '../src/lib/workout';

const settings = { ...defaultSettings(p, '2026-12-05') }; // starts Mon 7 Dec
const opts = { extraRightArm: true, lighter: false, gym: settings.gym, rest: { compound: null, isolation: null } };

function done(workout: 'A' | 'B' | 'C', date: string, week: number, benchReps = 10, id = `${workout}-${date}`): WorkoutSession {
  const s = newSession(p, workout, date, week, opts, Date.parse(date), id);
  for (const se of s.exercises) {
    while (currentStep(se)) se.sets.push({ kind: currentStep(se)!.kind, weightKg: 20, reps: benchReps, rir: 2, at: 0 });
  }
  s.finishedAt = Date.parse(date) + 3_600_000;
  return s;
}

describe('day status', () => {
  it('done, missed, or nothing', () => {
    const sessions = [done('A', '2026-12-07', 1)];
    expect(dayStatus(settings, sessions, '2026-12-07', '2026-12-10')).toBe('done');
    expect(dayStatus(settings, sessions, '2026-12-09', '2026-12-10')).toBe('missed');
    expect(dayStatus(settings, sessions, '2026-12-11', '2026-12-10')).toBeUndefined();
    expect(dayStatus(settings, sessions, '2026-12-08', '2026-12-10')).toBe('missed'); // run day, no run
  });

  it('a finished run (or bike swap) completes a run day', () => {
    const run = { ...plannedRun(p, 1, 'bike'), id: 'r1', date: '2026-12-08', week: 1, startedAt: 1, pausedMs: 0, finishedAt: 2, durationSec: 1800 };
    expect(dayStatus(settings, [], '2026-12-08', '2026-12-10', [run])).toBe('done');
    expect(dayStatus(settings, [], '2026-12-08', '2026-12-10', [{ ...run, finishedAt: undefined }])).toBe('missed');
    expect(dayStatus(settings, [], '2026-12-08', '2026-12-08', [])).toBeUndefined();
  });
});

describe('lighter week offer (spec 3d)', () => {
  it('after joint pain, for this week if gym days remain', () => {
    const s = { ...settings, jointPainDate: '2026-12-07' };
    expect(lighterOffer(p, s, [done('A', '2026-12-07', 1)], '2026-12-08')).toEqual({ week: 1, reason: 'pain', stalled: 0 });
    // Sunday: no gym day left this week, so next week.
    expect(lighterOffer(p, { ...s, jointPainDate: '2026-12-11' }, [done('A', '2026-12-07', 1), done('B', '2026-12-09', 1), done('C', '2026-12-11', 1)], '2026-12-13')).toMatchObject({ week: 2 });
  });

  it('not when declined or already lighter, and not after 7 days', () => {
    const s = { ...settings, jointPainDate: '2026-12-07' };
    expect(lighterOffer(p, { ...s, lighterDeclinedWeeks: [1] }, [], '2026-12-08')).toBeNull();
    expect(lighterOffer(p, { ...s, lighterWeeks: [1] }, [], '2026-12-08')).toBeNull();
    expect(lighterOffer(p, s, [], '2026-12-15')).toBeNull();
    expect(lighterOffer(p, settings, [], '2026-12-08')).toBeNull();
  });

  it('when 3 or more exercises stall in the same week', () => {
    // Four Workout A sessions with identical numbers: every exercise in A stalls.
    const sessions = ['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11'].map((d, i) => done('A', d, 3 + i));
    const offer = lighterOffer(p, settings, sessions, '2027-01-11');
    expect(offer?.reason).toBe('stalls');
    expect(offer?.stalled).toBeGreaterThanOrEqual(3);
    expect(offer?.week).toBe(6);
  });
});

describe('backup reminder', () => {
  const day = 86_400_000;
  const s1 = done('A', '2026-12-07', 1);
  it('waits for a workout, then reminds weekly', () => {
    expect(backupDue(settings, [], Date.now())).toBe(false);
    expect(backupDue(settings, [s1], s1.finishedAt! + day / 2)).toBe(false);
    expect(backupDue(settings, [s1], s1.finishedAt! + 2 * day)).toBe(true);
    const backedUp = { ...settings, lastBackupAt: s1.finishedAt! + day };
    expect(backupDue(backedUp, [s1], s1.finishedAt! + 10 * day)).toBe(false); // nothing new since
    const s2 = done('B', '2026-12-09', 1);
    expect(backupDue(backedUp, [s1, s2], s1.finishedAt! + 9 * day)).toBe(true);
  });
});
