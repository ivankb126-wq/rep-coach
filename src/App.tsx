import { TabBar, ToastHost } from './components/ui';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { PlanPage } from './pages/PlanPage';
import { SettingsPage } from './pages/SettingsPage';
import { TodayPage } from './pages/TodayPage';
import { useRoute } from './lib/route';
import { useSettings } from './lib/settings';

export function App() {
  const route = useRoute();
  const settings = useSettings();
  if (!settings) return <div class="app" />;
  return (
    <div class="app" data-theme={settings.colorTheme}>
      {route === 'today' && <TodayPage settings={settings} />}
      {route === 'plan' && <PlanPage settings={settings} />}
      {route === 'settings' && <SettingsPage settings={settings} />}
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
      <TabBar route={route === 'settings' ? 'today' : route} />
      <ToastHost />
    </div>
  );
}
