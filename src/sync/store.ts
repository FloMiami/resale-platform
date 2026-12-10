// The Store the screens use (plan T6), and the Remote seam the sync engine talks to.
import type { Body, Kind, PlainRecord } from '../domain/schema';
import type { WireDoc } from '../crypto/record';
import type { OutboxItem } from './outbox';

export type VaultStatus = 'ok' | 'waiting' | 'clock' | 'update' | 'retired';

export interface StoreState {
  ready: boolean;
  online: boolean;
  records: Map<string, PlainRecord>;
  /** Outbox items not yet confirmed by the server ("N changes waiting to sync"). */
  pending: number;
  /** The Firestore SDK still has local writes not acknowledged (hasPendingWrites). */
  sdkPending: boolean;
  replaced: OutboxItem[];
  unsynced: OutboxItem[];
  status: VaultStatus;
  warnings: string[];
}

export interface Store {
  getState(): StoreState;
  subscribe(fn: (s: StoreState) => void): () => void;
  /** Saves a record locally and queues it; returns its id. Throws StoreError when blocked. */
  put(kind: Kind, id: string | null, body: Body): Promise<string>;
  /** Writes an authenticated tombstone. */
  remove(id: string): Promise<void>;
  reapply(id: string): Promise<void>;
  dismiss(id: string): Promise<void>;
  /** Re-checks the outbox against the server now (launch, reconnect, or a user tap). */
  sync(reason: 'launch' | 'reconnect' | 'user'): Promise<void>;
  retire(): Promise<void>;
  /** Fresh versions for every given record so they win over anything newer on the server (restore). */
  restore(records: { id: string; kind: Kind; body: Body }[], tombstoneOthers: boolean): Promise<number>;
  /** Import "merge": applies file records whose version is newer; returns how many. */
  merge(records: PlainRecord[]): Promise<number>;
  /** Reads every record from the server (or cache when offline), so the clock passes them. */
  refresh(): Promise<void>;
  close(): void;
}

export class StoreError extends Error {
  constructor(public code: 'retired' | 'cap' | 'too-big' | 'update' | 'invalid', message: string) {
    super(message);
  }
}

export class RemoteError extends Error {
  constructor(public code: 'offline' | 'denied' | 'other', message: string = code) {
    super(message);
  }
}

export interface RemoteSnapshot {
  /** `pending`: this doc is the SDK's own unacknowledged local write, not the server's copy. */
  docs: { id: string; data: unknown; pending?: boolean }[]; fromCache: boolean; hasPendingWrites: boolean }

/** Everything the engine needs from the backend. Firestore implements it; tests use an in-memory server. */
export interface Remote {
  /** Server-confirmed read (never from cache). */
  getServer(id: string): Promise<{ exists: false } | { exists: true; data: unknown }>;
  /** Server-confirmed read of the whole vault. */
  listServer(): Promise<{ id: string; data: unknown }[]>;
  write(id: string, doc: WireDoc): Promise<void>;
  /** Latency-compensated local write (Firestore: setDoc without awaiting). Optional. */
  writeLocal?(id: string, doc: WireDoc): Promise<void>;
  listen(onSnap: (s: RemoteSnapshot) => void, onError: (e: RemoteError) => void): () => void;
  probe(): Promise<'ok' | 'denied' | 'offline'>;
  onOnline(fn: () => void): () => void;
  isOnline(): boolean;
  close(): void;
}

export interface Locker {
  /** Runs fn only if this tab can take the lock; returns false when another tab holds it. */
  tryRun(name: string, fn: () => Promise<void>): Promise<boolean>;
}

export function webLocker(): Locker {
  return {
    async tryRun(name, fn) {
      if (!('locks' in navigator)) {
        await fn();
        return true;
      }
      let ran = false;
      await navigator.locks.request(name, { ifAvailable: true }, async (lock) => {
        if (!lock) return;
        ran = true;
        await fn();
      });
      return ran;
    },
  };
}

export function memoryLocker(): Locker {
  const held = new Set<string>();
  return {
    async tryRun(name, fn) {
      if (held.has(name)) return false;
      held.add(name);
      try {
        await fn();
      } finally {
        held.delete(name);
      }
      return true;
    },
  };
}
