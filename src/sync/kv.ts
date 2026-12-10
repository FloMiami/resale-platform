// Tiny key-value seam so the clock and flags persist in localStorage in the app and in memory in tests.
export interface KV { get(k: string): string | null; set(k: string, v: string): void; del(k: string): void }

export function memoryKV(init: Record<string, string> = {}): KV {
  const m = new Map(Object.entries(init));
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), del: (k) => void m.delete(k) };
}

export function localKV(): KV {
  return {
    get: (k) => localStorage.getItem(k),
    set: (k, v) => localStorage.setItem(k, v),
    del: (k) => localStorage.removeItem(k),
  };
}
