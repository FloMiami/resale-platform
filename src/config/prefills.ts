// Research defaults for new deals (spec Context, C-9, C-10). Labeled "research default" and editable.
export const RESEARCH_SOURCE = {
  url: 'https://github.com/FloMiami/resale-platform/blob/main/research/heavy-equipment.md',
  reviewedOn: '2026-12-09',
  label: 'research default',
} as const;

export const PREFILLS = {
  premiumPercent: '10',
  taxPercent: '10.25',
  haulFlat: '1,750',
  haulPerMile: '3.61',
  inspection: '550',
  holdingDays: '60',
  aprPercent: '10',
  storageMonthly: '0',
  consignmentPercent: '0',
} as const;

/** Which calculator fields start with a research default (for the "research default" label). */
export const PREFILLED_FIELDS = ['premium', 'taxRate', 'haulFlat', 'haulPerMile', 'inspection', 'holdingDays', 'apr', 'storageMonthly', 'consignment'] as const;
