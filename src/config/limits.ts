// Configurable limits (C-10). Changing these is a config change, not a code change.
export const LIMITS = {
  /** Largest money amount accepted in any input, in cents ($10,000,000.00). */
  moneyCeilingCents: 1_000_000_000n,
  /** Highest APR accepted, in percent. */
  aprMaxPercent: '100',
  /** Longest holding period accepted, in days. */
  maxHoldingDays: 3650,
  /** Most records a vault may hold (AC-15). */
  recordCap: 2000,
  /** Largest ciphertext accepted, in characters (mirrors firestore.rules). */
  ctMaxChars: 65536,
  /** Longest URL accepted (AC-5). */
  urlMaxLength: 2048,
  /** Sold comps needed before a suggestion is offered (AC-7). */
  minSoldComps: 3,
  /** Comps older than this many months show "old" (AC-6). */
  compOldMonths: 12,
  /** Year or hours difference that triggers a mismatch warning (AC-7), percent. */
  compMismatchPercent: 30,
  /** Presets reviewed longer ago than this show "unverified" (AC-3). */
  presetStaleDays: 90,
} as const;
