import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildExport, exportJson, parseImport } from '../../../src/sync/backup';
import { makeVersion } from '../../../src/sync/version';
import { newDeal } from '../../../src/domain/deal';
import type { Deal, PlainRecord } from '../../../src/domain/schema';
import { FakeServer, phone, until } from '../../helpers/phones';

const D = 'AAAAAAAAAAAAAAAAAAAAAA';
const rec = (id: string, name: string, t: number): PlainRecord => ({ id, kind: 'deal', schemaVersion: 1, version: makeVersion(t, D), deleted: false, body: newDeal('chipper', name, '1000', 1) });
const name = (r?: PlainRecord) => (r?.body as Deal | undefined)?.makeModel;

describe('backup', () => {
  it('export_roundtrip', () => {
    const recs = [rec('a', 'Vermeer', 1_000), { ...rec('b', 'x', 2_000), deleted: true, body: null }];
    const p = parseImport(exportJson(recs, new Date('2026-12-01T00:00:00Z')));
    if (!p.ok) throw new Error(p.error);
    expect(p.records.map((r) => [r.id, r.version, r.deleted, name(r)])).toEqual(recs.map((r) => [r.id, r.version, r.deleted, name(r)]));
    // a second round trip is lossless (bodies are normalized once by the defensive decoder)
    const p2 = parseImport(exportJson(p.records));
    expect(p2.ok && p2.records).toEqual(p.records);
    expect(p.ok && p.exportedAt).toBe('2026-12-01T00:00:00.000Z');
    expect(buildExport(recs).app).toBe('flip-tracker');
  });
  it('rejects damaged, foreign and newer-schema files without importing anything', () => {
    expect(parseImport('{').ok).toBe(false);
    expect(parseImport(JSON.stringify({ app: 'other', records: [] })).ok).toBe(false);
    expect(parseImport(JSON.stringify({ app: 'flip-tracker', schemaVersion: 99, records: [] })).ok).toBe(false);
    expect(parseImport(JSON.stringify({ app: 'flip-tracker', schemaVersion: 1, records: [{ id: '../x', kind: 'deal', version: 'v', deleted: false }] })).ok).toBe(false);
  });
  it('import_merge_lww: only file records with a newer version are applied', async () => {
    const server = new FakeServer();
    const a = await phone(server);
    const t = Date.now();
    await a.engine.merge([rec('old', 'phone copy', t), rec('new', 'phone copy', t)]);
    await until(() => a.engine.getState().pending === 0);
    const n = await a.engine.merge([rec('old', 'file is older', t - 10), rec('new', 'file is newer', t + 10), rec('fresh', 'only in file', t)]);
    expect(n).toBe(2);
    const r = a.engine.getState().records;
    expect([name(r.get('old')), name(r.get('new')), name(r.get('fresh'))]).toEqual(['phone copy', 'file is newer', 'only in file']);
    await until(() => a.engine.getState().pending === 0);
  });
  it('export_no_network: backup code has no network or SDK access', () => {
    const src = readFileSync('src/sync/backup.ts', 'utf8');
    for (const bad of ['fetch(', 'XMLHttpRequest', 'firebase', 'sendBeacon', 'WebSocket', 'import(']) expect(src).not.toContain(bad);
  });
});
