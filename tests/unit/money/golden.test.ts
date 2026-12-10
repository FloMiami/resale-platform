import { describe, expect, it } from 'vitest';
import golden from '../../fixtures/golden.json';
import research from '../../fixtures/research.json';
import { centsToDecimal, formatBp } from '../../../src/money/cents';
import { costs, profitAt, sale } from '../../../src/money/calc';
import { breakEven } from '../../../src/money/breakeven';
import { $, inputs, zeroForm } from '../../helpers/calc';
import type { CalcForm } from '../../../src/money/validate';

const d = centsToDecimal;
const pct = (bp: bigint | null) => (bp === null ? 'n/a' : formatBp(bp));

function vermeer(tag: 'LOW' | 'HIGH', cons15 = false) {
  const g = golden.vermeer[tag];
  const form: Partial<CalcForm> = {
    hammer: g.hammer, premium: { type: 'percent', rate: '10' },
    taxMode: g.taxPercent ? 'rate' : 'exempt', taxRate: g.taxPercent ?? '', haulMode: 'flat', haulFlat: g.haul,
    inspection: g.inspection, recon: [{ label: 'paint and parts', amount: g.recon }], holdingDays: '60', apr: '10',
    storageMonthly: '0', consignment: cons15 ? { type: 'percent', rate: '15' } : { type: 'none' },
  };
  return inputs(form);
}

describe('golden_vermeer', () => {
  for (const tag of ['LOW', 'HIGH'] as const) {
    const g = golden.vermeer[tag];
    it(`${tag} costs`, () => {
      const c = costs(vermeer(tag));
      expect([d(c.premium), d(c.tax), d(c.interest), d(c.totalCost)]).toEqual([g.premium, g.tax, g.interest, g.total]);
    });
    it(`${tag} three sale prices`, () => {
      const i = vermeer(tag);
      const c = costs(i);
      for (const [price, [profit, roi]] of Object.entries(g.sales)) {
        const s = sale(i, c, $(price));
        expect([d(s.netProfit), pct(s.roiBp)]).toEqual([profit, roi]);
      }
    });
    it(`${tag} 15% consignment on $16,499`, () => {
      const i = vermeer(tag, true);
      const c = costs(i);
      const s = sale(i, c, $('16499'));
      expect([d(s.sellingCost), d(s.netProfit), pct(s.roiBp)]).toEqual([g.cons15.sellCost, g.cons15.profit, g.cons15.roi]);
    });
    it(`${tag} break-even`, () => {
      const i = vermeer(tag, true);
      expect(d(breakEven(i, costs(i).totalCost)!)).toBe(g.cons15.breakEven);
    });
  }
});

describe('be_low_edge / be_high_edge', () => {
  for (const [name, tag, at, below] of [['be_low_edge', 'LOW', '13859.43', '13859.42'], ['be_high_edge', 'HIGH', '16882.42', '16882.41']] as const) {
    it(name, () => {
      const i = vermeer(tag, true);
      const t = costs(i).totalCost;
      expect(d(profitAt(i, t, $(at)))).toBe('0.00');
      expect(d(profitAt(i, t, $(below)))).toBe('-0.01');
      expect(d(breakEven(i, t)!)).toBe(at);
    });
  }
});

describe('be_whole_band', () => {
  it('skips the price where profit later dips below zero', () => {
    const i = inputs(zeroForm({ hammer: '18,200', consignment: { type: 'bands', mode: 'whole', bands: [{ from: '0', rate: '8' }, { from: '20,000', rate: '10' }] } }));
    const t = costs(i).totalCost;
    expect(d(t)).toBe(golden.wholeBand.total);
    expect(d(profitAt(i, t, $('19999.99')))).toBe('199.99');
    expect(d(profitAt(i, t, $('20000.00')))).toBe('-200.00');
    const be = breakEven(i, t)!;
    expect(d(be)).toBe('20222.22');
    expect(d(profitAt(i, t, be))).toBe('0.00');
    expect(d(profitAt(i, t, be - 1n))).toBe('-0.01');
    expect(d(be)).not.toBe(golden.wholeBand.notThis);
  });
});

describe('golden_friend', () => {
  for (const k of ['a', 'b', 'c'] as const) {
    it(`friend (${k}) (hearsay, assumed inputs)`, () => {
      const g = golden.friend[k];
      const i = inputs({
        hammer: '15000', premium: { type: 'percent', rate: '10' }, taxMode: g.taxPercent ? 'rate' : 'exempt', taxRate: g.taxPercent ?? '',
        haulMode: 'flat', haulFlat: '1750', inspection: '550', recon: [{ label: 'paint and solenoid', amount: g.recon }],
        holdingDays: '60', apr: '10', consignment: { type: 'none' },
      });
      const c = costs(i);
      const s = sale(i, c, $('25000'));
      expect([d(c.premium), d(c.tax), d(c.interest), d(c.totalCost), d(s.netProfit), pct(s.roiBp)])
        .toEqual([g.premium, g.tax, g.interest, g.total, g.profit, g.roi]);
    });
  }
});

describe('research fixture (frozen, within $0.02)', () => {
  it('matches research/flip_calc.py output', () => {
    const r = research.vermeer_low_16499;
    const i = vermeer('LOW');
    const c = costs(i);
    const s = sale(i, c, $('16499'));
    const near = (a: bigint, b: number) => expect(Math.abs(Number(a) - Math.round(b * 100))).toBeLessThanOrEqual(2);
    near(c.premium, r.buyers_premium); near(c.interest, r.interest); near(c.totalCost, r.total_cost); near(s.netProfit, r.profit);
  });
});

describe('be_none', () => {
  it('break-even is n/a when it can never be reached (m8, oracle be_none_when_rate_100pct)', () => {
    // A 100% rate is rejected by compileRule; build it directly to prove breakEven still answers n/a.
    const base = inputs(zeroForm({ hammer: '18,200' }));
    const i = { ...base, consignmentRule: { type: 'percent' as const, rate: { num: 1n, den: 1n }, min: null, cap: null } };
    expect(breakEven(i, costs(i).totalCost)).toBeNull();
  });
  it('break-even is $0.00 with no costs', () => {
    const i = inputs(zeroForm({ hammer: '0' }));
    expect(breakEven(i, costs(i).totalCost)).toBe(0n);
  });
});
