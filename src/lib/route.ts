import { useEffect, useState } from 'preact/hooks';

// Hash routes (#/plan) work on GitHub Pages without server rules and keep the iPhone back swipe sensible.
// Routes with an id: #/exercise/<plan exercise id>, #/library/<dataset id>, #/run/<finished run id>, #/log/<date>, #/help/<topic>, #/history/<workout id>.
export type Route = 'today' | 'plan' | 'progress' | 'exercises' | 'settings' | 'workout' | 'exercise' | 'library' | 'run' | 'log' | 'help' | 'meals' | 'history';
const ROUTES: readonly Route[] = ['today', 'plan', 'progress', 'exercises', 'settings', 'workout', 'exercise', 'library', 'run', 'log', 'help', 'meals', 'history'];

export interface Place {
  route: Route;
  /** The id after the route name, or "". */
  param: string;
}

export function parsePlace(hash: string): Place {
  const path = (hash.replace(/^#\/?/, '').split('?')[0] ?? '').replace(/\/+$/, '');
  const slash = path.indexOf('/');
  const name = slash < 0 ? path : path.slice(0, slash);
  const rest = slash < 0 ? '' : path.slice(slash + 1);
  if (!(ROUTES as readonly string[]).includes(name)) return { route: 'today', param: '' };
  let param = rest;
  try {
    param = decodeURIComponent(rest);
  } catch {
    // Keep it as typed.
  }
  return { route: name as Route, param };
}

export function href(r: Route, param?: string): string {
  return param ? `#/${r}/${encodeURIComponent(param)}` : `#/${r}`;
}

// Pages opened inside the app, so Back can return to where Ivan came from.
let inAppSteps = 0;
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => inAppSteps++);

/** Go back if the last page was in the app, else to a sensible place. */
export function goBack(fallback: Route) {
  if (inAppSteps > 0) history.back();
  else location.hash = href(fallback);
}

export function usePlace(): Place {
  const [place, setPlace] = useState<Place>(() => parsePlace(location.hash));
  useEffect(() => {
    const on = () => {
      setPlace(parsePlace(location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return place;
}
