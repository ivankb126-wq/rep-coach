import { describe, expect, it } from 'vitest';
import { program as p } from '../src/lib/program';
import { plannedRun } from '../src/lib/run';
import { armRows, mainLifts, sessionCounts } from '../src/lib/progress';
import { defaultSettings } from '../src/lib/settings';
import { currentStep, newSession, type WorkoutSession } from '../src/lib/workout';

const settings = { ...defaultSettings(p, '2026-12-05') }; // starts Mon 7 Dec: A Mon, run Tue, B Wed, C Fri, run Sat
const opts = { extraRightArm: false, lighter: false, gym: settings.gym, rest: { compound: null, isolation: null } };

function done(workout: 'A' | 'B' | 'C', date: string, kg: number, reps: number, leftKg = kg): WorkoutSession {
  const s = newSession(p, workout, date, 1, opts, Date.parse(date), `${workout}-${date}`);
  for (const se of s.exercises) {
    for (let st = currentStep(se); st; st = currentStep(se)) {
      const side = 'side' in st ? st.side : undefined;
      se.sets.push({ kind: st.kind, ...(side ? { side } : {}), weightKg: side === 'left' ? leftKg : kg, reps, rir: 2, at: 0 });
    }
  }
  s.finishedAt = Date.parse(date) + 3_600_000;
  return s;
}

describe('progress', () => {
  it('main lifts from the first to the latest session', () => {
    const rows = mainLifts(p, settings.gym, [done('A', '2026-12-07', 20, 8), done('A', '2026-12-14', 25, 8)]);
    expect(rows.map((r) => r.id)).toEqual(['back-squat', 'dumbbell-bench-press', 'lat-pulldown']);
    expect(rows[1]).toMatchObject({ from: '20 kg', to: '25 kg', sessions: 2 });
    const same = mainLifts(p, settings.gym, [done('A', '2026-12-07', 20, 8), done('A', '2026-12-14', 20, 11)]);
    expect(same[1]).toMatchObject({ from: '20 kg × 8', to: '20 kg × 11' });
  });

  it('right vs left arm', () => {
    const rows = armRows(p, settings.gym, [done('A', '2026-12-07', 6, 10), done('A', '2026-12-14', 8, 12, 7)]);
    expect(rows).toEqual([{ id: 'incline-dumbbell-curl', name: 'Incline dumbbell curl', rightFrom: '6 kg × 10', rightTo: '8 kg × 12', leftTo: '7 kg × 12' }]);
  });

  it('sessions done against sessions planned so far', () => {
    const run = { ...plannedRun(p, 1, 'plan'), id: 'r', date: '2026-12-08', week: 1, startedAt: 1, pausedMs: 0, finishedAt: 2, durationSec: 1500 };
    const counts = sessionCounts(p, settings, [done('A', '2026-12-07', 20, 8)], [run], '2026-12-09');
    // Wednesday's gym is still to come today, so it is not counted yet.
    expect(counts).toEqual({ gymDone: 1, gymPlanned: 1, runsDone: 1, runsPlanned: 1 });
    expect(sessionCounts(p, settings, [], [], '2026-12-13')).toEqual({ gymDone: 0, gymPlanned: 3, runsDone: 0, runsPlanned: 2 });
  });
});
