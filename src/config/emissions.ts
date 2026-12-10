// Emissions notices, one per machine class (spec AC-10, C-10). Hedged, informational, never a legal conclusion.
export const MACHINE_CLASSES = [
  { id: 'offroad', label: 'Self-propelled off-road' },
  { id: 'portable', label: 'Portable or towable engine' },
  { id: 'onroad', label: 'On-road truck' },
] as const;
export type MachineClass = (typeof MACHINE_CLASSES)[number]['id'];

export interface Notice { text: string; sourceUrl: string; reviewedOn: string }

export const EMISSIONS_NOTICES: Record<MachineClass, Notice> = {
  offroad: {
    text: 'This machine may be subject to California rules for in-use off-road diesel fleets if it will be used or sold in California. Confirm with CARB and your local air district.',
    sourceUrl: 'https://ww2.arb.ca.gov/our-work/programs/use-road-diesel-fueled-fleets-regulation',
    reviewedOn: '2026-12-09',
  },
  portable: {
    text: 'This engine may be subject to California rules for portable engines (local air district permits; PERP registration) if it will be used or sold in California. Confirm with CARB and your local air district.',
    sourceUrl: 'https://ww2.arb.ca.gov/our-work/programs/portable-equipment-registration-program-perp',
    reviewedOn: '2026-12-09',
  },
  onroad: {
    text: 'This truck may be subject to California rules for on-road diesel trucks if it will be used or sold in California. Confirm with CARB and your local air district.',
    sourceUrl: 'https://ww2.arb.ca.gov/our-work/programs/truck-and-bus-regulation',
    reviewedOn: '2026-12-09',
  },
};

export const TAMPER_NOTICE = 'Removing or disabling emissions controls may violate federal and state law.';
export const TAMPER_SOURCE = 'https://www.ecfr.gov/current/title-40/section-1068.101';

export function noticeFor(c: MachineClass): Notice {
  return EMISSIONS_NOTICES[c];
}
