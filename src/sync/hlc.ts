// Hybrid logical clock (spec C-5): next = max(now, highest time seen + 1), high-water mark persisted.
import type { KV } from './kv';

export const HLC_KEY = 'hlc.hw';

export class Hlc {
  constructor(private kv: KV, private now: () => number = () => Date.now()) {}
  private hw(): number {
    const v = Number(this.kv.get(HLC_KEY) ?? '0');
    return Number.isSafeInteger(v) ? v : 0;
  }
  next(): number {
    const t = Math.max(this.now(), this.hw() + 1);
    this.kv.set(HLC_KEY, String(t));
    return t;
  }
  observe(t: number): void {
    if (Number.isSafeInteger(t) && t > this.hw()) this.kv.set(HLC_KEY, String(t));
  }
}
