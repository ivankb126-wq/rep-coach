import { useState } from 'preact/hooks';
import { formatRest, hasExtraRightArmSet, lastSetToFailureAllowed, phaseForWeek, rangeText, setsForWeek } from '../lib/program';
import type { Exercise, Program } from '../lib/types';
import { IconChevronDown } from './icons';

interface Props {
  p: Program;
  ex: Exercise;
  n: number;
  week: number;
  extraRightArm: boolean;
}

export const RIGHT_ARM_SAFETY =
  'Stop and see a doctor or physiotherapist if you feel pain at the old fracture sites, sharp joint pain, or numbness or tingling in the hand. Normal muscle burn and next-day soreness are fine.';

export function planLine(p: Program, ex: Exercise, week: number, extraRightArm: boolean): string {
  const sets = setsForWeek(p, ex, week);
  let s = `${sets} × ${rangeText(ex.reps)}`;
  if (ex.perLeg) s += ' per leg';
  if (hasExtraRightArmSet(p, ex, week, extraRightArm)) s += ' + 1 right arm';
  s += ex.side === 'oneArm' ? ' · right arm first' : ` · rest ${formatRest(ex.restSec)}`;
  return s;
}

const EQUIPMENT: Record<Exercise['equipment'], string> = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbells',
  machine: 'Machine',
  cable: 'Cable',
  assisted: 'Assisted',
};

export function ExerciseRow({ p, ex, n, week, extraRightArm }: Props) {
  const [open, setOpen] = useState(false);
  const phase = phaseForWeek(p, week);
  const failureOk = lastSetToFailureAllowed(p, ex, week);
  return (
    <div class="ex-row">
      <button type="button" class="ex-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="ex-num">{n}</span>
        <span class="ex-main">
          <span class="ex-name" style="display:block">
            {ex.name}
          </span>
          <span class="ex-plan" style="display:block">
            {planLine(p, ex, week, extraRightArm)}
          </span>
        </span>
        {/* Last time's best set arrives with logging (milestone 2). */}
        <span class="ex-last">New</span>
        <span class="muted" style={{ transform: open ? 'rotate(180deg)' : undefined, display: 'flex' }}>
          <IconChevronDown />
        </span>
      </button>
      {open && (
        <div class="ex-more">
          {ex.nameNote && <p class="muted">{ex.nameNote}</p>}
          <p>{ex.note}</p>
          <div class="tag-row">
            <span class="tag">{ex.type === 'compound' ? 'Big lift' : 'Small lift'}</span>
            <span class="tag neutral">{EQUIPMENT[ex.equipment]}</span>
            <span class="tag neutral">{ex.region === 'lower' ? 'Lower body' : 'Upper body'}</span>
            <span class="tag neutral">Rest {formatRest(ex.restSec)}</span>
          </div>
          <p>
            Effort: {phase.rir.min === phase.rir.max ? `about ${phase.rir.min}` : `${phase.rir.min}-${phase.rir.max}`} reps in reserve.
            {failureOk && ' Last set can go to failure.'}
          </p>
          {ex.noFailure && <p class="warning-text">Never to failure: stop 1-2 reps short on this lift.</p>}
          {ex.longRestOk && <p>Still out of breath? Take up to 3 min.</p>}
          {ex.side === 'oneArm' && (
            <>
              <p>Right arm first. The left arm then matches the right arm's reps, not more. Pick the weight for the right arm.</p>
              <p class="warning-text">{RIGHT_ARM_SAFETY}</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
