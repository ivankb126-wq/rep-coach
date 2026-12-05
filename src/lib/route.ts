import { useEffect, useState } from 'preact/hooks';

// Hash routes (#/plan) work on GitHub Pages without server rules and keep the iPhone back swipe sensible.
export type Route = 'today' | 'plan' | 'progress' | 'exercises' | 'settings' | 'workout';
const ROUTES: readonly Route[] = ['today', 'plan', 'progress', 'exercises', 'settings', 'workout'];

export function parseRoute(hash: string): Route {
  const name = hash.replace(/^#\/?/, '').split(/[/?]/)[0] ?? '';
  return (ROUTES as readonly string[]).includes(name) ? (name as Route) : 'today';
}

export function href(r: Route): string {
  return `#/${r}`;
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parseRoute(location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
