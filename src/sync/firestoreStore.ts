// The real Remote: Cloud Firestore with a persistent multi-tab cache (spec AC-15). Loaded only after
// boot/first.ts has captured and stripped the key (spec C-6), and only when a vault key exists (AC-11).
import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import {
  collection, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer, initializeFirestore, onSnapshot,
  persistentLocalCache, persistentMultipleTabManager, setDoc, waitForPendingWrites, type Firestore, type FirestoreError,
} from 'firebase/firestore';
import type { FirebaseTarget } from '../config/firebase';
import type { WireDoc } from '../crypto/record';
import { RemoteError, type Remote, type RemoteSnapshot } from './store';

function toRemoteError(e: unknown): RemoteError {
  const code = (e as FirestoreError)?.code;
  if (code === 'permission-denied') return new RemoteError('denied');
  if (code === 'unavailable' || code === 'deadline-exceeded' || code === 'cancelled' || code === 'failed-precondition') return new RemoteError('offline');
  return new RemoteError('other', String((e as Error)?.message ?? e));
}

export class FirestoreRemote implements Remote {
  private app: FirebaseApp;
  private db: Firestore;
  private inflight = new Map<string, Promise<void>>();
  private onlineFns = new Set<() => void>();
  private wasCache = true;
  private onWinOnline = () => this.onlineFns.forEach((f) => f());

  constructor(target: FirebaseTarget, private vaultId: string) {
    this.app = initializeApp(target.options, 'vault-' + vaultId.slice(0, 8));
    this.db = initializeFirestore(this.app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
    if (target.emulatorHost) {
      const [host, port] = target.emulatorHost.split(':');
      connectFirestoreEmulator(this.db, host, Number(port));
    }
    window.addEventListener('online', this.onWinOnline);
  }

  private col() { return collection(this.db, 'v', this.vaultId, 'r'); }
  private ref(id: string) { return doc(this.db, 'v', this.vaultId, 'r', id); }

  isOnline() { return navigator.onLine; }

  async getServer(id: string) {
    try {
      let s = await getDocFromServer(this.ref(id));
      if (s.metadata.hasPendingWrites) {
        // The SDK overlays its own queued write on server reads. Only the server's answer counts as a
        // confirmation, so let the queue settle (acked or refused), then read again.
        await Promise.race([
          waitForPendingWrites(this.db),
          new Promise((_, rej) => setTimeout(() => rej({ code: 'deadline-exceeded' }), 20_000)),
        ]);
        s = await getDocFromServer(this.ref(id));
        if (s.metadata.hasPendingWrites) throw { code: 'unavailable' };
      }
      return s.exists() ? { exists: true as const, data: s.data() } : { exists: false as const };
    } catch (e) {
      throw toRemoteError(e);
    }
  }

  async listServer() {
    try {
      const s = await getDocsFromServer(this.col());
      return s.docs.map((d) => ({ id: d.id, data: d.data() }));
    } catch (e) {
      throw toRemoteError(e);
    }
  }

  writeLocal(id: string, w: WireDoc): Promise<void> {
    const key = id + '@' + w.version;
    let p = this.inflight.get(key);
    if (!p) {
      p = setDoc(this.ref(id), w).catch((e) => { throw toRemoteError(e); }).finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    return p;
  }

  write(id: string, w: WireDoc): Promise<void> {
    return this.writeLocal(id, w);
  }

  listen(onSnap: (s: RemoteSnapshot) => void, onError: (e: RemoteError) => void) {
    return onSnapshot(this.col(), { includeMetadataChanges: true }, (snap) => {
      const fromCache = snap.metadata.fromCache;
      onSnap({ docs: snap.docs.map((d) => ({ id: d.id, data: d.data(), pending: d.metadata.hasPendingWrites })), fromCache, hasPendingWrites: snap.metadata.hasPendingWrites });
      if (this.wasCache && !fromCache) this.onlineFns.forEach((f) => f()); // reconnected to the server
      this.wasCache = fromCache;
    }, (e) => onError(toRemoteError(e)));
  }

  async probe(): Promise<'ok' | 'denied' | 'offline'> {
    try {
      await getDocFromServer(this.ref('probe'));
      return 'ok';
    } catch (e) {
      const r = toRemoteError(e);
      return r.code === 'denied' ? 'denied' : 'offline';
    }
  }

  onOnline(fn: () => void) {
    this.onlineFns.add(fn);
    return () => this.onlineFns.delete(fn);
  }

  close() {
    window.removeEventListener('online', this.onWinOnline);
    void deleteApp(this.app);
  }
}
