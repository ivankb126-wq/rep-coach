import { useEffect, useState } from 'preact/hooks';
import { GuideView } from '../components/GuideView';
import { IconBack, IconChevronRight, IconSearch } from '../components/icons';
import { ExercisePhotos } from '../components/ExercisePhotos';
import {
  displayName,
  equipmentLabel,
  imageUrl,
  loadDataset,
  MUSCLE_GROUPS,
  muscleLabel,
  searchDataset,
  type DatasetExercise,
  type MuscleGroup,
} from '../lib/dataset';
import { todayISO } from '../lib/dates';
import { loadKind } from '../lib/engine';
import { guideFor, planIdForDataset, shownExercise } from '../lib/guides';
import { allExercises, program as p } from '../lib/program';
import { goBack, href } from '../lib/route';
import { HomeGuide } from '../components/HomeParts';
import { home, homeExercise, homeHistory, levelOf, planHome } from '../lib/home';
import { atHome, trainingOn } from '../lib/schedule';
import { getSessions } from '../lib/sessions';
import type { AppSettings } from '../lib/settings';
import { exerciseById } from '../lib/workout';

/** The program week shown in guides: this week, or week 1 before the start. */
export function guideWeek(settings: AppSettings): number {
  return Math.min(trainingOn(settings, todayISO()).week, p.weeks);
}

function BackBar({ label, fallback }: { label: string; fallback: 'exercises' | 'today' }) {
  return (
    <div class="topbar">
      <button type="button" class="back-link" onClick={() => goBack(fallback)}>
        <IconBack size={20} />
        Back
      </button>
      <div class="small muted" style="font-weight:600">
        {label}
      </div>
    </div>
  );
}

// ---------------- Exercises tab ----------------

let lastQuery = '';
let lastGroup: MuscleGroup | null = null;

export function ExercisesPage({ settings }: { settings: AppSettings }) {
  const [query, setQuery] = useState(lastQuery);
  const [group, setGroup] = useState<MuscleGroup | null>(lastGroup);
  const [data, setData] = useState<DatasetExercise[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const searching = query.trim() !== '' || group !== null;

  useEffect(() => {
    lastQuery = query;
    lastGroup = group;
    if (!searching || data) return;
    let live = true;
    setError(null);
    loadDataset()
      .then((d) => live && setData(d))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : 'Could not load the exercise library.'));
    return () => {
      live = false;
    };
  }, [searching, data, query, group]);

  const results = data && searching ? searchDataset(data, query, group, 40) : [];
  const total = data && searching ? searchDataset(data, query, group, 10000).length : 0;
  const plan = allExercises(p);

  return (
    <div class="screen">
      <div class="topbar">
        <div class="wordmark">REP COACH</div>
      </div>
      <h1 class="title">Exercises</h1>

      <label class="search-box">
        <IconSearch />
        <input
          type="search"
          class="search-input"
          placeholder="Search 870+ exercises"
          aria-label="Search exercises"
          value={query}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
        />
      </label>
      <div class="chip-row" role="group" aria-label="Muscle group">
        {(Object.keys(MUSCLE_GROUPS) as MuscleGroup[]).map((g) => (
          <button type="button" class={`chip${group === g ? ' on' : ''}`} aria-pressed={group === g} onClick={() => setGroup(group === g ? null : g)}>
            {g}
          </button>
        ))}
      </div>

      {!searching ? (
        <>
        {atHome(settings) && <HomeExercises settings={settings} />}
        {(['A', 'B', 'C'] as const).map((k) => (
          <>
            <h2 class="section">{p.workouts[k].name}</h2>
            <div class="ex-list">
              {p.workouts[k].exercises.map((ex) => {
                const shown = shownExercise(ex, loadKind(ex, settings.gym));
                return (
                  <a class="lib-row" href={href('exercise', ex.id)}>
                    <img class="lib-thumb" src={imageUrl(shown.datasetId, 0)} alt="" loading="lazy" />
                    <span class="lib-main">
                      <span class="ex-name">{ex.name}</span>
                      <span class="ex-plan">{guideFor(ex.id)?.muscles.join(', ')}</span>
                    </span>
                    <IconChevronRight />
                  </a>
                );
              })}
            </div>
          </>
        ))}
        {!atHome(settings) && <HomeExercises settings={settings} />}
        </>
      ) : error ? (
        <div class="card small">
          {error}{' '}
          <button type="button" class="link-btn inline" onClick={() => setData(null)}>
            Try again
          </button>
        </div>
      ) : !data ? (
        <div class="empty">Loading the exercise library...</div>
      ) : results.length === 0 ? (
        <div class="empty">Nothing found. Try fewer or other words, like "row" or "curl".</div>
      ) : (
        <>
          <div class="small muted">{total > results.length ? `Showing ${results.length} of ${total}. Type more to narrow it down.` : `${total} found.`}</div>
          <div class="ex-list">
            {results.map((e) => {
              const planId = planIdForDataset(plan, e.id);
              return (
                <a class="lib-row" href={href('library', e.id)}>
                  <img class="lib-thumb" src={imageUrl(e.id, 0)} alt="" loading="lazy" />
                  <span class="lib-main">
                    <span class="ex-name">{displayName(e)}</span>
                    <span class="ex-plan">
                      {equipmentLabel(e)} · {e.primaryMuscles.map(muscleLabel).join(', ')}
                    </span>
                    {planId && <span class="tag" style="align-self:flex-start;margin-top:4px">In your plan</span>}
                  </span>
                  <IconChevronRight />
                </a>
              );
            })}
          </div>
        </>
      )}
      <div class="small muted" style="margin-top:8px">
        Library and photos: free-exercise-db (public domain), loaded from GitHub. Guides for your gym and home exercises are written for this app.
      </div>
    </div>
  );
}

/** The version he would do next. */
function homeLevelNow(id: string, settings: AppSettings): string {
  const ex = homeExercise(id);
  return ex ? planHome(ex, settings.homeKit, homeHistory(getSessions(), id), 1).pos.level : '';
}

function HomeExercises({ settings }: { settings: AppSettings }) {
  return (
    <>
      <h2 class="section">At home</h2>
      <div class="ex-list">
        {home.exercises.map((ex) => {
          const l = levelOf(ex, homeLevelNow(ex.id, settings));
          const photo = l.datasetId ?? ex.levels.find((x) => x.datasetId)?.datasetId;
          return (
            <a class="lib-row" href={href('exercise', ex.id)}>
              {photo ? <img class="lib-thumb" src={imageUrl(photo, 0)} alt="" loading="lazy" /> : <span class="lib-thumb" />}
              <span class="lib-main">
                <span class="ex-name">{ex.name}</span>
                <span class="ex-plan">{ex.muscles.join(', ')}</span>
              </span>
              <IconChevronRight />
            </a>
          );
        })}
      </div>
    </>
  );
}

// ---------------- Guide for a plan exercise ----------------

export function GuidePage({ id, settings }: { id: string; settings: AppSettings }) {
  const known = allExercises(p).some((e) => e.id === id);
  const homeEx = homeExercise(id);
  return (
    <div class="screen">
      <BackBar label="Exercise guide" fallback="exercises" />
      {homeEx ? (
        <HomeGuide ex={homeEx} kit={settings.homeKit} level={homeLevelNow(id, settings)} />
      ) : known ? (
        <GuideView ex={exerciseById(p, id)} settings={settings} week={guideWeek(settings)} />
      ) : (
        <div class="empty">
          That exercise is not in your plan. <a href={href('exercises')}>See all exercises</a>
        </div>
      )}
    </div>
  );
}

// ---------------- Any exercise from the dataset ----------------

export function LibraryView({ datasetId }: { datasetId: string }) {
  const [data, setData] = useState<DatasetExercise[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    loadDataset()
      .then((d) => live && setData(d))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : 'Could not load the exercise library.'));
    return () => {
      live = false;
    };
  }, [datasetId]);

  if (error) return <div class="card small">{error}</div>;
  if (!data) return <div class="empty">Loading...</div>;
  const e = data.find((x) => x.id === datasetId);
  if (!e) return <div class="empty">This exercise is no longer in the library.</div>;
  const planId = planIdForDataset(allExercises(p), e.id);
  const plan = planId ? exerciseById(p, planId) : null;
  const video = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${displayName(e)} proper form`)}`;

  return (
    <div class="guide">
      <div>
        <h1 class="title" style="font-size:28px">
          {displayName(e)}
        </h1>
        <div class="tag-row" style="margin-top:8px">
          {e.primaryMuscles.map((m) => (
            <span class="tag">{muscleLabel(m)}</span>
          ))}
          <span class="tag neutral">{equipmentLabel(e)}</span>
          <span class="tag neutral">{e.level.charAt(0).toUpperCase() + e.level.slice(1)}</span>
        </div>
      </div>
      <ExercisePhotos datasetId={e.id} name={displayName(e)} />
      <a class="btn-outline" href={video} target="_blank" rel="noopener">
        Watch video (YouTube search)
      </a>
      {plan && (
        <a class="soft-card swap-link" href={href('exercise', plan.id)}>
          <span>
            <b>In your plan:</b> {plan.datasetId === e.id || plan.altDatasetIds?.includes(e.id) ? plan.name : `a swap for ${plan.name.toLowerCase()}`}. Open the guide.
          </span>
          <IconChevronRight />
        </a>
      )}
      {e.instructions.length > 0 && (
        <div class="card">
          <div class="card-title">How to do it</div>
          <ol class="guide-steps">
            {e.instructions.map((s) => (
              <li>{s}</li>
            ))}
          </ol>
          <div class="small muted" style="margin-top:8px">
            From the free-exercise-db library, not checked by Rep Coach. Some tips there are old: for example, knees going past your toes in a squat is fine.
          </div>
        </div>
      )}
      {e.secondaryMuscles.length > 0 && <div class="small muted">Also works: {e.secondaryMuscles.map(muscleLabel).join(', ')}.</div>}
    </div>
  );
}

export function LibraryPage({ datasetId }: { datasetId: string }) {
  return (
    <div class="screen">
      <BackBar label="Exercise library" fallback="exercises" />
      <LibraryView datasetId={datasetId} />
    </div>
  );
}
