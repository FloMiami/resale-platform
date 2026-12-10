// Due-diligence checklists (spec AC-9, C-10). Informational only, each item with a source and date.
export interface ChecklistItem { id: string; text: string; sourceUrl: string; reviewedOn: string; warning?: boolean }

export const CHECKLIST_NOTE = 'Informational only. Not legal, tax or financial advice.';

const R = '2026-12-09';
const RESEARCH = 'https://github.com/FloMiami/resale-platform/blob/main/research/heavy-equipment.md';
const LIENS = 'https://www.fivewestfinancial.com/blog/check-used-equipment-for-liens-and-theft.html';
const INSPECT = 'https://www.heavydutyyard.com/blog/buying-used-heavy-equipment-inspection-guide';
const PERP = 'https://ww2.arb.ca.gov/sites/default/files/2026-10/PERP%20FAQ_092926.pdf';
const TREE = 'https://arboristpruningwork.com/new-vs-used-tree-service-equipment-cost-guide';
const TIER = 'https://machinetrail.com/blog/tier-3-vs-tier-4-used-excavator-engines';

export const GENERIC_CHECKLIST: ChecklistItem[] = [
  { id: 'title', text: 'Title or bill of sale: know which one you get', sourceUrl: RESEARCH, reviewedOn: R },
  { id: 'ucc', text: 'UCC lien search on the seller and the serial number', sourceUrl: LIENS, reviewedOn: R },
  { id: 'serial', text: 'Serial or VIN on the machine matches the listing and paperwork', sourceUrl: LIENS, reviewedOn: R },
  { id: 'inspection', text: 'Independent inspection (or inspect it yourself on site)', sourceUrl: INSPECT, reviewedOn: R },
  { id: 'fees', text: 'Buyer’s premium and fees confirmed on the lot page', sourceUrl: RESEARCH, reviewedOn: R },
  { id: 'deadlines', text: 'Payment and removal deadlines noted', sourceUrl: RESEARCH, reviewedOn: R },
  { id: 'transport-ins', text: 'Transport insurance arranged for the haul', sourceUrl: INSPECT, reviewedOn: R },
];

export const EQUIPMENT_TYPES = [
  { id: 'chipper', label: 'Chipper or grinder (tow-behind)' },
  { id: 'skid', label: 'Skid steer or CTL' },
  { id: 'bucket', label: 'Bucket truck' },
  { id: 'other', label: 'Other equipment' },
] as const;
export type EquipmentType = (typeof EQUIPMENT_TYPES)[number]['id'];

export const TYPE_CHECKLISTS: Record<EquipmentType, ChecklistItem[]> = {
  chipper: [
    { id: 'no-title', text: 'Many towables sell with no title, only a bill of sale. Make sure that works for your buyer.', sourceUrl: RESEARCH, reviewedOn: R, warning: true },
    { id: 'portable-permit', text: 'Portable engine permit check (local air district; PERP registration in California)', sourceUrl: PERP, reviewedOn: R },
  ],
  skid: [
    { id: 'engine-tier', text: 'Engine tier on the emissions label noted', sourceUrl: TIER, reviewedOn: R },
    { id: 'hours', text: 'Hours checked against wear (tracks, pins, bushings)', sourceUrl: INSPECT, reviewedOn: R },
  ],
  bucket: [
    { id: 'dielectric', text: 'Dielectric test current (no test: price it as a chassis and a bed)', sourceUrl: TREE, reviewedOn: R },
    { id: 'boom', text: 'Boom inspection (cracks, hydraulics, controls)', sourceUrl: TREE, reviewedOn: R },
  ],
  other: [],
};

export function checklistFor(type: EquipmentType): ChecklistItem[] {
  return [...GENERIC_CHECKLIST, ...(TYPE_CHECKLISTS[type] ?? [])];
}
