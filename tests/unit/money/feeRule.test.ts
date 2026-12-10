import { describe, expect, it } from 'vitest';
import { compileRule, evalFee, type FeeRuleSpec } from '../../../src/money/feeRule';
import { $ } from '../../helpers/calc';

function fee(spec: FeeRuleSpec, amount: string) {
  const c = compileRule(spec);
  if (!c.ok) throw new Error(c.error);
  return evalFee(c.rule, $(amount));
}

describe('fee_rule_eval', () => {
  it('flat', () => expect(fee({ type: 'flat', amount: '125' }, '50000')).toBe($('125')));
  it('percent', () => expect(fee({ type: 'percent', rate: '10' }, '6900')).toBe($('690')));
  it('percent rounds half-up at the cent', () => {
    expect(fee({ type: 'percent', rate: '10' }, '0.05')).toBe(1n); // 0.5 cent -> 1 cent
    expect(fee({ type: 'percent', rate: '10' }, '0.04')).toBe(0n);
  });
  it('min', () => expect(fee({ type: 'percent', rate: '10', min: '100' }, '500')).toBe($('100')));
  it('cap', () => {
    expect(fee({ type: 'percent', rate: '10', cap: '1,000' }, '25000')).toBe($('1000'));
    expect(fee({ type: 'percent', rate: '10', cap: '1,000' }, '9000')).toBe($('900'));
  });
  const whole: FeeRuleSpec = { type: 'bands', mode: 'whole', bands: [{ from: '0', rate: '8' }, { from: '20,000', rate: '10' }] };
  it('whole bands: one rate for the whole amount', () => {
    expect(fee(whole, '19999.99')).toBe($('1600.00'));
    expect(fee(whole, '20000')).toBe($('2000'));
  });
  const marginal: FeeRuleSpec = { type: 'bands', mode: 'marginal', bands: [{ from: '0', rate: '8' }, { from: '20,000', rate: '10' }] };
  it('marginal bands: each rate only on its slice', () => {
    expect(fee(marginal, '19999.99')).toBe($('1600.00'));
    expect(fee(marginal, '30000')).toBe($('2600'));
  });
  it('flat top band (whole mode), band minimums', () => {
    const rb: FeeRuleSpec = { type: 'bands', mode: 'whole', bands: [
      { from: '0', rate: '10', min: '100' }, { from: '30,000.01', rate: '5.5', min: '3,000' }, { from: '75,000.01', flat: '4,125' }] };
    expect(fee(rb, '500')).toBe($('100'));
    expect(fee(rb, '30000')).toBe($('3000'));
    expect(fee(rb, '30000.01')).toBe($('3000'));
    expect(fee(rb, '60000')).toBe($('3300'));
    expect(fee(rb, '200000')).toBe($('4125'));
  });
  it('rejects rates of 100% or more (m8)', () => {
    expect(compileRule({ type: 'percent', rate: '100' }).ok).toBe(false);
    expect(compileRule({ type: 'bands', mode: 'whole', bands: [{ from: '0', rate: '120' }] }).ok).toBe(false);
    expect(compileRule({ type: 'percent', rate: '99.9999' }).ok).toBe(true);
  });
  it('rejects malformed band tables', () => {
    expect(compileRule({ type: 'bands', mode: 'whole', bands: [{ from: '5', rate: '1' }] }).ok).toBe(false);
    expect(compileRule({ type: 'bands', mode: 'whole', bands: [{ from: '0', rate: '1' }, { from: '0', rate: '2' }] }).ok).toBe(false);
    expect(compileRule({ type: 'bands', mode: 'marginal', bands: [{ from: '0', flat: '5' }] }).ok).toBe(false);
    expect(compileRule({ type: 'bands', mode: 'whole', bands: [{ from: '0', rate: '1', flat: '2' }] }).ok).toBe(false);
    expect(compileRule({ type: 'percent', rate: '10', min: '500', cap: '100' }).ok).toBe(false);
  });
});
