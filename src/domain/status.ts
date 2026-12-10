// Deal statuses and allowed moves (spec AC-8).
export const STATUSES = ['watching', 'bidding', 'won', 'reconditioning', 'listed', 'sold', 'passed'] as const;
export type Status = (typeof STATUSES)[number];
const FORWARD: Status[] = ['watching', 'bidding', 'won', 'reconditioning', 'listed', 'sold'];

/** Any forward move (skips allowed); any status to passed; passed back to watching. Nothing else. */
export function canMove(from: Status, to: Status): boolean {
  if (from === to) return false;
  if (to === 'passed') return true;
  if (from === 'passed') return to === 'watching';
  return FORWARD.indexOf(to) > FORWARD.indexOf(from);
}

export function allowedMoves(from: Status): Status[] {
  return STATUSES.filter((s) => canMove(from, s));
}
