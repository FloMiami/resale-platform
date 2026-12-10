// Export and import (spec AC-16). Everything happens on the device; nothing is sent anywhere.
import { KINDS, SCHEMA_VERSION, sanitizeBody, type Kind, type PlainRecord } from '../domain/schema';
import { isVersion } from './version';

export const EXPORT_APP = 'flip-tracker';

export interface ExportFile { app: string; schemaVersion: number; exportedAt: string; records: PlainRecord[] }

export function buildExport(records: Iterable<PlainRecord>, now = new Date()): ExportFile {
  return { app: EXPORT_APP, schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), records: [...records].map((r) => ({ ...r })) };
}

export function exportJson(records: Iterable<PlainRecord>, now = new Date()): string {
  return JSON.stringify(buildExport(records, now), null, 1);
}

export type ParsedImport = { ok: true; records: PlainRecord[]; exportedAt: string } | { ok: false; error: string };

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function parseImport(text: string): ParsedImport {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That file isn’t valid JSON.' };
  }
  const f = j as Partial<ExportFile>;
  if (!f || f.app !== EXPORT_APP || !Array.isArray(f.records)) return { ok: false, error: 'That isn’t an export from this app.' };
  if (typeof f.schemaVersion !== 'number' || f.schemaVersion > SCHEMA_VERSION) return { ok: false, error: 'That file is from a newer version of the app. Update the app first.' };
  const records: PlainRecord[] = [];
  for (const r of f.records as unknown[]) {
    const x = r as Record<string, unknown>;
    if (!x || typeof x.id !== 'string' || !ID_RE.test(x.id) || !KINDS.includes(x.kind as Kind) || !isVersion(x.version) || typeof x.deleted !== 'boolean') {
      return { ok: false, error: 'The file has a damaged record. Nothing was imported.' };
    }
    const kind = x.kind as Kind;
    const body = x.deleted ? null : sanitizeBody(kind, x.body);
    if (!x.deleted && !body) return { ok: false, error: 'The file has a damaged record. Nothing was imported.' };
    records.push({ id: x.id, kind, schemaVersion: SCHEMA_VERSION, version: x.version, deleted: x.deleted, body });
  }
  return { ok: true, records, exportedAt: typeof f.exportedAt === 'string' ? f.exportedAt : '' };
}

export function exportFileName(now = new Date()): string {
  return `flip-tracker-export-${now.toISOString().slice(0, 10)}.json`;
}
