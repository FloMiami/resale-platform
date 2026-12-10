// Deals: quick-add validation and the stored model (spec AC-4).
import { EQUIPMENT_TYPES, type EquipmentType } from '../config/checklists';
import { MACHINE_CLASSES } from '../config/emissions';
import { parseMoney, parseWhole } from '../money/cents';
import { prefilledForm, type CalcForm } from '../money/validate';
import type { FeeRuleSpec } from '../money/feeRule';
import { STATUSES } from './status';
import type { Actuals, Basis, ChecklistEntry, Deal } from './schema';
import { validateUrl } from './url';

export interface QuickAdd {
  type: string; makeModel: string; bid: string;
  listingUrl?: string; year?: string; hours?: string; location?: string; auctionEnd?: string; auctionTz?: string;
  engineTier?: string; serial?: string; notes?: string;
}

export type QuickAddResult = { ok: true; deal: Deal } | { ok: false; errors: Record<string, string> };

export function validateQuickAdd(q: QuickAdd, now = Date.now()): QuickAddResult {
  const errors: Record<string, string> = {};
  if (!EQUIPMENT_TYPES.some((t) => t.id === q.type)) errors.type = 'Pick an equipment type.';
  if (q.makeModel.trim() === '') errors.makeModel = 'Enter the make and model.';
  else if (q.makeModel.length > 120) errors.makeModel = 'Keep it under 120 characters.';
  const bid = parseMoney(q.bid);
  if (!bid.ok) errors.bid = bid.error;
  if (q.listingUrl && q.listingUrl.trim() !== '') {
    const u = validateUrl(q.listingUrl);
    if (!u.ok) errors.listingUrl = u.error;
  }
  if (q.year && q.year.trim() !== '') {
    const y = parseWhole(q.year);
    if (!y.ok || y.value < 1900n || y.value > BigInt(new Date(now).getFullYear() + 1)) errors.year = 'Enter a 4-digit year.';
  }
  if (q.hours && q.hours.trim() !== '' && !parseWhole(q.hours).ok) errors.hours = 'Enter whole hours.';
  if (Object.keys(errors).length) return { ok: false, errors };
  const deal = newDeal(q.type as EquipmentType, q.makeModel.trim(), q.bid.trim(), now);
  const u = q.listingUrl?.trim() ? validateUrl(q.listingUrl) : null;
  return {
    ok: true,
    deal: {
      ...deal,
      listingUrl: u && u.ok ? u.url : '',
      year: q.year?.trim() ?? '', hours: q.hours?.trim() ?? '', location: q.location?.trim() ?? '',
      auctionEnd: q.auctionEnd?.trim() ?? '', auctionTz: q.auctionTz?.trim() ?? '', engineTier: q.engineTier?.trim() ?? '',
      serial: q.serial?.trim() ?? '', notes: q.notes?.trim() ?? '',
    },
  };
}

export function newDeal(type: EquipmentType, makeModel: string, bid: string, now = Date.now()): Deal {
  return {
    type, makeModel, listingUrl: '', year: '', hours: '', location: '', auctionEnd: '', auctionTz: '', engineTier: '',
    serial: '', notes: '', machineClass: '', emissionsRemoved: false, status: 'watching',
    calc: prefilledForm(bid), basis: { low: 'typed', expected: 'typed', high: 'typed' }, checklist: {}, actual: null, createdAt: now,
  };
}

// ---- defensive decoding of records written by the other phone ----
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const s = (v: unknown, d = '', max = 5000) => (typeof v === 'string' ? v.slice(0, max) : d);

function rule(v: unknown, d: FeeRuleSpec): FeeRuleSpec {
  if (!isObj(v)) return d;
  if (v.type === 'none') return { type: 'none' };
  if (v.type === 'flat') return { type: 'flat', amount: s(v.amount, '0', 32) };
  if (v.type === 'percent') return { type: 'percent', rate: s(v.rate, '0', 16), min: s(v.min, '', 32), cap: s(v.cap, '', 32) };
  if (v.type === 'bands' && (v.mode === 'whole' || v.mode === 'marginal') && Array.isArray(v.bands)) {
    return {
      type: 'bands', mode: v.mode,
      bands: v.bands.slice(0, 20).filter(isObj).map((b) => ({ from: s(b.from, '0', 32), rate: s(b.rate, '', 16) || undefined, min: s(b.min, '', 32) || undefined, flat: s(b.flat, '', 32) || undefined })),
    };
  }
  return d;
}

export function sanitizeForm(v: unknown): CalcForm {
  const d = prefilledForm('');
  if (!isObj(v)) return d;
  const pick = <K extends keyof CalcForm>(k: K, allowed?: readonly string[]) => {
    const x = s(v[k], d[k] as string, 32);
    return (allowed && !allowed.includes(x) ? d[k] : x) as CalcForm[K];
  };
  return {
    hammer: pick('hammer'), premium: rule(v.premium, d.premium), taxMode: pick('taxMode', ['rate', 'override', 'exempt']),
    taxRate: pick('taxRate'), taxOverride: pick('taxOverride'), docFees: pick('docFees'), haulMode: pick('haulMode', ['flat', 'miles']),
    haulFlat: pick('haulFlat'), haulMiles: pick('haulMiles'), haulPerMile: pick('haulPerMile'), inspection: pick('inspection'),
    recon: Array.isArray(v.recon) ? v.recon.slice(0, 50).filter(isObj).map((l) => ({ label: s(l.label, '', 80), amount: s(l.amount, '0', 32) })) : [],
    holdingDays: pick('holdingDays'), apr: pick('apr'), storageMonthly: pick('storageMonthly'), otherCosts: pick('otherCosts'),
    consignment: rule(v.consignment, d.consignment), listingFees: pick('listingFees'), otherSelling: pick('otherSelling'),
    low: pick('low'), expected: pick('expected'), high: pick('high'),
  };
}

const BASES: Basis[] = ['typed', 'sold comps', 'asking comps'];

export function sanitizeDeal(v: Record<string, unknown>): Deal | null {
  if (typeof v.makeModel !== 'string') return null;
  const type = EQUIPMENT_TYPES.some((t) => t.id === v.type) ? (v.type as EquipmentType) : 'other';
  const b = isObj(v.basis) ? v.basis : {};
  const basis = (k: string): Basis => (BASES.includes(b[k] as Basis) ? (b[k] as Basis) : 'typed');
  const checklist: Record<string, ChecklistEntry> = {};
  if (isObj(v.checklist)) {
    for (const [k, e] of Object.entries(v.checklist).slice(0, 100)) {
      if (isObj(e) && (e.state === 'done' || e.state === 'na')) checklist[k.slice(0, 40)] = { state: e.state, reason: s(e.reason, '', 300) };
    }
  }
  let actual: Actuals | null = null;
  if (isObj(v.actual)) actual = { form: sanitizeForm(v.actual.form), salePrice: s(v.actual.salePrice, '', 32), saleDate: s(v.actual.saleDate, '', 10) };
  return {
    type, makeModel: s(v.makeModel, '', 120), listingUrl: s(v.listingUrl, '', 2048), year: s(v.year, '', 4), hours: s(v.hours, '', 12),
    location: s(v.location, '', 120), auctionEnd: s(v.auctionEnd, '', 20), auctionTz: s(v.auctionTz, '', 40), engineTier: s(v.engineTier, '', 40),
    serial: s(v.serial, '', 60), notes: s(v.notes),
    machineClass: MACHINE_CLASSES.some((c) => c.id === v.machineClass) ? (v.machineClass as Deal['machineClass']) : '',
    emissionsRemoved: v.emissionsRemoved === true,
    status: STATUSES.includes(v.status as never) ? (v.status as Deal['status']) : 'watching',
    calc: sanitizeForm(v.calc), basis: { low: basis('low'), expected: basis('expected'), high: basis('high') }, checklist, actual,
    createdAt: typeof v.createdAt === 'number' ? v.createdAt : 0,
  };
}
