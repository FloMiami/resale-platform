// Comps suggest resale prices, only when the user taps (spec AC-7). Typed prices are never overwritten.
import { LIMITS } from '../config/limits';
import { centsToDecimal, divRoundHalfUp, parseMoney, type Cents } from '../money/cents';
import type { Basis, Comp, Deal } from './schema';

export const ASKING_LABEL = 'based on asking prices, not sales';
export const SOLD_LABEL = 'based on sold comps';

export interface CompInfo { year: string; hours: string; kind: Comp['kind']; warning: string | null }
export type Suggestion =
  | { ok: true; low: Cents; expected: Cents; high: Cents; basis: Basis; label: string; comps: CompInfo[] }
  | { ok: false; reason: string };

function mismatch(deal: Pick<Deal, 'year' | 'hours'>, c: Comp, now: Date): string | null {
  const lim = LIMITS.compMismatchPercent / 100;
  const out: string[] = [];
  const dh = Number(deal.hours), ch = Number(c.hours);
  if (deal.hours && c.hours && dh > 0 && Math.abs(ch - dh) / dh > lim) out.push('hours differ by more than 30%');
  const yNow = now.getFullYear();
  const da = yNow - Number(deal.year), ca = yNow - Number(c.year);
  if (deal.year && c.year && da > 0 && Math.abs(ca - da) / da > lim) out.push('age differs by more than 30%');
  return out.length ? out.join('; ') : null;
}

export function median(sorted: Cents[]): Cents {
  const n = sorted.length;
  return n % 2 ? sorted[(n - 1) / 2] : divRoundHalfUp(sorted[n / 2 - 1] + sorted[n / 2], 2n);
}

/** With >= 3 attached sold comps: low = min, expected = median, high = max. Asking comps only if chosen. */
export function suggest(deal: Pick<Deal, 'year' | 'hours'>, comps: Comp[], useAsking: boolean, now = new Date()): Suggestion {
  const chosen = comps.filter((c) => c.kind === 'sold' || (useAsking && c.kind === 'asking'));
  if (chosen.length < LIMITS.minSoldComps) {
    const sold = comps.filter((c) => c.kind === 'sold').length;
    return { ok: false, reason: `Needs at least ${LIMITS.minSoldComps} ${useAsking ? 'comps' : 'sold comps'} (has ${useAsking ? chosen.length : sold}).` };
  }
  const prices = chosen.map((c) => parseMoney(c.price)).filter((p) => p.ok).map((p) => (p as { value: Cents }).value).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const anyAsking = chosen.some((c) => c.kind === 'asking');
  return {
    ok: true, low: prices[0], expected: median(prices), high: prices[prices.length - 1],
    basis: anyAsking ? 'asking comps' : 'sold comps', label: anyAsking ? ASKING_LABEL : SOLD_LABEL,
    comps: chosen.map((c) => ({ year: c.year, hours: c.hours, kind: c.kind, warning: mismatch(deal, c, now) })),
  };
}

/** Fills only empty price fields; returns the new form values and bases. Never touches a typed price. */
export function applySuggestion(
  form: { low: string; expected: string; high: string },
  basis: Deal['basis'],
  s: Extract<Suggestion, { ok: true }>,
): { prices: { low: string; expected: string; high: string }; basis: Deal['basis']; filled: string[] } {
  const prices = { ...form };
  const nb = { ...basis };
  const filled: string[] = [];
  for (const k of ['low', 'expected', 'high'] as const) {
    if (prices[k].trim() === '') {
      prices[k] = centsToDecimal(s[k]);
      nb[k] = s.basis;
      filled.push(k);
    }
  }
  return { prices, basis: nb, filled };
}
