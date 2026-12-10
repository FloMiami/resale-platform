import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { compareVersions, makeVersion, VERSION_RE } from '../../../src/sync/version';
import { lww, mergeRecords } from '../../../src/sync/merge';
import { Hlc, HLC_KEY } from '../../../src/sync/hlc';
import { memoryKV } from '../../../src/sync/kv';
import { decide, idbOutbox, MESSAGES, type OutboxItem } from '../../../src/sync/outbox';
import { memoryLocker, StoreError } from '../../../src/sync/store';
import type { Comp, PlainRecord } from '../../../src/domain/schema';
import { FakeServer, phone, tick, until } from '../../helpers/phones';

const D1 = 'AAAAAAAAAAAAAAAAAAAAAA';
const D2 = 'BBBBBBBBBBBBBBBBBBBBBB';
const comp = (price: string): Comp => ({ dealId: null, kind: 'sold', sourceUrl: 'https://example.com/1', date: '2026-11-01', price, hours: '', condition: 'good', make: '', model: '', year: '', notes: '' });
const body = (s: { getState(): { records: Map<string, PlainRecord> } }, id: string) => s.getState().records.get(id)?.body as Comp | undefined;

describe('version_format', () => {
  it('15 digits, dash, 22 base64url chars; compares as strings', () => {
    const v = makeVersion(1765300000000, D1);
    expect(v).toBe('001765300000000-' + D1);
    expect(VERSION_RE.test(v)).toBe(true);
    expect(VERSION_RE.source).toBe('^[0-9]{15}-[A-Za-z0-9_-]{22}$');
    expect(() => makeVersion(1, 'short')).toThrow();
    expect(compareVersions(makeVersion(9, D1), makeVersion(10, D1))).toBe(-1); // fixed width: 9 < 10
  });
});

describe('lww', () => {
  const r = (v: string) => ({ version: v });
  it('lww_newer_wins', () => {
    expect(lww(r(makeVersion(5, D1)), r(makeVersion(6, D1))).version).toBe(makeVersion(6, D1));
    expect(lww(r(makeVersion(6, D1)), r(makeVersion(5, D2))).version).toBe(makeVersion(6, D1));
  });
  it('lww_tie_break_deterministic', () => {
    const a = r(makeVersion(5, D1)), b = r(makeVersion(5, D2));
    expect(lww(a, b)).toBe(b);
    expect(lww(b, a)).toBe(b);
    const m1 = new Map(), m2 = new Map();
    mergeRecords(m1, [{ id: 'x', ...a } as never, { id: 'x', ...b } as never]);
    mergeRecords(m2, [{ id: 'x', ...b } as never, { id: 'x', ...a } as never]);
    expect(m1.get('x').version).toBe(m2.get('x').version);
  });
});

describe('hlc_advances_past_seen', () => {
  it('max(now, seen + 1), persisted across launches', () => {
    const kv = memoryKV();
    let now = 1000;
    const h = new Hlc(kv, () => now);
    expect(h.next()).toBe(1000);
    h.observe(5000);
    expect(h.next()).toBe(5001);
    expect(h.next()).toBe(5002);
    const h2 = new Hlc(kv, () => now); // relaunch
    expect(h2.next()).toBe(5003);
    now = 9000;
    expect(h2.next()).toBe(9000);
    expect(kv.get(HLC_KEY)).toBe('9000');
  });
});

describe('outbox_equal_version_is_success', () => {
  const item = { id: 'r', version: makeVersion(10, D1) } as OutboxItem;
  it('decide() on a server view', () => {
    expect(decide(item, { exists: true, version: makeVersion(10, D1), schemaVersion: 1 }, 1)).toEqual({ kind: 'done' });
    expect(decide(item, { exists: true, version: makeVersion(11, D2), schemaVersion: 1 }, 1)).toEqual({ kind: 'replaced', serverVersion: makeVersion(11, D2) });
    expect(decide(item, { exists: true, version: makeVersion(9, D2), schemaVersion: 2 }, 1)).toEqual({ kind: 'update' });
    expect(decide(item, { exists: false }, 1)).toEqual({ kind: 'write' });
  });
  it('an item already on the server leaves the outbox without a second write', async () => {
    const server = new FakeServer();
    const a = await phone(server);
    a.remote.setOnline(false);
    const id = await a.engine.put('comp', null, comp('1'));
    const [it0] = await a.outbox.all();
    server.write(id, it0.wire); // e.g. the SDK's own queue delivered it before the app restarted
    const writes = server.writes;
    a.remote.setOnline(true);
    await until(() => a.engine.getState().pending === 0);
    expect(await a.outbox.all()).toEqual([]);
    expect(server.writes).toBe(writes);
  });
});

describe('future_skew_shows_clock_message', () => {
  it('a write 10 minutes ahead is refused once, the item is kept, no retry loop', async () => {
    const server = new FakeServer();
    const fast = await phone(server, { now: () => Date.now() + 10 * 60_000 });
    await fast.engine.put('comp', null, comp('1'));
    await until(() => fast.engine.getState().status === 'clock');
    const w = server.writes;
    await tick(100);
    expect(server.docs.size).toBe(0);
    expect(server.writes).toBe(w);
    expect(fast.engine.getState().pending).toBe(1);
    expect(MESSAGES.clock).toBe('Check this phone’s date and time.');
  });
});

describe('fake_store_contract', () => {
  it('sync_propagates, offline queue, pending count, tombstones', async () => {
    const server = new FakeServer();
    const a = await phone(server), b = await phone(server);
    const id = await a.engine.put('comp', null, comp('100'));
    await until(() => body(b.engine, id)?.price === '100');
    b.remote.setOnline(false);
    await b.engine.put('comp', id, comp('200'));
    expect(b.engine.getState().pending).toBe(1);
    expect(body(b.engine, id)?.price).toBe('200'); // local view shows the queued edit
    b.remote.setOnline(true);
    await until(() => b.engine.getState().pending === 0 && body(a.engine, id)?.price === '200');
    await a.engine.remove(id);
    await until(() => b.engine.getState().records.get(id)?.deleted === true);
  });
  it('offline_rejected_write_reconciled: the losing edit is viewable and re-appliable', async () => {
    const server = new FakeServer();
    const a = await phone(server), b = await phone(server);
    const id = await a.engine.put('comp', null, comp('1'));
    await until(() => !!body(b.engine, id));
    a.remote.setOnline(false);
    await a.engine.put('comp', id, comp('A-offline'));
    await tick(5);
    await b.engine.put('comp', id, comp('B-newer'));
    await until(() => b.engine.getState().pending === 0);
    a.remote.setOnline(true);
    await until(() => a.engine.getState().replaced.length === 1);
    expect((a.engine.getState().replaced[0].plain.body as Comp).price).toBe('A-offline');
    expect(body(a.engine, id)?.price).toBe('B-newer');
    await a.engine.reapply(id);
    await until(() => body(b.engine, id)?.price === 'A-offline');
    expect(a.engine.getState().replaced.length).toBe(0);
  });
  it('outbox_single_tab_flush', async () => {
    const locker = memoryLocker();
    let inside = 0, max = 0;
    const run = () => locker.tryRun('outbox', async () => { inside++; max = Math.max(max, inside); await tick(20); inside--; });
    const r = await Promise.all([run(), run(), run()]);
    expect(r.filter(Boolean).length).toBe(1);
    expect(max).toBe(1);
  });
  it('old_client_wont_downgrade / outbox_kept_until_update', async () => {
    const server = new FakeServer();
    const newer = await phone(server, { schemaVersion: 2 });
    const id = await newer.engine.put('comp', null, comp('v2'));
    await until(() => newer.engine.getState().pending === 0);
    const old = await phone(server, { schemaVersion: 1 });
    await old.engine.put('comp', id, comp('v1-edit'));
    await until(() => old.engine.getState().status === 'update');
    expect(server.docs.get(id)!.schemaVersion).toBe(2);
    expect(old.engine.getState().pending).toBe(1);
  });
  it('record_cap', async () => {
    const server = new FakeServer();
    const a = await phone(server, { recordCap: 3 });
    for (let i = 0; i < 3; i++) await a.engine.put('comp', null, comp(String(i + 1)));
    await expect(a.engine.put('comp', null, comp('4'))).rejects.toBeInstanceOf(StoreError);
    const anyId = [...a.engine.getState().records.keys()][0];
    await expect(a.engine.put('comp', anyId, comp('9'))).resolves.toBe(anyId); // edits still allowed
  });
  it('vault_not_enabled_waits, then syncs once enabled', async () => {
    const server = new FakeServer();
    server.enabled = false;
    const a = await phone(server);
    await a.engine.put('comp', null, comp('1'));
    await until(() => a.engine.getState().status === 'waiting');
    expect(a.engine.getState().pending).toBe(1);
    server.enabled = true;
    await until(() => a.engine.getState().pending === 0 && a.engine.getState().status === 'ok');
    expect(server.docs.size).toBe(1);
  });
  it('retired_record_stops_writes, retired_shows_unsynced_edits, retired_is_sticky', async () => {
    const server = new FakeServer();
    const a = await phone(server);
    // b's clock is fast, so its edit can't sync: it must stay visible for re-applying later.
    const b = await phone(server, { now: () => Date.now() + 10 * 60_000 });
    await b.engine.put('comp', null, comp('unsynced'));
    await until(() => b.engine.getState().status === 'clock');
    await a.engine.retire();
    await until(() => a.engine.getState().pending === 0);
    await until(() => b.engine.getState().status === 'retired');
    expect(b.engine.getState().unsynced.map((i) => (i.plain.body as Comp).price)).toEqual(['unsynced']);
    await expect(b.engine.put('comp', null, comp('x'))).rejects.toBeInstanceOf(StoreError);
    await expect(a.engine.put('comp', null, comp('x'))).rejects.toBeInstanceOf(StoreError);
    // sticky: even if the retired record disappeared, this phone stays retired
    server.docs.clear();
    const b2 = await phone(server, { kv: b.kv });
    expect(b2.engine.getState().status).toBe('retired');
  });
  it('restore_overrides_vandal', async () => {
    const server = new FakeServer();
    const a = await phone(server), vandal = await phone(server);
    const id = await a.engine.put('comp', null, comp('good'));
    await until(() => !!body(vandal.engine, id));
    const backup = [{ id, kind: 'comp' as const, body: comp('good') }];
    const junk = await vandal.engine.put('comp', null, comp('junk'));
    await vandal.engine.put('comp', id, comp('vandalized'));
    await until(() => vandal.engine.getState().pending === 0);
    const n = await a.engine.restore(backup, true);
    expect(n).toBe(2);
    await until(() => a.engine.getState().pending === 0);
    await until(() => body(vandal.engine, id)?.price === 'good' && vandal.engine.getState().records.get(junk)?.deleted === true);
  });
  it('idb outbox survives a restart (fake-indexeddb)', async () => {
    const server = new FakeServer();
    const ob = idbOutbox('test-vault-' + Math.random());
    const a = await phone(server, { outbox: ob });
    a.remote.setOnline(false);
    const id = await a.engine.put('comp', null, comp('offline'));
    a.engine.close();
    expect((await ob.all()).map((i) => i.id)).toEqual([id]);
    const a2 = await phone(server, { outbox: ob });
    await until(() => a2.engine.getState().pending === 0);
    expect(server.docs.has(id)).toBe(true);
    expect(await ob.all()).toEqual([]);
  });
});
