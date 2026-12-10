import { parseMoney, type Cents } from '../../src/money/cents';
import { costs, sale, type CalcInputs } from '../../src/money/calc';
import { prefilledForm, validateCalc, type CalcForm } from '../../src/money/validate';

export const $ = (s: string): Cents => {
  const neg = s.startsWith('-');
  const p = parseMoney(neg ? s.slice(1) : s);
  if (!p.ok) throw new Error(`bad money ${s}`);
  return neg ? -p.value : p.value;
};

export function inputs(over: Partial<CalcForm> = {}): CalcInputs {
  const v = validateCalc({ ...prefilledForm('0'), ...over });
  if (!v.ok) throw new Error('invalid form: ' + JSON.stringify(v.errors));
  return v.inputs;
}

/** A form with every cost zeroed; tests set only what they need. */
export function zeroForm(over: Partial<CalcForm> = {}): CalcForm {
  return {
    ...prefilledForm('0'),
    premium: { type: 'none' }, taxMode: 'exempt', haulFlat: '0', inspection: '0', holdingDays: '0', apr: '0',
    consignment: { type: 'none' }, ...over,
  };
}

export function run(over: Partial<CalcForm>, salePrice: string) {
  const i = inputs(over);
  const c = costs(i);
  return { i, c, s: sale(i, c, $(salePrice)) };
}
