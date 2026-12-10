// In-memory screen routing (plan: no URL routing). Screen state lives in history.state, never in the URL.
import { useEffect, useState } from 'preact/hooks';

export type Route =
  | { s: 'home' } | { s: 'add' } | { s: 'deal'; id: string; tab?: string } | { s: 'pnl' } | { s: 'settings' } | { s: 'comps' };

let current: Route = (history.state as { route?: Route } | null)?.route ?? { s: 'home' };
const subs = new Set<(r: Route) => void>();

export function go(r: Route, replace = false) {
  current = r;
  const url = location.pathname + location.search; // never a fragment, never the key
  if (replace) history.replaceState({ route: r }, '', url);
  else history.pushState({ route: r }, '', url);
  subs.forEach((f) => f(r));
  window.scrollTo(0, 0);
}

window.addEventListener('popstate', (e) => {
  current = (e.state as { route?: Route } | null)?.route ?? { s: 'home' };
  subs.forEach((f) => f(current));
});

export function useRoute(): Route {
  const [r, set] = useState(current);
  useEffect(() => {
    subs.add(set);
    return () => void subs.delete(set);
  }, []);
  return r;
}
