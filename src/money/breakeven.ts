// Break-even (spec C-8, plan m8/m10): the smallest whole-cent sale price P with profit >= $0.00
// at P and at every higher price. Solved segment by segment: inside a segment profit never decreases.
import type { Cents } from './cents';
import { monotoneSegments } from './feeRule';
import { profitAt, type CalcInputs } from './calc';

const SEARCH_LIMIT: Cents = 10n ** 17n; // far above any allowed input; beyond it there is no break-even

/** Smallest p in [lo, hi) with f(p) >= 0, given f non-decreasing there; null when none. */
function firstNonNegative(f: (p: Cents) => Cents, lo: Cents, hi: Cents | null): Cents | null {
  let top: Cents;
  if (hi === null) {
    top = lo > 0n ? lo : 1n;
    while (f(top) < 0n) {
      top *= 2n;
      if (top > SEARCH_LIMIT) return null;
    }
  } else {
    top = hi - 1n;
    if (top < lo || f(top) < 0n) return null;
  }
  let a = lo;
  let b = top; // f(b) >= 0
  while (a < b) {
    const m = (a + b) / 2n;
    if (f(m) >= 0n) b = m;
    else a = m + 1n;
  }
  return b;
}

/** Returns the break-even sale price in cents, or null ("n/a") when profit never stays at or above zero. */
export function breakEven(i: CalcInputs, totalCost: Cents): Cents | null {
  const f = (p: Cents) => profitAt(i, totalCost, p);
  const starts = monotoneSegments(i.consignmentRule);
  let best: Cents | null = null;
  for (let k = starts.length - 1; k >= 0; k--) {
    const lo = starts[k];
    const hi = k + 1 < starts.length ? starts[k + 1] : null;
    const p = firstNonNegative(f, lo, hi);
    if (p === null) break; // this segment ends below zero, so no lower price can qualify
    best = p;
    if (f(lo) < 0n) break; // the segment's own start is negative; lower segments can't qualify
  }
  return best;
}
