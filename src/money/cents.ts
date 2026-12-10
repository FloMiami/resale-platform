// Exact money: integer cents as BigInt, rates as exact fractions (spec C-8). No floats anywhere.
export type Cents = bigint;
/** An exact non-negative fraction num/den. */
export interface Rate { num: bigint; den: bigint }

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** Half-up rounding of n/d (d > 0), away from zero on exact halves, like Python's ROUND_HALF_UP. */
export function divRoundHalfUp(n: bigint, d: bigint): bigint {
  if (d <= 0n) throw new Error('divisor must be positive');
  if (n < 0n) return -divRoundHalfUp(-n, d);
  return (2n * n + d) / (2n * d);
}

/** Ceiling of n/d for n >= 0, d > 0. */
export function divCeil(n: bigint, d: bigint): bigint {
  return (n + d - 1n) / d;
}

/** cents x rate, rounded half-up to the cent (one computed line). */
export function applyRate(c: Cents, r: Rate): Cents {
  return divRoundHalfUp(c * r.num, r.den);
}

const MONEY_RE = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d{0,2}))?$/;

/** Parses a user-typed non-negative dollar amount ("1,750", "$16,499.00", "0.5"). */
export function parseMoney(input: string): Parsed<Cents> {
  const s = input.trim();
  if (s === '') return { ok: false, error: 'Enter an amount.' };
  if (s.startsWith('-')) return { ok: false, error: 'Amount can’t be negative.' };
  const m = MONEY_RE.exec(s);
  if (!m || (m[1] === undefined && (m[2] === undefined || m[2] === ''))) {
    if (/^\$?\s*[\d,]*\.\d{3,}$/.test(s)) return { ok: false, error: 'Use at most 2 decimal places.' };
    return { ok: false, error: 'Enter a number, like 1,750 or 1750.00.' };
  }
  const whole = BigInt((m[1] ?? '0').replace(/,/g, ''));
  const frac = BigInt((m[2] ?? '').padEnd(2, '0') || '0');
  return { ok: true, value: whole * 100n + frac };
}

const PCT_RE = /^(\d+)?(?:\.(\d{0,4}))?\s*%?$/;

/** Parses a non-negative percent with up to 4 decimals ("10.25") into an exact fraction of 1. */
export function parsePercent(input: string): Parsed<Rate> {
  const s = input.trim();
  if (s === '') return { ok: false, error: 'Enter a percent.' };
  if (s.startsWith('-')) return { ok: false, error: 'Percent can’t be negative.' };
  const m = PCT_RE.exec(s);
  if (!m || (m[1] === undefined && (m[2] === undefined || m[2] === ''))) {
    return { ok: false, error: 'Enter a percent, like 10 or 10.25.' };
  }
  const digits = (m[2] ?? '').padEnd(4, '0');
  const num = BigInt((m[1] ?? '0') + digits);
  return { ok: true, value: { num, den: 1_000_000n } };
}

/** Parses a non-negative whole number (days, miles, hours, years). */
export function parseWhole(input: string): Parsed<bigint> {
  const s = input.trim().replace(/,/g, '');
  if (s === '') return { ok: false, error: 'Enter a number.' };
  if (s.startsWith('-')) return { ok: false, error: 'Can’t be negative.' };
  if (!/^\d+$/.test(s)) return { ok: false, error: 'Enter a whole number.' };
  return { ok: true, value: BigInt(s) };
}

export function rateLt(a: Rate, b: Rate): boolean {
  return a.num * b.den < b.num * a.den;
}
export const ONE: Rate = { num: 1n, den: 1n };

function group(n: bigint): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** "$13,859.43", "-$2,350.06". */
export function formatMoney(c: Cents): string {
  const neg = c < 0n;
  const a = neg ? -c : c;
  return `${neg ? '-' : ''}$${group(a / 100n)}.${(a % 100n).toString().padStart(2, '0')}`;
}

/** Plain decimal string without symbol or grouping: "13859.43", "-2350.06". */
export function centsToDecimal(c: Cents): string {
  const neg = c < 0n;
  const a = neg ? -c : c;
  return `${neg ? '-' : ''}${a / 100n}.${(a % 100n).toString().padStart(2, '0')}`;
}

/** Basis points of a percent (4005 -> "40.05%"). */
export function formatBp(bp: bigint): string {
  const neg = bp < 0n;
  const a = neg ? -bp : bp;
  return `${neg ? '-' : ''}${a / 100n}.${(a % 100n).toString().padStart(2, '0')}%`;
}
