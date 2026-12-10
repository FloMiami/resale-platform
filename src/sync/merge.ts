// Last write wins per record (spec C-5). Versions are fixed-width, so string order decides, ties included.
import type { PlainRecord } from '../domain/schema';
import { compareVersions } from './version';

export function lww<T extends { version: string }>(a: T | undefined, b: T): T {
  if (!a) return b;
  return compareVersions(b.version, a.version) > 0 ? b : a;
}

export function mergeRecords(into: Map<string, PlainRecord>, incoming: PlainRecord[]): { changed: number } {
  let changed = 0;
  for (const r of incoming) {
    const cur = into.get(r.id);
    const w = lww(cur, r);
    if (w !== cur) {
      into.set(r.id, w);
      changed++;
    }
  }
  return { changed };
}
