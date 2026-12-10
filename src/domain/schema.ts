// Record shapes and the schema version (spec AC-17). Remote content is validated before use.
import type { CalcForm } from '../money/validate';
import type { EquipmentType } from '../config/checklists';
import type { MachineClass } from '../config/emissions';
import type { Status } from './status';
import { sanitizeDeal } from './deal';

export const SCHEMA_VERSION = 1;
export type Kind = 'deal' | 'comp' | 'retired';
export const KINDS: Kind[] = ['deal', 'comp', 'retired'];

export type Basis = 'typed' | 'sold comps' | 'asking comps';
export interface ChecklistEntry { state: 'done' | 'na'; reason?: string }
export interface Actuals { form: CalcForm; salePrice: string; saleDate: string }

export interface Deal {
  type: EquipmentType;
  makeModel: string;
  listingUrl: string;
  year: string;
  hours: string;
  location: string;
  auctionEnd: string;
  auctionTz: string;
  engineTier: string;
  serial: string;
  notes: string;
  machineClass: MachineClass | '';
  emissionsRemoved: boolean;
  status: Status;
  calc: CalcForm;
  basis: { low: Basis; expected: Basis; high: Basis };
  checklist: Record<string, ChecklistEntry>;
  actual: Actuals | null;
  createdAt: number;
}

export interface Comp {
  dealId: string | null;
  kind: 'sold' | 'asking';
  sourceUrl: string;
  date: string;
  price: string;
  hours: string;
  condition: string;
  make: string;
  model: string;
  year: string;
  notes: string;
}

export interface Retired { retiredAt: number }

export type Body = Deal | Comp | Retired;

/** A decrypted record as the app sees it. */
export interface PlainRecord<B = Body> {
  id: string;
  kind: Kind;
  schemaVersion: number;
  version: string;
  deleted: boolean;
  body: B | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 5000): string => (typeof v === 'string' ? v.slice(0, max) : '');

/** Coerces untrusted decrypted JSON into the expected shape (strings stay strings; unknown keys dropped). */
export function sanitizeBody(kind: Kind, v: unknown): Body | null {
  if (!isObj(v)) return null;
  if (kind === 'retired') return { retiredAt: typeof v.retiredAt === 'number' ? v.retiredAt : 0 };
  if (kind === 'comp') {
    return {
      dealId: typeof v.dealId === 'string' ? v.dealId.slice(0, 64) : null,
      kind: v.kind === 'asking' ? 'asking' : 'sold',
      sourceUrl: str(v.sourceUrl, 2048), date: str(v.date, 10), price: str(v.price, 32), hours: str(v.hours, 16),
      condition: str(v.condition, 32), make: str(v.make, 100), model: str(v.model, 100), year: str(v.year, 4), notes: str(v.notes),
    };
  }
  return sanitizeDeal(v);
}
