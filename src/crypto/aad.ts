// Additional authenticated data (spec C-4, plan m5): length-prefixed fields, so no field can bleed into another.
import { utf8 } from './b64';

export interface AadFields { vaultId: string; recordId: string; kind: string; schemaVersion: number; version: string; deleted: boolean }

/** Each field as UTF-8, preceded by its byte length as a 4-byte big-endian integer, in this fixed order. */
export function encodeAad(f: AadFields): Uint8Array {
  const parts = [f.vaultId, f.recordId, f.kind, String(f.schemaVersion), f.version, f.deleted ? '1' : '0'].map(utf8);
  const out = new Uint8Array(parts.reduce((n, p) => n + 4 + p.length, 0));
  const dv = new DataView(out.buffer);
  let o = 0;
  for (const p of parts) {
    dv.setUint32(o, p.length);
    out.set(p, o + 4);
    o += 4 + p.length;
  }
  return out;
}
