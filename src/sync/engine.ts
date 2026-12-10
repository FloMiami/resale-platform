// The sync engine behind the Store (spec AC-14, AC-15, AC-17, AC-20): outbox, reconcile, LWW, guards.
import { LIMITS } from '../config/limits';
import { SCHEMA_VERSION, sanitizeBody, type Body, type Kind, type PlainRecord } from '../domain/schema';
import { decryptDoc, encryptRecord, type VaultCtx } from '../crypto/record';
import { randomB64url } from '../crypto/b64';
import { Hlc } from './hlc';
import type { KV } from './kv';
import { decide, MESSAGES, type ItemState, type OutboxItem, type OutboxStorage, type ServerView } from './outbox';
import { RemoteError, StoreError, type Locker, type Remote, type RemoteSnapshot, type Store, type StoreState, type VaultStatus } from './store';
import { mergeRecords } from './merge';
import { compareVersions, isVersion, makeVersion, versionTime } from './version';

export interface EngineDeps {
  remote: Remote;
  outbox: OutboxStorage;
  ctx: VaultCtx;
  kv: KV;
  deviceId: string;
  locker: Locker;
  now?: () => number;
  schemaVersion?: number;
  recordCap?: number;
  writeTimeoutMs?: number;
  probeEveryMs?: number;
}

type Reason = 'launch' | 'reconnect' | 'user' | 'write';
const ACTIVE: ItemState[] = ['pending', 'waiting', 'clock', 'update'];

export const newRecordId = () => randomB64url(16);

export class SyncEngine implements Store {
  private server = new Map<string, PlainRecord>();
  private items = new Map<string, OutboxItem>();
  private listeners = new Set<(s: StoreState) => void>();
  private decrypted = new Map<string, { version: string; ct: string; rec: PlainRecord | null }>();
  private warnings = new Set<string>();
  private hlc: Hlc;
  private schema: number;
  private flushing = false;
  private again: Reason | null = null;
  private vault: 'unknown' | 'ok' | 'waiting' = 'unknown';
  private ready = false;
  private sdkPending = false;
  private unsub: (() => void)[] = [];
  private probeTimer: ReturnType<typeof setInterval> | null = null;
  private snapQueue: Promise<void> = Promise.resolve();
  private state!: StoreState;

  constructor(private d: EngineDeps) {
    this.hlc = new Hlc(d.kv, d.now);
    this.schema = d.schemaVersion ?? SCHEMA_VERSION;
    this.recompute();
  }

  private get retiredKey() { return 'retired:' + this.d.ctx.vaultId; }
  private isRetired() { return this.d.kv.get(this.retiredKey) === '1'; }

  async start(): Promise<void> {
    for (const i of await this.d.outbox.all()) this.items.set(i.id, i);
    this.unsub.push(this.d.remote.listen((s) => this.onSnap(s), (e) => this.onListenError(e)));
    this.unsub.push(this.d.remote.onOnline(() => void this.sync('reconnect')));
    this.ready = true;
    this.emit();
    await this.sync('launch');
  }

  close(): void {
    this.unsub.forEach((u) => u());
    this.unsub = [];
    if (this.probeTimer) clearInterval(this.probeTimer);
    this.d.remote.close();
  }

  getState(): StoreState { return this.state; }
  subscribe(fn: (s: StoreState) => void): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  /** Resolves once every queued snapshot has been decrypted and applied. */
  settled(): Promise<void> { return this.snapQueue; }

  // ---------- reading ----------
  private onSnap(s: RemoteSnapshot) {
    this.snapQueue = this.snapQueue.then(() => this.applySnap(s)).catch(() => undefined);
  }

  private async applySnap(s: RemoteSnapshot) {
    this.sdkPending = s.hasPendingWrites;
    // Merge, never replace: documents are never deleted through the app (tombstones only), and a
    // snapshot can be older than a write the server already confirmed to us. Decrypt first, then
    // merge into the live map (it may have changed while we awaited).
    const decoded: PlainRecord[] = [];
    for (const { id, data, pending } of s.docs) {
      // Our own unacknowledged write is not the server's copy (the outbox already shows it); treating it
      // as confirmed would drop the item if the server later refuses it.
      if (pending) continue;
      const rec = await this.decode(id, data);
      if (rec) decoded.push(rec);
    }
    mergeRecords(this.server, decoded);
    if (!s.fromCache && this.vault === 'unknown') this.vault = 'ok';
    if (!s.fromCache && !s.hasPendingWrites) await this.confirmFromSnapshot();
    this.emit();
  }

  private async decode(id: string, data: unknown): Promise<PlainRecord | null> {
    const w = data as { version?: unknown; ct?: unknown };
    const cached = this.decrypted.get(id);
    if (cached && cached.version === w?.version && cached.ct === w?.ct) return cached.rec;
    const r = await decryptDoc(this.d.ctx, id, data);
    const rec = r.ok ? r.record : null;
    if (!r.ok) this.warnings.add('A record failed its integrity check and was ignored. The last good copy is kept.');
    if (rec) {
      this.hlc.observe(versionTime(rec.version));
      if (rec.kind === 'retired' && !rec.deleted) this.d.kv.set(this.retiredKey, '1'); // sticky on this phone (m9)
      if (rec.schemaVersion > this.schema) this.warnings.add('Some records were saved by a newer version of the app. ' + MESSAGES.update);
    }
    if (typeof w?.version === 'string' && typeof w?.ct === 'string') this.decrypted.set(id, { version: w.version, ct: w.ct, rec });
    return rec;
  }

  /** A server snapshot (not from cache, no pending writes) that shows an item's exact version confirms
   *  it, even when another tab did the flushing. Items another tab already removed from the shared
   *  outbox leave this tab's memory too. */
  private async confirmFromSnapshot() {
    const before = [...this.items.values()];
    const stored = new Map((await this.d.outbox.all()).map((i) => [i.id, i]));
    for (const i of before) {
      if (this.items.get(i.id) !== i) continue; // changed meanwhile: the next pass decides
      const srv = this.server.get(i.id);
      if (srv && srv.version === i.version && i.state !== 'replaced') await this.done(i);
      else if (!stored.has(i.id)) this.items.delete(i.id);
    }
  }

  private onListenError(e: RemoteError) {
    if (e.code === 'denied') this.setWaiting();
  }

  async refresh(): Promise<void> {
    let docs: { id: string; data: unknown }[];
    try {
      docs = await this.d.remote.listServer();
    } catch {
      return; // offline: the cached records were already observed by the clock
    }
    await this.applySnap({ docs, fromCache: false, hasPendingWrites: this.sdkPending });
  }

  // ---------- writing ----------
  private count(): number {
    const ids = new Set([...this.server.keys(), ...this.items.keys()]);
    return ids.size;
  }

  private current(id: string): PlainRecord | undefined {
    return this.state.records.get(id) ?? this.server.get(id);
  }

  private async queue(kind: Kind, id: string, body: Body | null, deleted: boolean): Promise<void> {
    const version = makeVersion(this.hlc.next(), this.d.deviceId);
    // Store exactly what any reader will decode, so the local copy and the synced copy are identical.
    const clean = deleted ? null : sanitizeBody(kind, JSON.parse(JSON.stringify(body)));
    if (!deleted && !clean) throw new StoreError('invalid', 'That record isn’t valid and wasn’t saved.');
    const plain: PlainRecord = { id, kind, schemaVersion: this.schema, version, deleted, body: clean };
    const wire = await encryptRecord(this.d.ctx, plain);
    if (wire.ct.length > LIMITS.ctMaxChars) throw new StoreError('too-big', 'This record is too large to save. Shorten the notes.');
    const stored = this.server.get(id);
    const state: ItemState = stored && stored.schemaVersion > this.schema ? 'update' : this.vault === 'waiting' ? 'waiting' : 'pending';
    const item: OutboxItem = { id, version, wire, plain, state };
    await this.d.outbox.put(item);
    this.items.set(id, item);
    // Hand it to the SDK's offline queue right away, but only when nothing blocks it: an 'update' item
    // must never reach the server, and the queue would send it on the next launch.
    if (state === 'pending' && this.d.remote.writeLocal) void this.d.remote.writeLocal(id, wire).catch(() => undefined);
    this.emit();
    void this.sync('write');
  }

  async put(kind: Kind, id: string | null, body: Body): Promise<string> {
    if (this.isRetired()) throw new StoreError('retired', MESSAGES.retired);
    const rid = id ?? newRecordId();
    const cap = this.d.recordCap ?? LIMITS.recordCap;
    if (!this.server.has(rid) && !this.items.has(rid) && this.count() >= cap) {
      throw new StoreError('cap', `This vault is full (${cap} records). Delete old records or start a new vault.`);
    }
    await this.queue(kind, rid, body, false);
    return rid;
  }

  async remove(id: string): Promise<void> {
    if (this.isRetired()) throw new StoreError('retired', MESSAGES.retired);
    const cur = this.current(id);
    await this.queue(cur?.kind ?? 'deal', id, null, true);
  }

  async reapply(id: string): Promise<void> {
    const it = this.items.get(id);
    if (!it) return;
    if (it.plain.deleted) await this.remove(id);
    else await this.put(it.plain.kind, id, it.plain.body as Body);
  }

  async dismiss(id: string): Promise<void> {
    await this.d.outbox.delete(id);
    this.items.delete(id);
    this.emit();
  }

  async retire(): Promise<void> {
    if (this.isRetired()) return;
    await this.queue('retired', newRecordId(), { retiredAt: (this.d.now ?? Date.now)() }, false);
    this.d.kv.set(this.retiredKey, '1');
    this.emit();
  }

  async restore(records: { id: string; kind: Kind; body: Body }[], tombstoneOthers: boolean): Promise<number> {
    if (this.isRetired()) throw new StoreError('retired', MESSAGES.retired);
    await this.refresh(); // so the clock passes any newer (possibly vandalized) versions (m6)
    let n = 0;
    // A backup taken during rotation holds the old vault's "retired" marker; it must never retire the new vault.
    records = records.filter((r) => r.kind !== 'retired');
    const keep = new Set(records.map((r) => r.id));
    for (const r of records) {
      await this.queue(r.kind, r.id, r.body, false);
      n++;
    }
    if (tombstoneOthers) {
      for (const [id, r] of this.server) {
        if (!keep.has(id) && !r.deleted && r.kind !== 'retired') {
          await this.queue(r.kind, id, null, true);
          n++;
        }
      }
    }
    return n;
  }

  /** Import "merge": a file record wins only where its version is newer (C-5). Returns the count applied. */
  async merge(records: PlainRecord[]): Promise<number> {
    if (this.isRetired()) throw new StoreError('retired', MESSAGES.retired);
    let n = 0;
    for (const r of records) {
      if (r.kind === 'retired') continue; // see restore()
      const cur = this.current(r.id);
      if (cur && compareVersions(r.version, cur.version) <= 0) continue;
      this.hlc.observe(versionTime(r.version));
      const wire = await encryptRecord(this.d.ctx, r);
      const item: OutboxItem = { id: r.id, version: r.version, wire, plain: r, state: this.vault === 'waiting' ? 'waiting' : 'pending' };
      await this.d.outbox.put(item);
      this.items.set(r.id, item);
      n++;
    }
    this.emit();
    void this.sync('write');
    return n;
  }

  // ---------- reconcile ----------
  async sync(reason: Reason): Promise<void> {
    if (this.flushing) {
      this.again = this.again && this.again !== 'write' ? this.again : reason;
      return;
    }
    this.flushing = true;
    try {
      let r: Reason | null = reason;
      while (r) {
        this.again = null;
        const rr: Reason = r;
        await this.d.locker.tryRun('outbox-' + this.d.ctx.vaultId, () => this.flushOnce(rr));
        r = this.again;
      }
    } finally {
      this.flushing = false;
      this.emit();
    }
  }

  private shouldAttempt(i: OutboxItem, reason: Reason): boolean {
    switch (i.state) {
      case 'pending': return true;
      case 'waiting': return true;
      case 'clock': return reason !== 'write'; // never a retry loop: only launch, reconnect or a tap
      case 'update': return reason === 'launch';
      case 'replaced': return false;
    }
  }

  private async setItem(i: OutboxItem, state: ItemState, serverVersion?: string) {
    const n = { ...i, state, ...(serverVersion ? { serverVersion } : {}) };
    await this.d.outbox.put(n);
    this.items.set(i.id, n);
  }

  private async done(i: OutboxItem) {
    // The server confirmed this exact version, so it is the server's copy until a snapshot says otherwise.
    const cur = this.server.get(i.id);
    if (!cur || compareVersions(i.version, cur.version) > 0) this.server.set(i.id, i.plain);
    await this.d.outbox.delete(i.id);
    this.items.delete(i.id);
  }

  private async serverView(id: string): Promise<ServerView> {
    const g = await this.d.remote.getServer(id);
    if (!g.exists) return { exists: false };
    const data = g.data as { version?: unknown; schemaVersion?: unknown };
    if (!isVersion(data.version)) return { exists: false };
    this.hlc.observe(versionTime(data.version));
    return { exists: true, version: data.version, schemaVersion: typeof data.schemaVersion === 'number' ? data.schemaVersion : 0 };
  }

  private setWaiting() {
    this.vault = 'waiting';
    if (!this.probeTimer) {
      this.probeTimer = setInterval(async () => {
        if ((await this.d.remote.probe()) === 'ok') {
          clearInterval(this.probeTimer!);
          this.probeTimer = null;
          this.vault = 'ok';
          void this.sync('reconnect');
        }
      }, this.d.probeEveryMs ?? 30_000);
    }
    this.emit();
  }

  private async flushOnce(reason: Reason): Promise<void> {
    if (!this.d.remote.isOnline()) return; // the reconnect event brings us back; never hang on a dead network
    // Other tabs share the outbox; always start from storage.
    for (const i of await this.d.outbox.all()) {
      const mine = this.items.get(i.id);
      if (!mine || compareVersions(i.version, mine.version) >= 0) this.items.set(i.id, i);
    }
    if (this.vault !== 'ok' && this.d.remote.isOnline()) {
      const p = await this.d.remote.probe();
      if (p === 'denied') {
        for (const i of this.items.values()) if (i.state === 'pending') await this.setItem(i, 'waiting');
        this.setWaiting();
        return;
      }
      if (p === 'ok') this.vault = 'ok';
    }
    for (const item of [...this.items.values()]) {
      if (!this.shouldAttempt(item, reason)) continue;
      const r = await this.attempt(item).catch((e: unknown) => (e instanceof RemoteError ? e.code : 'other'));
      if (r === 'offline') return;
      if (r === 'denied-vault') {
        this.setWaiting();
        return;
      }
    }
  }

  private async attempt(item: OutboxItem): Promise<'ok' | 'offline' | 'denied-vault'> {
    const first = decide(item, await this.serverView(item.id), this.schema);
    if (first.kind === 'done') return void (await this.done(item)), 'ok';
    if (first.kind === 'replaced') return void (await this.setItem(item, 'replaced', first.serverVersion)), 'ok';
    if (first.kind === 'update') return void (await this.setItem(item, 'update')), 'ok';
    let denied = false;
    try {
      await this.withTimeout(this.d.remote.write(item.id, item.wire));
    } catch (e) {
      if (!(e instanceof RemoteError)) throw e;
      if (e.code === 'offline') return 'offline';
      if (e.code === 'denied') denied = true;
      else throw e;
    }
    const after = decide(item, await this.serverView(item.id), this.schema);
    if (after.kind === 'done') return void (await this.done(item)), 'ok';
    if (after.kind === 'replaced') return void (await this.setItem(item, 'replaced', after.serverVersion)), 'ok';
    if (denied) {
      const p = await this.d.remote.probe();
      if (p === 'denied') {
        await this.setItem(item, 'waiting');
        return 'denied-vault';
      }
      if (p === 'offline') return 'offline';
      // Vault is readable, version is not older: the rules refused our time (more than 5 minutes ahead).
      await this.setItem(item, 'clock');
      return 'ok';
    }
    return 'ok';
  }

  private withTimeout<T>(p: Promise<T>): Promise<T> {
    const ms = this.d.writeTimeoutMs ?? 20_000;
    return new Promise<T>((res, rej) => {
      const t = setTimeout(() => rej(new RemoteError('offline', 'write timed out')), ms);
      p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); });
    });
  }

  // ---------- view ----------
  private recompute() {
    const records = new Map(this.server);
    const unsynced: OutboxItem[] = [];
    const replaced: OutboxItem[] = [];
    for (const i of this.items.values()) {
      if (i.state === 'replaced') { replaced.push(i); continue; }
      unsynced.push(i);
      const s = records.get(i.id);
      if (!s || compareVersions(i.version, s.version) > 0) records.set(i.id, i.plain);
    }
    const states = unsynced.map((i) => i.state);
    let status: VaultStatus = 'ok';
    if (this.isRetired()) status = 'retired';
    else if (states.includes('update')) status = 'update';
    else if (states.includes('clock')) status = 'clock';
    else if (this.vault === 'waiting') status = 'waiting';
    this.state = {
      ready: this.ready, online: this.d.remote.isOnline(), records, pending: unsynced.filter((i) => ACTIVE.includes(i.state)).length,
      sdkPending: this.sdkPending, replaced, unsynced, status, warnings: [...this.warnings],
    };
  }

  private emit() {
    this.recompute();
    for (const l of this.listeners) l(this.state);
  }
}
