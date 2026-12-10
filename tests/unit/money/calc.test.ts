import { afterEach, describe, expect, it, vi } from 'vitest';
import table from '../../fixtures/calc_table.json';
import { formatBp, formatMoney } from '../../../src/money/cents';
import { costs, DISCLAIMER, profitAt, sale } from '../../../src/money/calc';
import { breakEven } from '../../../src/money/breakeven';
import { prefilledForm, validateCalc, type CalcForm } from '../../../src/money/validate';
import { PREFILLED_FIELDS, PREFILLS, RESEARCH_SOURCE } from '../../../src/config/prefills';
import type { FeeRuleSpec } from '../../../src/money/feeRule';
import { $, inputs, zeroForm } from '../../helpers/calc';

const dec = (s: string) => $(s.replace(/,/g, ''));
const bpOf = (s: string) => (s === 'n/a' ? null : BigInt(Math.round(Number(s.replace('%', '')) * 100)));

describe('calc_table', () => {
  it('has at least 40 cases', () => expect(table.length).toBeGreaterThanOrEqual(40));
  for (const row of table) {
    it(row.name, () => {
      const i = inputs(row.form as Partial<CalcForm>);
      const c = costs(i);
      const s = sale(i, c, dec(row.sale));
      const e = row.expect;
      expect(c.premium).toBe(dec(e.premium));
      expect(c.tax).toBe(dec(e.tax));
      expect(c.interest).toBe(dec(e.interest));
      expect(c.storage).toBe(dec(e.storage));
      expect(c.totalCost).toBe(dec(e.total));
      expect(s.sellingCost).toBe(dec(e.sellingCost));
      expect(s.netProfit).toBe(dec(e.profit));
      expect(s.roiBp).toBe(bpOf(e.roi));
    });
  }
});

// Seeded PRNG so failures reproduce.
function rng(seed: number) {
  return () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}
const RULES: Record<string, FeeRuleSpec> = {
  none: { type: 'none' },
  flat: { type: 'flat', amount: '425' },
  percent: { type: 'percent', rate: '12.5' },
  percentMinCap: { type: 'percent', rate: '10', min: '300', cap: '2,000' },
  marginal: { type: 'bands', mode: 'marginal', bands: [{ from: '0', rate: '15' }, { from: '10,000', rate: '8' }, { from: '50,000', rate: '3' }] },
  whole: { type: 'bands', mode: 'whole', bands: [{ from: '0', rate: '8' }, { from: '20,000', rate: '10' }] },
  wholeRB: { type: 'bands', mode: 'whole', bands: [{ from: '0', rate: '10', min: '100' }, { from: '30,000.01', rate: '5.5', min: '3,000' }, { from: '75,000.01', flat: '4,125' }] },
};

describe('calc_props', () => {
  for (const [name, rule] of Object.entries(RULES)) {
    it(`${name}: break-even edge, profit >= 0 above it, ROI sign, monotonic where required`, () => {
      const rand = rng(name.length * 7919);
      for (let n = 0; n < 25; n++) {
        const hammer = String(Math.floor(rand() * 60000));
        const i = inputs(zeroForm({ hammer, premium: { type: 'percent', rate: '10' }, taxMode: 'rate', taxRate: '7.5', holdingDays: String(Math.floor(rand() * 200)), apr: '11', listingFees: '50', consignment: rule }));
        const t = costs(i).totalCost;
        const be = breakEven(i, t);
        expect(be).not.toBeNull();
        expect(profitAt(i, t, be!)).toBeGreaterThanOrEqual(0n);
        if (be! > 0n) expect(profitAt(i, t, be! - 1n)).toBeLessThan(0n);
        let prev: bigint | null = null;
        for (let k = 0; k < 60; k++) {
          const p = be! + BigInt(Math.floor(rand() * 10_000_000)) * BigInt(k + 1);
          expect(profitAt(i, t, p)).toBeGreaterThanOrEqual(0n);
        }
        for (let p = 0n; p < 12_000_000n; p += 37_123n) {
          const pr = profitAt(i, t, p);
          const s = sale(i, costs(i), p);
          if (s.roiBp !== null && s.roiBp !== 0n) expect(s.roiBp > 0n).toBe(pr > 0n);
          if (!name.startsWith('whole') && prev !== null) expect(pr).toBeGreaterThanOrEqual(prev);
          prev = pr;
        }
      }
    });
  }
  it('tax is counted once, buy side only', () => {
    const a = inputs(zeroForm({ hammer: '10,000', taxMode: 'rate', taxRate: '10' }));
    const c = costs(a);
    expect(c.tax).toBe($('1000'));
    expect(c.totalCost).toBe($('11000'));
    expect(sale(a, c, $('20000')).sellingCost).toBe(0n);
  });
});

describe('validation', () => {
  const ok = (o: Partial<CalcForm>) => validateCalc({ ...prefilledForm('5,000'), ...o });
  it('rejects negative, non-numeric, ordering, ceiling and APR max with clear messages', () => {
    const cases: [Partial<CalcForm>, string][] = [
      [{ hammer: '-5' }, 'hammer'], [{ hammer: 'abc' }, 'hammer'], [{ hammer: '' }, 'hammer'], [{ inspection: '12.345' }, 'inspection'],
      [{ low: '10', expected: '5' }, 'low'], [{ expected: '10', high: '5' }, 'high'], [{ hammer: '10,000,000.01' }, 'hammer'],
      [{ apr: '100.01' }, 'apr'], [{ holdingDays: '1.5' }, 'holdingDays'], [{ taxRate: '-1' }, 'taxRate'],
    ];
    for (const [o, field] of cases) {
      const v = ok(o);
      expect(v.ok, JSON.stringify(o)).toBe(false);
      if (!v.ok) expect(typeof v.errors[field]).toBe('string');
    }
    expect(ok({ low: '10', expected: '10', high: '10' }).ok).toBe(true);
  });
});

describe('prefill_labeled', () => {
  it('new deals start with the research defaults, each labeled with its source', () => {
    const f = prefilledForm('6,900');
    expect(f.premium).toEqual({ type: 'percent', rate: PREFILLS.premiumPercent });
    expect([f.taxRate, f.haulFlat, f.inspection, f.holdingDays, f.apr, f.storageMonthly]).toEqual(['10.25', '1,750', '550', '60', '10', '0']);
    expect(RESEARCH_SOURCE.label).toBe('research default');
    expect(RESEARCH_SOURCE.url).toMatch(/^https:\/\//);
    expect(PREFILLED_FIELDS.length).toBeGreaterThanOrEqual(8);
  });
});

describe('disclaimer_present', () => {
  it('the calculator exports the exact disclaimer', () => expect(DISCLAIMER).toBe('Estimate, not a guarantee'));
});

describe('calc_offline', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('calculates with every network API disabled', () => {
    const boom = () => { throw new Error('network used'); };
    vi.stubGlobal('fetch', boom);
    vi.stubGlobal('XMLHttpRequest', boom);
    const i = inputs({ hammer: '6,900', taxMode: 'exempt', recon: [{ label: 'x', amount: '1,700' }], consignment: { type: 'none' } });
    expect(formatMoney(costs(i).totalCost)).toBe('$11,780.52');
    expect(formatBp(sale(i, costs(i), $('16499')).roiBp!)).toBe('40.05%');
  });
});
