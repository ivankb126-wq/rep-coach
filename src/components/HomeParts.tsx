// Home exercises (spec 3j): photos or a "no photo" note, the row on Today, and the guide.
import { useState } from 'preact/hooks';
import { home, homeEasier, homeHistory, levelOf, planHome, posText, repsOf, type HomeExercise, type HomeKit, type HomeLevel } from '../lib/home';
import { program as p, rangeText } from '../lib/program';
import { formatRest } from '../lib/program';
import { href } from '../lib/route';
import { getSessions } from '../lib/sessions';
import { ExercisePhotos } from './ExercisePhotos';
import { RIGHT_ARM_SAFETY } from './ExerciseRow';
import { IconChevronDown, IconPlay } from './icons';

export const WRISTS_NOTE = 'If your wrist hurts, make fists on a folded towel or go back to a higher surface. Stop if it hurts where your arm was broken.';

export function HomePhotos({ level, onOpen }: { level: HomeLevel; onOpen?: () => void }) {
  if (!level.datasetId) {
    return (
      <div class="card small sub" style="display:flex;flex-direction:column;gap:8px">
        There is no good photo for this one, so read the steps{onOpen ? ' once' : ''}.
        {onOpen && (
          <button type="button" class="btn-plain" style="align-self:flex-start" onClick={onOpen}>
            Show the steps
          </button>
        )}
      </div>
    );
  }
  return (
    <div style="display:flex;flex-direction:column;gap:12px">
      <ExercisePhotos datasetId={level.datasetId} name={level.name} {...(onOpen ? { onOpen } : {})} />
      {level.photoNote && <div class="small sub" style="margin-top:-4px">{level.photoNote}</div>}
    </div>
  );
}

const videoLink = (name: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`${name} proper form at home`)}`;

/** One home exercise: how to do the version he is on, and all versions from easy to hard. */
export function HomeGuide({ ex, kit, level: now }: { ex: HomeExercise; kit: HomeKit; level: string }) {
  const [shown, setShown] = useState(now);
  const l = levelOf(ex, shown);
  const r = repsOf(ex, l);
  return (
    <div class="guide">
      <div>
        <h1 class="title" style="font-size:30px">
          {l.name}
        </h1>
        <div class="tag-row" style="margin-top:8px">
          {ex.muscles.map((m) => (
            <span class="tag">{m}</span>
          ))}
          <span class="tag neutral">At home</span>
        </div>
      </div>
      <HomePhotos level={l} />
      <a class="btn-outline" href={videoLink(l.name)} target="_blank" rel="noopener">
        <IconPlay size={16} />
        Watch video (YouTube search)
      </a>
      <div class="card">
        <div class="card-title">Step by step</div>
        <ol class="guide-steps">
          {l.steps.map((s) => (
            <li>{s}</li>
          ))}
        </ol>
        <div class="small muted" style="margin-top:8px">
          {r.min}-{r.max} reps{l.perLeg ? ' per leg' : ''}. {ex.noFailure ? 'Always keep 1-2 good reps in reserve.' : 'The last set can go to your limit, after your first workouts at home.'}
        </div>
      </div>
      <div class="cue-card">
        <div class="card-title" style="color:var(--cue-ink)">
          Common mistakes
        </div>
        {ex.mistakes.join(' · ')}
      </div>
      {ex.levels.length > 1 && (
        <>
          <h2 class="section">From easy to hard</h2>
          <div class="pick-list">
            {ex.levels.map((x) => (
              <button type="button" class={`pick${x.id === shown ? ' on' : ''}`} aria-pressed={x.id === shown} onClick={() => setShown(x.id)}>
                <span>
                  {x.name}
                  {x.needs && !kit[x.needs] && <span class="small muted" style="display:block">Needs a {x.needs === 'band' ? 'band' : 'pull-up bar'}</span>}
                </span>
                {x.id === now && <span class="now-pill">Yours now</span>}
              </button>
            ))}
          </div>
          <div class="small muted">Tap one to see how it goes. The app moves you up when your first set reaches the top of the range and the others come close.</div>
        </>
      )}
      {ex.wrists && <div class="small warning-text">{WRISTS_NOTE}</div>}
      {ex.side === 'oneArm' && (
        <div class="card small">
          <b>Right arm first.</b> The left arm then matches the right arm's reps, not more.
          <div class="warning-text" style="margin-top:6px">
            {RIGHT_ARM_SAFETY}
          </div>
        </div>
      )}
    </div>
  );
}

/** How to fill bottles, for the screens where weights matter. */
export function BottleTips() {
  return (
    <ul class="small sub" style="margin:0;padding-left:18px">
      {home.weights.map((w) => (
        <li>{w}</li>
      ))}
    </ul>
  );
}

/** A home exercise in the day's list. */
export function HomeRow({ ex, sets, extraRight, n, kit, date }: { ex: HomeExercise; sets: number; extraRight: boolean; n: number; kit: HomeKit; date: string }) {
  const [open, setOpen] = useState(false);
  const sessions = getSessions();
  const h = homeHistory(sessions, ex.id);
  const easy = homeEasier(p, ex, kit, sessions, date);
  const pos = easy?.pos ?? planHome(ex, kit, h, sets).pos;
  const l = levelOf(ex, pos.level);
  return (
    <div class="ex-row">
      <button type="button" class="ex-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="ex-num">{n}</span>
        <span class="ex-main">
          <span class="ex-name" style="display:block">
            {l.name}
          </span>
          <span class="ex-plan" style="display:block">
            {sets} × {rangeText(repsOf(ex, l))}
            {l.perLeg ? ' per leg' : ''}
            {extraRight ? ' + 1 right arm' : ''}
            {ex.side === 'oneArm' ? ' · right arm first' : ` · rest ${formatRest(ex.restSec)}`}
          </span>
          {easy?.reason === 'pain' && (
            <span class="warning-text" style="display:block;font-size:12px">
              Easier today: it hurt last time
            </span>
          )}
        </span>
        <span class="ex-last" style={h.length === 0 ? undefined : { color: 'var(--ink)' }}>
          {h.length === 0 ? 'New' : l.load ? posText({ ...ex, levels: [l] }, pos) : `${Math.max(...(h[h.length - 1]?.sets.map((x) => x.reps) ?? [0]))} reps`}
        </span>
        <span class="muted" style={{ transform: open ? 'rotate(180deg)' : undefined, display: 'flex' }}>
          <IconChevronDown />
        </span>
      </button>
      {open && (
        <div class="ex-more">
          <a class="btn-outline" style="align-self:flex-start" href={href('exercise', ex.id)}>
            How to do it
          </a>
          <p>{l.cue}</p>
          {l.load && <p>{l.load.kind === 'bag' ? 'Weight in a backpack' : 'Weight in your hand'}: start with about {posText({ ...ex, levels: [l] }, pos)}.</p>}
          <div class="tag-row">
            {ex.muscles.map((m) => (
              <span class="tag neutral">{m}</span>
            ))}
          </div>
          {ex.wrists && <p class="warning-text">{WRISTS_NOTE}</p>}
          {ex.side === 'oneArm' && <p class="warning-text">{RIGHT_ARM_SAFETY}</p>}
        </div>
      )}
    </div>
  );
}
