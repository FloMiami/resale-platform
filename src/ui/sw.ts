// Service worker registration and the update prompt (spec AC-17, plan T11).
export interface UpdateState { ready: boolean; apply: () => void }

interface TT { createPolicy(n: string, p: { createScriptURL(s: string): string }): { createScriptURL(s: string): unknown } }

/** Under `require-trusted-types-for 'script'`, register() needs a TrustedScriptURL. This policy allows
 *  exactly one URL, our own same-origin worker, and nothing else (AC-19). */
function swUrl(url: string): unknown {
  const tt = (globalThis as { trustedTypes?: TT }).trustedTypes;
  if (!tt) return url;
  return tt.createPolicy('sw-url', {
    createScriptURL(s) {
      if (s !== url) throw new TypeError('blocked script URL');
      return s;
    },
  }).createScriptURL(url);
}

export function registerSw(onReady: () => void): UpdateState {
  const state: UpdateState = { ready: false, apply: () => undefined };
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return state;
  const base = import.meta.env.BASE_URL;
  void navigator.serviceWorker.register(swUrl(base + 'sw.js') as string, { scope: base }).then((reg) => {
    const offer = (w: ServiceWorker | null) => {
      if (!w || !navigator.serviceWorker.controller) return; // first install: nothing to update
      state.ready = true;
      state.apply = () => {
        navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
        w.postMessage('SKIP_WAITING');
      };
      onReady();
    };
    if (reg.waiting) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });
    void reg.update().catch(() => undefined); // check on every launch
  }).catch(() => undefined);
  return state;
}
