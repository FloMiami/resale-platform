// Fee rules (spec C-8, plan T1): flat; percent with optional min and cap; bands (whole or marginal).
import { applyRate, divRoundHalfUp, ONE, parseMoney, parsePercent, rateLt, type Cents, type Rate } from './cents';

/** The stored, serializable form (strings, as typed or as configured). */
export type FeeRuleSpec =
  | { type: 'none' }
  | { type: 'flat'; amount: string }
  | { type: 'percent'; rate: string; min?: string; cap?: string }
  | { type: 'bands'; mode: 'whole' | 'marginal'; bands: BandSpec[] };

/** A band starts at `from` (inclusive). It charges a rate (optionally with a minimum) or a flat amount. */
export interface BandSpec { from: string; rate?: string; min?: string; flat?: string }

export type FeeRule =
  | { type: 'none' }
  | { type: 'flat'; amount: Cents }
  | { type: 'percent'; rate: Rate; min: Cents | null; cap: Cents | null }
  | { type: 'bands'; mode: 'whole' | 'marginal'; bands: Band[] };
export interface Band { from: Cents; rate: Rate | null; min: Cents | null; flat: Cents | null }

export type Compiled = { ok: true; rule: FeeRule } | { ok: false; error: string };

function rateOk(r: Rate): string | null {
  return rateLt(r, ONE) ? null : 'A fee rate must be under 100%.';
}

export function compileRule(spec: FeeRuleSpec): Compiled {
  switch (spec.type) {
    case 'none':
      return { ok: true, rule: { type: 'none' } };
    case 'flat': {
      const a = parseMoney(spec.amount);
      return a.ok ? { ok: true, rule: { type: 'flat', amount: a.value } } : { ok: false, error: a.error };
    }
    case 'percent': {
      const r = parsePercent(spec.rate);
      if (!r.ok) return { ok: false, error: r.error };
      const bad = rateOk(r.value);
      if (bad) return { ok: false, error: bad };
      let min: Cents | null = null;
      let cap: Cents | null = null;
      if (spec.min !== undefined && spec.min.trim() !== '') {
        const m = parseMoney(spec.min);
        if (!m.ok) return { ok: false, error: 'Minimum: ' + m.error };
        min = m.value;
      }
      if (spec.cap !== undefined && spec.cap.trim() !== '') {
        const c = parseMoney(spec.cap);
        if (!c.ok) return { ok: false, error: 'Cap: ' + c.error };
        cap = c.value;
      }
      if (min !== null && cap !== null && min > cap) return { ok: false, error: 'The minimum is above the cap.' };
      return { ok: true, rule: { type: 'percent', rate: r.value, min, cap } };
    }
    case 'bands': {
      if (spec.mode !== 'whole' && spec.mode !== 'marginal') return { ok: false, error: 'Bands need a mode: whole or marginal.' };
      if (!spec.bands.length) return { ok: false, error: 'Add at least one band.' };
      const bands: Band[] = [];
      for (const [i, b] of spec.bands.entries()) {
        const from = parseMoney(b.from);
        if (!from.ok) return { ok: false, error: `Band ${i + 1} start: ${from.error}` };
        if (i === 0 && from.value !== 0n) return { ok: false, error: 'The first band must start at $0.' };
        if (i > 0 && from.value <= bands[i - 1].from) return { ok: false, error: 'Band starts must increase.' };
        const hasRate = b.rate !== undefined && b.rate.trim() !== '';
        const hasFlat = b.flat !== undefined && b.flat.trim() !== '';
        if (hasRate === hasFlat) return { ok: false, error: `Band ${i + 1} needs either a rate or a flat amount.` };
        let rate: Rate | null = null;
        let flat: Cents | null = null;
        let min: Cents | null = null;
        if (hasRate) {
          const r = parsePercent(b.rate!);
          if (!r.ok) return { ok: false, error: `Band ${i + 1}: ${r.error}` };
          const bad = rateOk(r.value);
          if (bad) return { ok: false, error: bad };
          rate = r.value;
        } else {
          if (spec.mode === 'marginal') return { ok: false, error: 'Flat bands only work in whole mode.' };
          const f = parseMoney(b.flat!);
          if (!f.ok) return { ok: false, error: `Band ${i + 1}: ${f.error}` };
          flat = f.value;
        }
        if (b.min !== undefined && b.min.trim() !== '') {
          if (spec.mode === 'marginal') return { ok: false, error: 'Band minimums only work in whole mode.' };
          const m = parseMoney(b.min);
          if (!m.ok) return { ok: false, error: `Band ${i + 1} minimum: ${m.error}` };
          min = m.value;
        }
        bands.push({ from: from.value, rate, min, flat });
      }
      return { ok: true, rule: { type: 'bands', mode: spec.mode, bands } };
    }
  }
}

/** The fee charged on `amount` (one computed line, rounded half-up to the cent). */
export function evalFee(rule: FeeRule, amount: Cents): Cents {
  switch (rule.type) {
    case 'none':
      return 0n;
    case 'flat':
      return rule.amount;
    case 'percent': {
      let f = applyRate(amount, rule.rate);
      if (rule.min !== null && f < rule.min) f = rule.min;
      if (rule.cap !== null && f > rule.cap) f = rule.cap;
      return f;
    }
    case 'bands': {
      if (rule.mode === 'whole') {
        let band = rule.bands[0];
        for (const b of rule.bands) if (amount >= b.from) band = b;
        if (band.flat !== null) return band.flat;
        let f = applyRate(amount, band.rate!);
        if (band.min !== null && f < band.min) f = band.min;
        return f;
      }
      // marginal: each rate applies only to the part of the amount inside its band; one rounding at the end.
      const den = 1_000_000n;
      let num = 0n;
      rule.bands.forEach((b, i) => {
        const hi = i + 1 < rule.bands.length ? rule.bands[i + 1].from : null;
        if (amount <= b.from) return;
        const top = hi === null || amount < hi ? amount : hi;
        num += (top - b.from) * b.rate!.num * (den / b.rate!.den);
      });
      return divRoundHalfUp(num, den);
    }
  }
}

/**
 * Starts of the price segments inside which (price - fee) never decreases.
 * Only whole-price bands can jump down at a band edge, so only they split the range (plan m10).
 */
export function monotoneSegments(rule: FeeRule): Cents[] {
  return rule.type === 'bands' && rule.mode === 'whole' ? rule.bands.map((b) => b.from) : [0n];
}

/** A short human description of a rule. */
export function describeRule(spec: FeeRuleSpec): string {
  switch (spec.type) {
    case 'none':
      return 'No fee';
    case 'flat':
      return `Flat $${spec.amount}`;
    case 'percent':
      return `${spec.rate}%` + (spec.min ? `, min $${spec.min}` : '') + (spec.cap ? `, max $${spec.cap}` : '');
    case 'bands':
      return `Bands (${spec.mode} price): ` + spec.bands
        .map((b) => `from $${b.from}: ${b.flat ? `flat $${b.flat}` : `${b.rate}%${b.min ? ` (min $${b.min})` : ''}`}`)
        .join('; ');
  }
}
