// Realized profit and the P&L (spec AC-8). Only sold deals count.
import { parseMoney, type Cents } from '../money/cents';
import { costs, roiBp, sale } from '../money/calc';
import { validateCalc } from '../money/validate';
import type { Actuals, Deal } from './schema';

export type ActualsCheck = { ok: true; realized: Realized } | { ok: false; errors: Record<string, string> };
export interface Realized { salePrice: Cents; totalCost: Cents; profit: Cents; roiBp: bigint | null; daysHeld: number; saleDate: string }

/** Sold requires a sale price, a sale date and valid actual costs; then profit and ROI per C-8. */
export function checkActuals(a: Actuals): ActualsCheck {
  const errors: Record<string, string> = {};
  const sp = parseMoney(a.salePrice);
  if (!sp.ok) errors.salePrice = 'Sale price: ' + sp.error;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.saleDate) || Number.isNaN(Date.parse(a.saleDate))) errors.saleDate = 'Enter the sale date.';
  const v = validateCalc({ ...a.form, low: '', expected: '', high: '' });
  if (!v.ok) for (const [k, m] of Object.entries(v.errors)) errors['actual.' + k] = m;
  if (!v.ok || !sp.ok || errors.saleDate) return { ok: false, errors };
  const c = costs(v.inputs);
  const s = sale(v.inputs, c, sp.value);
  return { ok: true, realized: { salePrice: sp.value, totalCost: c.totalCost, profit: s.netProfit, roiBp: s.roiBp, daysHeld: Number(v.inputs.holdingDays), saleDate: a.saleDate } };
}

/** Profit the deal's own estimate expected at its expected price (null when it has none). */
export function expectedProfit(d: Deal): Cents | null {
  const v = validateCalc(d.calc);
  if (!v.ok || v.prices.expected === null) return null;
  const c = costs(v.inputs);
  return sale(v.inputs, c, v.prices.expected).netProfit;
}

export interface PnlRow { id: string; deal: Deal; realized: Realized; variance: Cents | null }
export interface Pnl { rows: PnlRow[]; totalProfit: Cents; totalCost: Cents; totalRoiBp: bigint | null; count: number }

/** Sold deals with a sale date in [from, to] (inclusive, YYYY-MM-DD; empty = open). */
export function pnl(deals: { id: string; deal: Deal }[], from = '', to = ''): Pnl {
  const rows: PnlRow[] = [];
  for (const { id, deal } of deals) {
    if (deal.status !== 'sold' || !deal.actual) continue;
    const r = checkActuals(deal.actual);
    if (!r.ok) continue;
    if (from && r.realized.saleDate < from) continue;
    if (to && r.realized.saleDate > to) continue;
    const e = expectedProfit(deal);
    rows.push({ id, deal, realized: r.realized, variance: e === null ? null : r.realized.profit - e });
  }
  rows.sort((a, b) => (a.realized.saleDate < b.realized.saleDate ? 1 : -1));
  const totalProfit = rows.reduce((a, r) => a + r.realized.profit, 0n);
  const totalCost = rows.reduce((a, r) => a + r.realized.totalCost, 0n);
  return { rows, totalProfit, totalCost, totalRoiBp: roiBp(totalProfit, totalCost), count: rows.length };
}
