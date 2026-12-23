// Five quick questions about last week, on Today until the week's first workout.
import { useState } from 'preact/hooks';
import { RECOVERY_SIGNS, updateSettings, type RecoverySign } from '../lib/settings';
import { program as p } from '../lib/program';
import { IconCheck } from './icons';
import { toast } from './ui';

const TEXT: Record<RecoverySign, string> = {
  motivation: 'I did not feel like training',
  sleep: 'I slept worse than usual',
  strength: 'My weights or reps went down',
  stress: 'More stress than usual',
  aches: 'More aches and pains than usual',
};

export function RecoveryCheck({ week }: { week: number }) {
  const [yes, setYes] = useState<RecoverySign[]>([]);
  const toggle = (x: RecoverySign) => setYes(yes.includes(x) ? yes.filter((y) => y !== x) : [...yes, x]);
  const save = () => {
    updateSettings((s) => ({ ...s, weekChecks: [...s.weekChecks.filter((c) => c.week !== week), { week, yes }] }));
    if (yes.length < p.rules.weeklyCheck.yesForLighter) toast(yes.length === 1 && yes[0] === 'aches' ? 'Carry on. If an exercise hurts, mark it when you finish the workout.' : 'Good, carry on as planned.');
  };
  return (
    <div class="card offer-card">
      <span class="small sub">
        <b>How was week {week}?</b> Tap everything that was true.
      </span>
      <div class="pick-list">
        {RECOVERY_SIGNS.map((x) => (
          <button type="button" class={`pick${yes.includes(x) ? ' on' : ''}`} aria-pressed={yes.includes(x)} onClick={() => toggle(x)}>
            <span>{TEXT[x]}</span>
            {yes.includes(x) && <IconCheck size={16} />}
          </button>
        ))}
      </div>
      <button type="button" class="btn-outline" style="align-self:flex-start" onClick={save}>
        {yes.length ? 'Save' : 'None of these'}
      </button>
    </div>
  );
}
