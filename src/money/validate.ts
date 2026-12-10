// Turns the typed calculator form into exact inputs, or clear messages (spec AC-1).
import { LIMITS } from '../config/limits';
import { PREFILLS } from '../config/prefills';
import { parseMoney, parsePercent, parseWhole, rateLt, type Cents } from './cents';
import { compileRule, type FeeRuleSpec } from './feeRule';
import type { CalcInputs } from './calc';

export interface ReconLine { label: string; amount: string }
export interface CalcForm {
  hammer: string;
  premium: FeeRuleSpec;
  taxMode: 'rate' | 'override' | 'exempt';
  taxRate: string;
  taxOverride: string;
  docFees: string;
  haulMode: 'flat' | 'miles';
  haulFlat: string;
  haulMiles: string;
  haulPerMile: string;
  inspection: string;
  recon: ReconLine[];
  holdingDays: string;
  apr: string;
  storageMonthly: string;
  otherCosts: string;
  consignment: FeeRuleSpec;
  listingFees: string;
  otherSelling: string;
  low: string;
  expected: string;
  high: string;
}

export interface Prices { low: Cents | null; expected: Cents | null; high: Cents | null }
export type Validated = { ok: true; inputs: CalcInputs; prices: Prices } | { ok: false; errors: Record<string, string> };

export function prefilledForm(hammer = ''): CalcForm {
  return {
    hammer,
    premium: { type: 'percent', rate: PREFILLS.premiumPercent },
    taxMode: 'rate',
    taxRate: PREFILLS.taxPercent,
    taxOverride: '',
    docFees: '0',
    haulMode: 'flat',
    haulFlat: PREFILLS.haulFlat,
    haulMiles: '',
    haulPerMile: PREFILLS.haulPerMile,
    inspection: PREFILLS.inspection,
    recon: [],
    holdingDays: PREFILLS.holdingDays,
    apr: PREFILLS.aprPercent,
    storageMonthly: PREFILLS.storageMonthly,
    otherCosts: '0',
    consignment: { type: 'percent', rate: PREFILLS.consignmentPercent },
    listingFees: '0',
    otherSelling: '0',
    low: '',
    expected: '',
    high: '',
  };
}

export function validateCalc(f: CalcForm): Validated {
  const errors: Record<string, string> = {};
  const money = (key: string, v: string, required = false): Cents => {
    if (!required && v.trim() === '') return 0n;
    const p = parseMoney(v);
    if (!p.ok) { errors[key] = p.error; return 0n; }
    if (p.value > LIMITS.moneyCeilingCents) { errors[key] = 'That’s above the $10,000,000 limit.'; return 0n; }
    return p.value;
  };
  const optPrice = (key: string, v: string): Cents | null => (v.trim() === '' ? null : money(key, v, true));

  const hammer = money('hammer', f.hammer, true);
  const prem = compileRule(f.premium);
  if (!prem.ok) errors.premium = prem.error;
  let tax: CalcInputs['tax'] = { mode: 'exempt' };
  if (f.taxMode === 'rate') {
    const r = parsePercent(f.taxRate);
    if (!r.ok) errors.taxRate = r.error;
    else if (!rateLt(r.value, { num: 1n, den: 1n })) errors.taxRate = 'Tax rate must be under 100%.';
    else tax = { mode: 'rate', rate: r.value };
  } else if (f.taxMode === 'override') {
    tax = { mode: 'override', amount: money('taxOverride', f.taxOverride, true) };
  }
  const docFees = money('docFees', f.docFees);
  let hauling: CalcInputs['hauling'] = { mode: 'flat', amount: 0n };
  if (f.haulMode === 'flat') hauling = { mode: 'flat', amount: money('haulFlat', f.haulFlat) };
  else {
    const mi = parseWhole(f.haulMiles);
    if (!mi.ok) errors.haulMiles = mi.error;
    else if (mi.value > 20000n) errors.haulMiles = 'That’s more than 20,000 miles.';
    hauling = { mode: 'miles', miles: mi.ok ? mi.value : 0n, perMile: money('haulPerMile', f.haulPerMile, true) };
  }
  const inspection = money('inspection', f.inspection);
  const recon = f.recon.map((l, idx) => money(`recon.${idx}`, l.amount));
  const d = parseWhole(f.holdingDays);
  let holdingDays = 0n;
  if (!d.ok) errors.holdingDays = d.error;
  else if (d.value > BigInt(LIMITS.maxHoldingDays)) errors.holdingDays = `At most ${LIMITS.maxHoldingDays} days.`;
  else holdingDays = d.value;
  const a = parsePercent(f.apr);
  let apr = { num: 0n, den: 1n };
  const aprMax = parsePercent(LIMITS.aprMaxPercent);
  if (!a.ok) errors.apr = a.error;
  else if (aprMax.ok && rateLt(aprMax.value, a.value)) errors.apr = `APR can’t be above ${LIMITS.aprMaxPercent}%.`;
  else apr = a.value;
  const storageMonthly = money('storageMonthly', f.storageMonthly);
  const otherCosts = money('otherCosts', f.otherCosts);
  const cons = compileRule(f.consignment);
  if (!cons.ok) errors.consignment = cons.error;
  const listingFees = money('listingFees', f.listingFees);
  const otherSelling = money('otherSelling', f.otherSelling);
  const prices: Prices = { low: optPrice('low', f.low), expected: optPrice('expected', f.expected), high: optPrice('high', f.high) };
  if (prices.low !== null && prices.expected !== null && prices.low > prices.expected) errors.low = 'Low can’t be above expected.';
  if (prices.expected !== null && prices.high !== null && prices.expected > prices.high) errors.high = 'High can’t be below expected.';
  if (prices.low !== null && prices.high !== null && prices.low > prices.high) errors.high = 'High can’t be below low.';

  if (Object.keys(errors).length || !prem.ok || !cons.ok) return { ok: false, errors };
  return {
    ok: true,
    prices,
    inputs: {
      hammer, premiumRule: prem.rule, tax, docFees, hauling, inspection, recon, holdingDays, apr,
      storageMonthly, otherCosts, consignmentRule: cons.rule, listingFees, otherSelling,
    },
  };
}
