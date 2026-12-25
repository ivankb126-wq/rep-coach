import { TabBar, ToastHost } from './components/ui';
import { PlanPage } from './pages/PlanPage';
import { SettingsPage } from './pages/SettingsPage';
import { TodayPage } from './pages/TodayPage';
import { WorkoutPage } from './pages/WorkoutPage';
import { useEffect, useState } from 'preact/hooks';
import { isStorageBlocked, onStorageBlocked } from './lib/db';
import { usePlace } from './lib/route';
import { ExercisesPage, GuidePage, LibraryPage } from './pages/ExercisesPage';
import { useSessions } from './lib/sessions';
import { useRuns } from './lib/runs';
import { RunPage } from './pages/RunPage';
import { useDays, useMeasurements } from './lib/log';
import { LogPage, ProgressPage } from './pages/ProgressPage';
import { HistoryPage } from './pages/HistoryPage';
import { HelpPage } from './pages/HelpPage';
import { MealsPage } from './pages/MealsPage';
import { loadRecipes, usePlanned } from './lib/pantry';
import { program } from './lib/program';
import { homePhotoUrls, planPhotoUrls, savePlanPhotos } from './lib/pwa';
import { atHome } from './lib/schedule';
import { useSettings } from './lib/settings';

export function App() {
  const { route, param } = usePlace();
  const settings = useSettings();
  const sessions = useSessions();
  const runs = useRuns();
  const days = useDays();
  const measurements = useMeasurements();
  const planned = usePlanned();
  const [blocked, setBlocked] = useState(isStorageBlocked());
  useEffect(() => onStorageBlocked(setBlocked), []);
  // The gym may have bad signal: keep the plan's photos on the phone.
  const gym = settings?.gym;
  const home = settings !== null && atHome(settings);
  useEffect(() => {
    if (gym) void savePlanPhotos([...(home ? homePhotoUrls() : []), ...planPhotoUrls(program, gym)]);
  }, [gym, home]);
  // Pantry Planner's recipe list, so adding a recipe works without signal too.
  useEffect(() => {
    void loadRecipes().catch(() => {});
  }, []);
  if (!settings || !sessions || !runs || !days || !measurements || !planned) {
    return (
      <div class="app">
        {blocked && (
          <div class="screen">
            <h1 class="title">One moment</h1>
            <div class="card sub">
              Rep Coach is updating how it saves your workouts, but an older copy of the app is still open. Close other Rep Coach tabs or windows,
              or close the app fully and open it again. Nothing is lost.
            </div>
          </div>
        )}
      </div>
    );
  }
  return (
    <div class="app" data-theme={settings.colorTheme}>
      {route === 'today' && <TodayPage settings={settings} sessions={sessions} runs={runs} days={days} measurements={measurements} planned={planned} />}
      {route === 'plan' && <PlanPage settings={settings} sessions={sessions} runs={runs} />}
      {route === 'settings' && <SettingsPage settings={settings} sessions={sessions} runs={runs} />}
      {route === 'workout' && <WorkoutPage settings={settings} />}
      {route === 'run' && <RunPage settings={settings} sessions={sessions} runs={runs} param={param} />}
      {route === 'progress' && <ProgressPage settings={settings} sessions={sessions} runs={runs} days={days} measurements={measurements} />}
      {route === 'help' && <HelpPage settings={settings} param={param} hasData={sessions.length > 0 || runs.length > 0 || Object.keys(days).length > 0 || measurements.length > 0} />}
      {route === 'log' && <LogPage settings={settings} days={days} planned={planned} param={param} />}
      {route === 'meals' && <MealsPage settings={settings} planned={planned} />}
      {route === 'history' && <HistoryPage settings={settings} sessions={sessions} runs={runs} param={param} />}
      {route === 'exercises' && <ExercisesPage settings={settings} />}
      {route === 'exercise' && <GuidePage id={param} settings={settings} />}
      {route === 'library' && <LibraryPage datasetId={param} />}
      {route !== 'workout' && route !== 'run' && <TabBar route={route === 'settings' || route === 'log' || route === 'help' || route === 'meals' ? 'today' : route === 'exercise' || route === 'library' ? 'exercises' : route === 'history' ? 'progress' : route} />}
      <ToastHost />
    </div>
  );
}
