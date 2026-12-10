// The profit calculator (spec C-8). Every computed line is rounded half-up to the cent when computed.
import { applyRate, divRoundHalfUp, type Cents, type Rate } from './cents';
import { evalFee, type FeeRule } from './feeRule';

export type TaxInput = { mode: 'exempt' } | { mode: 'rate'; rate: Rate } | { mode: 'override'; amount: Cents };
export type HaulInput = { mode: 'flat'; amount: Cents } | { mode: 'miles'; miles: bigint; perMile: Cents };

/** Compiled, validated calculator inputs (see validate.ts for the typed-text form). */
export interface CalcInputs {
  hammer: Cents;
  premiumRule: FeeRule;
  tax: TaxInput;
  docFees: Cents;
  hauling: HaulInput;
  inspection: Cents;
  recon: Cents[];
  holdingDays: bigint;
  apr: Rate;
  storageMonthly: Cents;
  otherCosts: Cents;
  consignmentRule: FeeRule;
  listingFees: Cents;
  otherSelling: Cents;
}

export interface CostBreakdown {
  premium: Cents;
  purchasePrice: Cents;
  tax: Cents;
  docFees: Cents;
  hauling: Cents;
  inspection: Cents;
  recon: Cents;
  otherCosts: Cents;
  cashIn: Cents;
  interest: Cents;
  storage: Cents;
  totalCost: Cents;
}

export function costs(i: CalcInputs): CostBreakdown {
  const premium = evalFee(i.premiumRule, i.hammer);
  const purchasePrice = i.hammer + premium;
  const tax = i.tax.mode === 'exempt' ? 0n : i.tax.mode === 'override' ? i.tax.amount : applyRate(purchasePrice, i.tax.rate);
  const hauling = i.hauling.mode === 'flat' ? i.hauling.amount : i.hauling.miles * i.hauling.perMile;
  const recon = i.recon.reduce((a, b) => a + b, 0n);
  const cashIn = purchasePrice + tax + i.docFees + hauling + i.inspection + recon + i.otherCosts;
  const interest = divRoundHalfUp(cashIn * i.apr.num * i.holdingDays, i.apr.den * 365n);
  const storage = divRoundHalfUp(i.storageMonthly * i.holdingDays, 30n);
  return {
    premium, purchasePrice, tax, docFees: i.docFees, hauling, inspection: i.inspection, recon,
    otherCosts: i.otherCosts, cashIn, interest, storage, totalCost: cashIn + interest + storage,
  };
}

export interface SaleResult { salePrice: Cents; consignment: Cents; sellingCost: Cents; netProfit: Cents; roiBp: bigint | null }

/** ROI = net / total as a percent, rounded half-up to 0.01% (returned in basis points); null ("n/a") when total is 0. */
export function roiBp(net: Cents, total: Cents): bigint | null {
  return total === 0n ? null : divRoundHalfUp(net * 10000n, total);
}

export function sellingCost(i: CalcInputs, salePrice: Cents): Cents {
  return evalFee(i.consignmentRule, salePrice) + i.listingFees + i.otherSelling;
}

export function profitAt(i: CalcInputs, totalCost: Cents, salePrice: Cents): Cents {
  return salePrice - sellingCost(i, salePrice) - totalCost;
}

export function sale(i: CalcInputs, c: CostBreakdown, salePrice: Cents): SaleResult {
  const consignment = evalFee(i.consignmentRule, salePrice);
  const sc = consignment + i.listingFees + i.otherSelling;
  const netProfit = salePrice - sc - c.totalCost;
  return { salePrice, consignment, sellingCost: sc, netProfit, roiBp: roiBp(netProfit, c.totalCost) };
}

export const DISCLAIMER = 'Estimate, not a guarantee';
