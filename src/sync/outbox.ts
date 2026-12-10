// The app's own outbox of pending writes (spec AC-14). Items leave only on a server-confirmed equal version.
import type { PlainRecord } from '../domain/schema';
import type { WireDoc } from '../crypto/record';
import { compareVersions } from './version';

export type ItemState = 'pending' | 'replaced' | 'clock' | 'update' | 'waiting';
export interface OutboxItem { id: string; version: string; wire: WireDoc; plain: PlainRecord; state: ItemState; serverVersion?: string }

export interface OutboxStorage {
  all(): Promise<OutboxItem[]>;
  put(item: OutboxItem): Promise<void>;
  delete(id: string): Promise<void>;
}

export function memoryOutbox(): OutboxStorage {
  const m = new Map<string, OutboxItem>();
  return {
    all: async () => [...m.values()].map((i) => structuredClone(i)),
    put: async (i) => void m.set(i.id, structuredClone(i)),
    delete: async (id) => void m.delete(id),
  };
}

/** IndexedDB outbox, shared by every tab of this origin; one object store per vault. */
export function idbOutbox(vaultId: string, idb: IDBFactory = indexedDB): OutboxStorage {
  const name = 'outbox-' + vaultId;
  let dbp: Promise<IDBDatabase> | null = null;
  const db = () => (dbp ??= new Promise((res, rej) => {
    const r = idb.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const d = await db();
    return new Promise<T>((res, rej) => {
      const t = d.transaction('items', mode);
      const req = f(t.objectStore('items'));
      t.oncomplete = () => res(req.result);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  };
  return {
    all: () => tx('readonly', (s) => s.getAll() as IDBRequest<OutboxItem[]>),
    put: async (i) => void (await tx('readwrite', (s) => s.put(i))),
    delete: async (id) => void (await tx('readwrite', (s) => s.delete(id))),
  };
}

export type ServerView = { exists: false } | { exists: true; version: string; schemaVersion: number };

export type Decision =
  | { kind: 'done' }
  | { kind: 'replaced'; serverVersion: string }
  | { kind: 'update' }
  | { kind: 'write' };

/** What to do with an item given a server-confirmed (not cached) view of its record. */
export function decide(item: OutboxItem, server: ServerView, mySchema: number): Decision {
  if (server.exists) {
    const c = compareVersions(server.version, item.version);
    if (c === 0) return { kind: 'done' }; // equal version means success
    if (c > 0) return { kind: 'replaced', serverVersion: server.version }; // the other phone's newer edit won
    if (server.schemaVersion > mySchema) return { kind: 'update' }; // never write over a newer schema
  }
  return { kind: 'write' };
}

export const MESSAGES = {
  replaced: 'The other phone’s newer edit won. You can view your edit and re-apply it.',
  clock: 'Check this phone’s date and time.',
  update: 'Update the app to save this change.',
  waiting: 'Waiting for the vault to be enabled.',
  retired: 'This link was retired. Ask for the new link.',
} as const;
