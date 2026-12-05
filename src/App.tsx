import { TabBar, ToastHost } from './components/ui';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { PlanPage } from './pages/PlanPage';
import { SettingsPage } from './pages/SettingsPage';
import { TodayPage } from './pages/TodayPage';
import { WorkoutPage } from './pages/WorkoutPage';
import { useEffect, useState } from 'preact/hooks';
import { isStorageBlocked, onStorageBlocked } from './lib/db';
import { useRoute } from './lib/route';
import { useSessions } from './lib/sessions';
import { useSettings } from './lib/settings';

export function App() {
  const route = useRoute();
  const settings = useSettings();
  const sessions = useSessions();
  const [blocked, setBlocked] = useState(isStorageBlocked());
  useEffect(() => onStorageBlocked(setBlocked), []);
  if (!settings || !sessions) {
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
      {route === 'today' && <TodayPage settings={settings} sessions={sessions} />}
      {route === 'plan' && <PlanPage settings={settings} sessions={sessions} />}
      {route === 'settings' && <SettingsPage settings={settings} sessions={sessions} />}
      {route === 'workout' && <WorkoutPage settings={settings} />}
      {route === 'progress' && (
        <PlaceholderPage
          title="Progress"
          text="Body weight, your main lifts since week 1, right arm vs left arm and measurements will show here. Coming in milestone 5."
        />
      )}
      {route === 'exercises' && (
        <PlaceholderPage
          title="Exercises"
          text="Pictures and step-by-step guides for all 19 exercises in your plan, plus a search across 870+ exercises. Coming in milestone 3."
        />
      )}
      {route !== 'workout' && <TabBar route={route === 'settings' ? 'today' : route} />}
      <ToastHost />
    </div>
  );
}
