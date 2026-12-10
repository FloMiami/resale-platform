// Buyer's-premium presets (spec AC-3, C-10). Config, not code. Every preset says "check the lot page".
import type { FeeRuleSpec } from '../money/feeRule';
import { LIMITS } from './limits';

export interface Preset {
  id: string;
  auction: string;
  /** Hostnames this preset is suggested for (exact host or any subdomain). */
  hosts: string[];
  rule: FeeRuleSpec;
  /** Band mode, stated for every preset (whole/marginal for bands, "n/a" for a single rate). */
  bandMode: 'whole' | 'marginal' | 'n/a';
  sourceUrl: string | null;
  reviewedOn: string | null; // YYYY-MM-DD
  /** true when research read the rule on the source page itself; false when it came from a search snippet (ships "unverified"). The founder still confirms every preset (AC-3 HUMAN). */
  readFromPage: boolean;
  note: string;
}

export const PRESETS_AS_OF = '2026-12-09';

export const PRESETS: Preset[] = [
  {
    id: 'purple-wave',
    auction: 'Purple Wave',
    hosts: ['purplewave.com'],
    rule: { type: 'percent', rate: '10' },
    bandMode: 'n/a',
    sourceUrl: 'https://www.purplewave.com/auction/legal/terms',
    reviewedOn: '2026-12-09',
    readFromPage: true,
    note: 'Flat 10% buyer’s premium, no cap.',
  },
  {
    id: 'bigiron-1000',
    auction: 'BigIron (10%, max $1,000)',
    hosts: ['bigiron.com'],
    rule: { type: 'percent', rate: '10', cap: '1,000' },
    bandMode: 'n/a',
    sourceUrl: 'https://www.bigiron.com/Lots/2026-handy-hbdm72-drum-mulcher',
    reviewedOn: '2026-12-09',
    readFromPage: true,
    note: 'The cap is shown on each lot ($1,000 or $2,500). Pick the one the lot page shows.',
  },
  {
    id: 'bigiron-2500',
    auction: 'BigIron (10%, max $2,500)',
    hosts: ['bigiron.com'],
    rule: { type: 'percent', rate: '10', cap: '2,500' },
    bandMode: 'n/a',
    sourceUrl: 'https://www.bigiron.com/Lots/2026-handy-hbdm72-drum-mulcher',
    reviewedOn: '2026-12-09',
    readFromPage: true,
    note: 'The cap is shown on each lot ($1,000 or $2,500). Pick the one the lot page shows.',
  },
  {
    id: 'ritchie-bros',
    auction: 'Ritchie Bros (US, events from Aug 1, 2026)',
    hosts: ['rbauction.com', 'ritchiebros.com'],
    rule: {
      type: 'bands', mode: 'whole', bands: [
        { from: '0', rate: '10', min: '100' },
        { from: '30,000.01', rate: '5.5', min: '3,000' },
        { from: '75,000.01', flat: '4,125' },
      ],
    },
    bandMode: 'whole',
    sourceUrl: 'https://www.rbauction.com/buying/buyer-fees',
    reviewedOn: '2026-12-09',
    readFromPage: false, // search snippet only; band edges not read from the page itself
    note: '10% (min $100) to $30,000; 5.5% (min $3,000) to $75,000; flat $4,125 above. Plus a $125 documentation fee per titled item: add it under doc fees. Band edges came from a search snippet, not the page.',
  },
];

/** Hosts where fees are set per seller: no preset, the user types them in. */
export const VARIES_BY_SELLER: { name: string; hosts: string[] }[] = [
  { name: 'GovDeals', hosts: ['govdeals.com'] },
  { name: 'Public Surplus', hosts: ['publicsurplus.com'] },
  { name: 'Proxibid', hosts: ['proxibid.com'] },
];
export const VARIES_TEXT = 'fees vary by seller: enter from the lot page';
export const CHECK_LOT_PAGE = 'check the lot page';
export const UNVERIFIED_TEXT = 'unverified';

const DAY_MS = 86_400_000;

/** "unverified" when there's no source, it was never confirmed, or the review is older than the limit. Never blocks use. */
export function presetWarning(p: Preset, today: Date): string | null {
  if (!p.sourceUrl || !p.reviewedOn) return `${UNVERIFIED_TEXT}: no source`;
  const age = Math.floor((today.getTime() - Date.parse(p.reviewedOn + "T00:00:00Z")) / DAY_MS);
  if (age > LIMITS.presetStaleDays) return `${UNVERIFIED_TEXT}: last reviewed ${p.reviewedOn}`;
  if (!p.readFromPage) return `${UNVERIFIED_TEXT}: not yet confirmed against the source page`;
  return null;
}

function hostMatches(host: string, pattern: string): boolean {
  return host === pattern || host.endsWith('.' + pattern);
}

export type HostSuggestion = { kind: 'presets'; presets: Preset[] } | { kind: 'varies'; name: string; text: string } | { kind: 'none' };

/** String match on the URL's host only; never fetches anything. Applied only when the user taps. */
export function suggestForUrl(url: string): HostSuggestion {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return { kind: 'none' };
  }
  const v = VARIES_BY_SELLER.find((s) => s.hosts.some((h) => hostMatches(host, h)));
  if (v) return { kind: 'varies', name: v.name, text: VARIES_TEXT };
  const presets = PRESETS.filter((p) => p.hosts.some((h) => hostMatches(host, h)));
  return presets.length ? { kind: 'presets', presets } : { kind: 'none' };
}
