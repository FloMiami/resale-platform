// Encrypts app records into the only fields Firestore sees (spec C-4, AC-12), and back.
import { fromUtf8, utf8 } from './b64';
import { encodeAad } from './aad';
import { open, seal } from './aead';
import { KINDS, sanitizeBody, type Kind, type PlainRecord } from '../domain/schema';
import { isVersion, versionTime } from '../sync/version';

/** Exactly what is stored in Firestore at /v/{vaultId}/r/{recordId}. */
export interface WireDoc { kind: string; schemaVersion: number; version: string; updatedAt: number; deleted: boolean; ct: string }
export const WIRE_FIELDS = ['kind', 'schemaVersion', 'version', 'updatedAt', 'deleted', 'ct'] as const;

export interface VaultCtx { key: CryptoKey; vaultId: string }

export async function encryptRecord(ctx: VaultCtx, r: PlainRecord, ivForTest?: Uint8Array): Promise<WireDoc> {
  const aad = encodeAad({ vaultId: ctx.vaultId, recordId: r.id, kind: r.kind, schemaVersion: r.schemaVersion, version: r.version, deleted: r.deleted });
  const body = r.deleted ? { tombstone: true } : r.body;
  const ct = await seal(ctx.key, aad, utf8(JSON.stringify(body)), ivForTest);
  return { kind: r.kind, schemaVersion: r.schemaVersion, version: r.version, updatedAt: versionTime(r.version), deleted: r.deleted, ct };
}

export type Decoded = { ok: true; record: PlainRecord } | { ok: false; reason: 'shape' | 'auth' | 'body' };

/** Authenticates the doc against its own visible fields; any mismatch is rejected (the caller keeps its last good copy). */
export async function decryptDoc(ctx: VaultCtx, id: string, d: unknown): Promise<Decoded> {
  if (typeof d !== 'object' || d === null) return { ok: false, reason: 'shape' };
  const w = d as Record<string, unknown>;
  const keys = Object.keys(w).sort().join(',');
  if (keys !== [...WIRE_FIELDS].sort().join(',')) return { ok: false, reason: 'shape' };
  if (typeof w.kind !== 'string' || !KINDS.includes(w.kind as Kind) || typeof w.schemaVersion !== 'number' || !Number.isInteger(w.schemaVersion)
    || !isVersion(w.version) || w.updatedAt !== versionTime(w.version) || typeof w.deleted !== 'boolean' || typeof w.ct !== 'string') {
    return { ok: false, reason: 'shape' };
  }
  const aad = encodeAad({ vaultId: ctx.vaultId, recordId: id, kind: w.kind, schemaVersion: w.schemaVersion, version: w.version, deleted: w.deleted });
  const pt = await open(ctx.key, aad, w.ct);
  if (!pt) return { ok: false, reason: 'auth' };
  let json: unknown;
  try {
    json = JSON.parse(fromUtf8(pt));
  } catch {
    return { ok: false, reason: 'body' };
  }
  const kind = w.kind as Kind;
  const body = w.deleted ? null : sanitizeBody(kind, json);
  if (!w.deleted && body === null) return { ok: false, reason: 'body' };
  return { ok: true, record: { id, kind, schemaVersion: w.schemaVersion, version: w.version, deleted: w.deleted, body } };
}
