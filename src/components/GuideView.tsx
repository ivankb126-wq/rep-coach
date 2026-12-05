import { useState } from 'preact/hooks';
import { loadKind } from '../lib/engine';
import { guideFor, shownExercise, swapsFor } from '../lib/guides';
import { lastSetToFailureAllowed, phaseForWeek, program as p } from '../lib/program';
import { href } from '../lib/route';
import { isYouTubeLink, updateSettings, type AppSettings } from '../lib/settings';
import type { Exercise } from '../lib/types';
import { ExercisePhotos } from './ExercisePhotos';
import { planLine, RIGHT_ARM_SAFETY } from './ExerciseRow';
import { IconChevronRight, IconPlay } from './icons';
import { toast } from './ui';

/** The slow part of the tempo for the small box: "2-3 s down". */
export function slowPart(tempo: string): string {
  const parts = tempo.split(',').map((t) => t.trim());
  return parts.find((t) => /\d-\d s/.test(t)) ?? [...parts].reverse().find((t) => /\d s/.test(t)) ?? parts[0] ?? tempo;
}

function effortRule(ex: Exercise, week: number): { line1: string; line2?: string } {
  if (ex.noFailure) return { line1: 'Stop 1-2 short', line2: 'never to failure' };
  if (lastSetToFailureAllowed(p, ex, week)) return { line1: 'Last set can', line2: 'go to failure' };
  const { min, max } = phaseForWeek(p, week).rir;
  return { line1: `Stop ${min === max ? `about ${min}` : `${min}-${max}`} reps`, line2: 'short of failure' };
}

/** The exercise guide (spec 8): photos, tags, video, tempo, steps, mistakes, the plan, swaps. */
export function GuideView({ ex, settings, week, inWorkout = false }: { ex: Exercise; settings: AppSettings; week: number; inWorkout?: boolean }) {
  const guide = guideFor(ex.id);
  const shown = shownExercise(ex, loadKind(ex, settings.gym));
  const [editVideo, setEditVideo] = useState(false);
  const [videoText, setVideoText] = useState('');
  const myVideo = settings.videoLinks[ex.id];
  const lighter = settings.lighterWeeks.includes(week);
  const rule = effortRule(ex, week);
  const swaps = swapsFor(ex.id, settings.gym.smithMachine);

  const saveVideo = () => {
    const url = videoText.trim();
    if (!isYouTubeLink(url)) {
      toast('Paste a YouTube link (youtube.com or youtu.be).');
      return;
    }
    updateSettings((s) => ({ ...s, videoLinks: { ...s.videoLinks, [ex.id]: url } }));
    setEditVideo(false);
    toast('Video saved for this exercise.');
  };

  return (
    <div class="guide">
      <div>
        <h1 class="title" style="font-size:30px">
          {ex.name}
        </h1>
        {ex.nameNote && <div class="small muted">{ex.nameNote}</div>}
        <div class="tag-row" style="margin-top:8px">
          {guide?.muscles.map((m) => <span class="tag">{m}</span>)}
          <span class="tag neutral">{ex.type === 'compound' ? 'Big lift' : 'Small lift'}</span>
          {guide && <span class="tag neutral">{guide.equipment}</span>}
        </div>
      </div>

      <ExercisePhotos datasetId={shown.datasetId} name={ex.name} />

      {guide && (
        <>
          <div class="guide-row">
            <a class="btn-outline" href={myVideo ?? guide.video} target="_blank" rel="noopener">
              <IconPlay size={16} />
              {myVideo ? 'Watch my video' : 'Watch video'}
            </a>
            <div class="tempo-box">Tempo: {slowPart(guide.tempo)}</div>
          </div>
          {!editVideo ? (
            <div class="small muted">
              {myVideo ? 'Your saved video. ' : 'Opens a YouTube search. '}
              <button type="button" class="link-btn inline" onClick={() => {
                  setVideoText(myVideo ?? '');
                  setEditVideo(true);
                }}>
                {myVideo ? 'Change it' : 'Save a video you like'}
              </button>
              {myVideo && (
                <>
                  {' · '}
                  <button type="button" class="link-btn inline" onClick={() => updateSettings((s) => ({ ...s, videoLinks: Object.fromEntries(Object.entries(s.videoLinks).filter(([k]) => k !== ex.id)) }))}>
                    Back to the search
                  </button>
                </>
              )}
            </div>
          ) : (
            <div class="card" style="display:flex;flex-direction:column;gap:8px">
              <label class="small muted" for={`video-${ex.id}`}>
                In YouTube tap Share, then Copy link, and paste it here.
              </label>
              <input id={`video-${ex.id}`} class="input" type="url" placeholder="https://youtu.be/..." value={videoText} onInput={(e) => setVideoText((e.target as HTMLInputElement).value)} />
              <span class="tag-row">
                <button type="button" class="btn-outline" onClick={saveVideo}>
                  Save video
                </button>
                <button type="button" class="btn-plain" onClick={() => setEditVideo(false)}>
                  Cancel
                </button>
              </span>
            </div>
          )}

          <div class="card">
            <div class="card-title">Step by step</div>
            <ol class="guide-steps">
              {guide.steps.map((s) => (
                <li>{s}</li>
              ))}
            </ol>
            <div class="small muted" style="margin-top:8px">
              <b class="sub">Tempo:</b> {guide.tempo}. <b class="sub">Biggest stretch:</b> {guide.stretchFocus}
            </div>
          </div>

          <div class="cue-card">
            <div class="card-title" style="color:var(--cue-ink)">
              Common mistakes
            </div>
            {guide.mistakes.join(' · ')}
          </div>
        </>
      )}

      <div class="plan-box">
        <div>
          <div class="small" style="opacity:0.8">In your plan, week {week}</div>
          <div class="plan-box-main">{planLine(p, ex, week, settings.extraRightArmSet, lighter)}</div>
        </div>
        <div class="plan-box-rule">
          {rule.line1}
          {rule.line2 && <br />}
          {rule.line2}
        </div>
      </div>
      {ex.note && guide?.cue !== ex.note && !/right arm/i.test(ex.note) && <div class="small sub">Program note: {ex.note}</div>}

      {ex.side === 'oneArm' && (
        <div class="card small">
          <b>Right arm first.</b> The left arm then matches the right arm's reps, not more.
          <div class="warning-text" style="margin-top:6px">
            {RIGHT_ARM_SAFETY}
          </div>
        </div>
      )}

      {swaps.length > 0 && (
        <>
          <h2 class="section">Machine busy? Swap it</h2>
          <div class="ex-list">
            {swaps.map((s) =>
              inWorkout ? (
                <div class="card small">
                  <b>{s.name}</b>
                  <div class="sub">{s.why}</div>
                </div>
              ) : (
                <a class="card small swap-link" href={href('library', s.datasetId)}>
                  <span>
                    <b>{s.name}</b>
                    <span class="sub" style="display:block">
                      {s.why}
                    </span>
                  </span>
                  <IconChevronRight />
                </a>
              ),
            )}
          </div>
          <div class="small muted">
            {inWorkout
              ? 'To swap for today, close this guide and tap "All exercises, skip or change order". Same sets and reps; the swap keeps its own history.'
              : 'During a workout, swap under "All exercises, skip or change order". Same sets and reps; the swap keeps its own history.'}
          </div>
        </>
      )}
    </div>
  );
}
