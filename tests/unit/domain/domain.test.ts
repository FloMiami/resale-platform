import { describe, expect, it } from 'vitest';
import { validateUrl, LINK_ATTRS, PUNYCODE_WARNING } from '../../../src/domain/url';
import { COMP_TOS_LINE, isOld, kindLabel, validateComp } from '../../../src/domain/comp';
import { ASKING_LABEL, applySuggestion, suggest } from '../../../src/domain/estimate';
import { allowedMoves, canMove, STATUSES, type Status } from '../../../src/domain/status';
import { checkActuals, pnl } from '../../../src/domain/pnl';
import { newDeal, sanitizeDeal, validateQuickAdd } from '../../../src/domain/deal';
import type { Comp, Deal } from '../../../src/domain/schema';
import { prefilledForm } from '../../../src/money/validate';
import { centsToDecimal, formatBp } from '../../../src/money/cents';

const NOW = new Date('2026-12-09T12:00:00');
const comp = (o: Partial<Comp>): Comp => ({ dealId: 'd1', kind: 'sold', sourceUrl: 'https://example.com/lot/1', date: '2026-11-01', price: '10000', hours: '', condition: 'good', make: '', model: '', year: '', notes: '', ...o });

describe('url_validate', () => {
  it('accepts http and https only, with limits', () => {
    expect(validateUrl('https://www.purplewave.com/auction/1').ok).toBe(true);
    expect(validateUrl('http://example.com/x').ok).toBe(true);
    for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'ftp://x.com/a', 'file:///etc/passwd', 'https://user:pw@x.com/', 'https://user@x.com/', 'example.com', '', 'https://x.com/' + 'a'.repeat(2100), 'https://x .com', 'https://localhost/']) {
      expect(validateUrl(bad).ok, bad).toBe(false);
    }
  });
  it('mixed-script hosts are shown in punycode with a warning', () => {
    const r = validateUrl('https://purplеwave.com/x'); // Cyrillic е
    expect(r.ok && r.host.startsWith('xn--')).toBe(true);
    expect(r.ok && r.warning).toBe(PUNYCODE_WARNING);
    const plain = validateUrl('https://purplewave.com/x');
    expect(plain.ok && plain.warning).toBeNull();
  });
  it('open-listing link attributes', () => expect(LINK_ATTRS).toEqual({ target: '_blank', rel: 'noopener noreferrer' }));
});

describe('quick add', () => {
  it('requires type, make and model, and hammer or bid', () => {
    const r = validateQuickAdd({ type: '', makeModel: ' ', bid: 'x' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['bid', 'makeModel', 'type']);
    const ok = validateQuickAdd({ type: 'chipper', makeModel: 'Vermeer BC1000XL', bid: '6,900', listingUrl: 'https://www.purplewave.com/x' });
    expect(ok.ok && ok.deal.calc.hammer).toBe('6,900');
    expect(ok.ok && ok.deal.status).toBe('watching');
  });
});

describe('comps', () => {
  it('comp_validation', () => {
    expect(validateComp(comp({}), NOW).ok).toBe(true);
    expect(validateComp(comp({ date: '2026-12-31' }), NOW).ok).toBe(false); // sold in the future
    expect(validateComp(comp({ kind: 'asking', date: '2026-12-09' }), NOW).ok).toBe(true);
    expect(validateComp(comp({ price: '0' }), NOW).ok).toBe(false);
    expect(validateComp(comp({ price: '-5' }), NOW).ok).toBe(false);
    expect(validateComp(comp({ sourceUrl: 'javascript:x' }), NOW).ok).toBe(false);
    expect(validateComp(comp({ condition: 'mint' }), NOW).ok).toBe(false);
    expect(isOld(comp({ date: '2025-12-08' }), NOW)).toBe(true);
    expect(isOld(comp({ date: '2025-12-10' }), NOW)).toBe(false);
  });
  it('no_asking_as_sold', () => {
    expect(kindLabel(comp({ kind: 'asking' }))).not.toMatch(/^SOLD/);
    expect(kindLabel(comp({ kind: 'asking' }))).toMatch(/not a sale/);
    expect(kindLabel(comp({ kind: 'sold' }))).toBe('SOLD');
    // three asking comps never produce a sold-based suggestion
    const s = suggest({ year: '', hours: '' }, [comp({ kind: 'asking' }), comp({ kind: 'asking' }), comp({ kind: 'asking' })], false, NOW);
    expect(s.ok).toBe(false);
  });
  it('comp_tos_line_present', () => expect(COMP_TOS_LINE).toBe('Only record information you’re allowed to record from the source site.'));
});

describe('estimates', () => {
  const sold = (p: string, extra: Partial<Comp> = {}) => comp({ price: p, ...extra });
  it('estimate_from_sold (2, 3, 4 comps)', () => {
    expect(suggest({ year: '', hours: '' }, [sold('1'), sold('2')], false, NOW).ok).toBe(false);
    const s3 = suggest({ year: '', hours: '' }, [sold('12,000'), sold('16,499'), sold('14,000')], false, NOW);
    expect(s3.ok && [s3.low, s3.expected, s3.high].map(centsToDecimal)).toEqual(['12000.00', '14000.00', '16499.00']);
    const s4 = suggest({ year: '', hours: '' }, [sold('10,000'), sold('11,000'), sold('12,000.01'), sold('20,000')], false, NOW);
    expect(s4.ok && [s4.low, s4.expected, s4.high].map(centsToDecimal)).toEqual(['10000.00', '11500.01', '20000.00']);
  });
  it('estimate_asking_labeled', () => {
    const s = suggest({ year: '', hours: '' }, [sold('10,000'), sold('11,000'), comp({ kind: 'asking', price: '17,900' })], true, NOW);
    expect(s.ok && s.label).toBe(ASKING_LABEL);
    expect(s.ok && s.basis).toBe('asking comps');
  });
  it('estimate_never_silent: typed prices are never overwritten', () => {
    const s = suggest({ year: '', hours: '' }, [sold('10,000'), sold('11,000'), sold('12,000')], false, NOW);
    if (!s.ok) throw new Error('no suggestion');
    const r = applySuggestion({ low: '9,000', expected: '', high: '' }, { low: 'typed', expected: 'typed', high: 'typed' }, s);
    expect(r.prices).toEqual({ low: '9,000', expected: '11000.00', high: '12000.00' });
    expect(r.filled).toEqual(['expected', 'high']);
  });
  it('estimate_basis_label', () => {
    const s = suggest({ year: '', hours: '' }, [sold('10,000'), sold('11,000'), sold('12,000')], false, NOW);
    if (!s.ok) throw new Error('no suggestion');
    const r = applySuggestion({ low: '', expected: '5', high: '' }, { low: 'typed', expected: 'typed', high: 'typed' }, s);
    expect(r.basis).toEqual({ low: 'sold comps', expected: 'typed', high: 'sold comps' });
  });
  it('comp_mismatch_warning', () => {
    const s = suggest({ year: '2012', hours: '1000' }, [sold('1', { hours: '1300', year: '2012' }), sold('2', { hours: '1400', year: '2013' }), sold('3', { hours: '1000', year: '2005' })], false, NOW);
    if (!s.ok) throw new Error('no suggestion');
    expect(s.comps.map((c) => c.warning)).toEqual([null, 'hours differ by more than 30%', 'age differs by more than 30%']);
    expect(s.comps[0]).toMatchObject({ year: '2012', hours: '1300' });
  });
});

describe('status_transitions', () => {
  const order: Status[] = ['watching', 'bidding', 'won', 'reconditioning', 'listed', 'sold'];
  it('full table', () => {
    for (const from of STATUSES) {
      for (const to of STATUSES) {
        let expected: boolean;
        if (from === to) expected = false;
        else if (to === 'passed') expected = true;
        else if (from === 'passed') expected = to === 'watching';
        else expected = order.indexOf(to) > order.indexOf(from);
        expect(canMove(from, to), `${from}->${to}`).toBe(expected);
      }
    }
    expect(allowedMoves('passed')).toEqual(['watching']);
    expect(allowedMoves('sold')).toEqual(['passed']);
    expect(allowedMoves('watching')).toEqual(['bidding', 'won', 'reconditioning', 'listed', 'sold', 'passed']);
  });
});

function vermeerLowActuals(saleDate = '2026-03-02') {
  return {
    form: { ...prefilledForm('6,900'), taxMode: 'exempt' as const, recon: [{ label: 'paint', amount: '1,700' }], consignment: { type: 'none' as const } },
    salePrice: '16,499', saleDate,
  };
}

describe('sold and P&L', () => {
  it('sold_requires_actuals', () => {
    expect(checkActuals({ form: prefilledForm(''), salePrice: '', saleDate: '' }).ok).toBe(false);
    expect(checkActuals({ ...vermeerLowActuals(), saleDate: '' }).ok).toBe(false);
    expect(checkActuals({ ...vermeerLowActuals(), salePrice: '' }).ok).toBe(false);
  });
  it('golden Vermeer LOW entered as actuals', () => {
    const r = checkActuals(vermeerLowActuals());
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(centsToDecimal(r.realized.totalCost)).toBe('11780.52');
    expect(centsToDecimal(r.realized.profit)).toBe('4718.48');
    expect(formatBp(r.realized.roiBp!)).toBe('40.05%');
    expect(r.realized.daysHeld).toBe(60);
  });
  const mk = (status: Deal['status'], saleDate: string, expected = ''): { id: string; deal: Deal } => {
    const d = newDeal('chipper', 'Vermeer BC1000XL', '6,900');
    d.calc = { ...vermeerLowActuals().form, expected };
    return { id: saleDate + status, deal: { ...d, status, actual: vermeerLowActuals(saleDate) } };
  };
  it('pnl_totals', () => {
    const deals = [mk('sold', '2026-03-02'), mk('sold', '2026-05-01'), mk('listed', '2026-04-01'), mk('passed', '2026-04-01')];
    const all = pnl(deals);
    expect(all.count).toBe(2);
    expect(centsToDecimal(all.totalProfit)).toBe('9436.96');
    expect(formatBp(all.totalRoiBp!)).toBe('40.05%');
    const mar = pnl(deals, '2026-03-01', '2026-03-31');
    expect(mar.count).toBe(1);
    expect(centsToDecimal(mar.totalProfit)).toBe('4718.48');
    expect(pnl(deals, '2026-06-01').count).toBe(0);
  });
  it('variance_calc', () => {
    const r = pnl([mk('sold', '2026-03-02', '17,900')]).rows[0];
    expect(centsToDecimal(r.variance!)).toBe('-1401.00'); // realized 4,718.48 vs expected 6,119.48
    expect(pnl([mk('sold', '2026-03-02', '')]).rows[0].variance).toBeNull();
  });
});

describe('sanitizeDeal', () => {
  it('drops unknown fields and coerces types from untrusted records', () => {
    const d = sanitizeDeal({ makeModel: 'x', status: 'hacked', type: 1, calc: { hammer: 5 }, evil: '<script>' } as never)!;
    expect(d.status).toBe('watching');
    expect(d.type).toBe('other');
    expect(d.calc.hammer).toBe('');
    expect('evil' in d).toBe(false);
  });
});
