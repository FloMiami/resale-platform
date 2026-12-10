// In-memory server and Remote that follow the same rules as firestore.rules (plan T6 fakeStore).
// The screens and the pure sync tests build against this; the real app uses firestoreStore.ts.
import { LIMITS } from '../config/limits';
import type { WireDoc } from '../crypto/record';
import { RemoteError, type Remote, type RemoteSnapshot } from './store';
import { VERSION_RE } from './version';

const FIELDS = ['ct', 'deleted', 'kind', 'schemaVersion', 'updatedAt', 'version'].join(',');

export class FakeServer {
  docs = new Map<string, WireDoc>();
  enabled = true;
  now: () => number = () => Date.now();
  writes = 0;
  private remotes = new Set<FakeRemote>();

  attach(r: FakeRemote) { this.remotes.add(r); }
  detach(r: FakeRemote) { this.remotes.delete(r); }

  /** Mirrors firestore.rules create/update checks. */
  write(id: string, d: WireDoc) {
    if (!this.enabled) throw new RemoteError('denied');
    const ok = Object.keys(d).sort().join(',') === FIELDS && typeof d.kind === 'string' && Number.isInteger(d.schemaVersion)
      && VERSION_RE.test(d.version) && d.updatedAt === Number(d.version.slice(0, 15)) && d.updatedAt <= this.now() + 300_000
      && typeof d.deleted === 'boolean' && typeof d.ct === 'string' && d.ct.length <= LIMITS.ctMaxChars;
    const cur = this.docs.get(id);
    if (!ok || (cur && !(d.version > cur.version))) throw new RemoteError('denied');
    this.writes++;
    this.docs.set(id, { ...d });
    for (const r of this.remotes) r.push();
  }
}

export class FakeRemote implements Remote {
  private online = true;
  private snapFns = new Set<(s: RemoteSnapshot) => void>();
  private onlineFns = new Set<() => void>();
  constructor(private server: FakeServer) { server.attach(this); }

  setOnline(v: boolean) {
    this.online = v;
    if (v) {
      this.push();
      for (const f of this.onlineFns) f();
    }
  }
  isOnline() { return this.online; }
  private need() {
    if (!this.online) throw new RemoteError('offline');
    if (!this.server.enabled) throw new RemoteError('denied');
  }
  push() {
    if (!this.online || !this.server.enabled) return;
    const docs = [...this.server.docs].map(([id, data]) => ({ id, data: { ...data } }));
    for (const f of this.snapFns) f({ docs, fromCache: false, hasPendingWrites: false });
  }
  async getServer(id: string) {
    this.need();
    const d = this.server.docs.get(id);
    return d ? { exists: true as const, data: { ...d } } : { exists: false as const };
  }
  async listServer() {
    this.need();
    return [...this.server.docs].map(([id, data]) => ({ id, data: { ...data } }));
  }
  async write(id: string, doc: WireDoc) {
    if (!this.online) throw new RemoteError('offline');
    this.server.write(id, doc);
  }
  listen(fn: (s: RemoteSnapshot) => void) {
    this.snapFns.add(fn);
    queueMicrotask(() => this.push());
    return () => this.snapFns.delete(fn);
  }
  async probe() {
    if (!this.online) return 'offline' as const;
    return this.server.enabled ? ('ok' as const) : ('denied' as const);
  }
  onOnline(fn: () => void) {
    this.onlineFns.add(fn);
    return () => this.onlineFns.delete(fn);
  }
  close() { this.server.detach(this); this.snapFns.clear(); this.onlineFns.clear(); }
}
