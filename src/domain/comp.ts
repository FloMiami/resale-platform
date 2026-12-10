// The comps notebook (spec AC-6). Users type comps in by hand; asking is never shown as sold.
import { LIMITS } from '../config/limits';
import { parseMoney, parseWhole } from '../money/cents';
import type { Comp } from './schema';
import { validateUrl } from './url';

export const CONDITIONS = ['excellent', 'good', 'fair', 'poor', 'unknown'] as const;
export const COMP_TOS_LINE = 'Only record information you’re allowed to record from the source site.';
export const KIND_LABEL: Record<Comp['kind'], string> = { sold: 'SOLD', asking: 'ASKING (not a sale)' };

export type CompResult = { ok: true; comp: Comp } | { ok: false; errors: Record<string, string> };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export function todayIso(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function validateComp(c: Comp, now = new Date()): CompResult {
  const errors: Record<string, string> = {};
  if (c.kind !== 'sold' && c.kind !== 'asking') errors.kind = 'Pick sold or asking.';
  const u = validateUrl(c.sourceUrl);
  if (!u.ok) errors.sourceUrl = u.error;
  if (!DATE_RE.test(c.date) || Number.isNaN(Date.parse(c.date))) errors.date = 'Enter a date.';
  else if (c.kind === 'sold' && c.date > todayIso(now)) errors.date = 'A sale date can’t be in the future.';
  const p = parseMoney(c.price);
  if (!p.ok) errors.price = p.error;
  else if (p.value <= 0n) errors.price = 'Price must be more than $0.';
  else if (p.value > LIMITS.moneyCeilingCents) errors.price = 'That’s above the $10,000,000 limit.';
  if (c.hours.trim() !== '' && !parseWhole(c.hours).ok) errors.hours = 'Enter whole hours.';
  if (c.year.trim() !== '') {
    const y = parseWhole(c.year);
    if (!y.ok || y.value < 1900n || y.value > BigInt(now.getFullYear() + 1)) errors.year = 'Enter a 4-digit year.';
  }
  if (!CONDITIONS.includes(c.condition as never)) errors.condition = 'Pick a condition.';
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, comp: { ...c, sourceUrl: u.ok ? u.url : c.sourceUrl } };
}

/** Comps older than the configured age show "old". */
export function isOld(c: Comp, now = new Date()): boolean {
  const cutoff = new Date(now);
  cutoff.setMonth(cutoff.getMonth() - LIMITS.compOldMonths);
  return c.date < todayIso(cutoff);
}

export function kindLabel(c: Comp): string {
  return KIND_LABEL[c.kind];
}
