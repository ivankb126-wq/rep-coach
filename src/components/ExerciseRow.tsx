import { useState } from 'preact/hooks';
import { formatKg, historyKey, loadKind, workingSets } from '../lib/engine';
import { formatRest, hasExtraRightArmSet, lastSetToFailureAllowed, phaseForWeek, rangeText } from '../lib/program';
import { getSessions } from '../lib/sessions';
import { getSettings } from '../lib/settings';
import { bestSet, historyFor, stalledNow } from '../lib/workout';
import type { Exercise, Program } from '../lib/types';
import { href } from '../lib/route';
import { IconChevronDown } from './icons';

interface Props {
  p: Program;
  ex: Exercise;
  n: number;
  week: number;
  extraRightArm: boolean;
  lighter?: boolean;
  /** Lighter today only for this exercise. */
  easy?: 'break' | 'pain';
}

export const RIGHT_ARM_SAFETY =
  'Stop and see a doctor or physiotherapist if you feel pain at the old fracture sites, sharp joint pain, or numbness or tingling in the hand. Normal muscle burn and next-day soreness are fine.';

export function planLine(p: Program, ex: Exercise, week: number, extraRightArm: boolean, lighter = false): string {
  const sets = workingSets(p, ex, week, lighter);
  let s = `${sets} × ${rangeText(ex.reps)}`;
  if (ex.perLeg) s += ' per leg';
  if (!lighter && hasExtraRightArmSet(p, ex, week, extraRightArm)) s += ' + 1 right arm';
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

/** Last time's best set and whether the lift has stalled, from the workout log. */
function lastInfo(p: Program, ex: Exercise): { best: string; stalled: boolean } {
  const settings = getSettings();
  if (!settings) return { best: 'New', stalled: false };
  const kind = loadKind(ex, settings.gym);
  const h = historyFor(getSessions(), historyKey(ex, kind));
  const last = h[h.length - 1];
  if (!last) return { best: 'New', stalled: false };
  const b = bestSet(last, kind);
  const w = kind === 'assisted' ? `${formatKg(b.weightKg)} kg help` : `${formatKg(b.weightKg)} kg`;
  return { best: `${w} × ${b.reps}`, stalled: stalledNow(p, h, kind) };
}

export function ExerciseRow({ p, ex, n, week, extraRightArm, lighter: lighterWeek = false, easy }: Props) {
  const [open, setOpen] = useState(false);
  const lighter = lighterWeek || easy !== undefined;
  const info = lastInfo(p, ex);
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
            {planLine(p, ex, week, extraRightArm, lighter)}
          </span>
          {easy === 'pain' && (
            <span class="warning-text" style="display:block;font-size:12px">
              Lighter today: it hurt last time
            </span>
          )}
        </span>
        <span class="ex-last" style={info.best === 'New' ? undefined : { color: 'var(--ink)' }}>
          {info.best}
          {info.stalled && (
            <span class="warning-text" style="display:block;font-size:11px">
              Stalled
            </span>
          )}
        </span>
        <span class="muted" style={{ transform: open ? 'rotate(180deg)' : undefined, display: 'flex' }}>
          <IconChevronDown />
        </span>
      </button>
      {open && (
        <div class="ex-more">
          {ex.nameNote && <p class="muted">{ex.nameNote}</p>}
          <a class="btn-outline" style="align-self:flex-start" href={href('exercise', ex.id)}>
            How to do it
          </a>
          <p>{ex.note}</p>
          <div class="tag-row">
            <span class="tag">{ex.type === 'compound' ? 'Big lift' : 'Small lift'}</span>
            <span class="tag neutral">{EQUIPMENT[ex.equipment]}</span>
            <span class="tag neutral">{ex.region === 'lower' ? 'Lower body' : 'Upper body'}</span>
            <span class="tag neutral">Rest {formatRest(ex.restSec)}</span>
          </div>
          <p>
            Effort: {phase.rir.min === phase.rir.max ? `about ${phase.rir.min}` : `${phase.rir.min}-${phase.rir.max}`} reps in reserve.
            {failureOk && !lighter && ' Last set can go to failure.'}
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
