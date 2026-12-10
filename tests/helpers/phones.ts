import { deriveEncKey, deriveVaultId } from '../../src/crypto/hkdf';
import { fromB64url, randomB64url } from '../../src/crypto/b64';
import V from '../../src/crypto/vectors.json' with { type: 'json' };
import { SyncEngine, type EngineDeps } from '../../src/sync/engine';
import { FakeRemote, FakeServer } from '../../src/sync/fakeStore';
import { memoryKV } from '../../src/sync/kv';
import { memoryLocker } from '../../src/sync/store';
import { memoryOutbox, type OutboxStorage } from '../../src/sync/outbox';

export async function vaultCtx() {
  const s = fromB64url(V.secret)!;
  return { key: await deriveEncKey(s), vaultId: await deriveVaultId(s) };
}

export interface Phone { engine: SyncEngine; remote: FakeRemote; outbox: OutboxStorage; kv: ReturnType<typeof memoryKV>; deviceId: string }

export async function phone(server: FakeServer, over: Partial<EngineDeps> & { outbox?: OutboxStorage; kv?: ReturnType<typeof memoryKV>; deviceId?: string } = {}): Promise<Phone> {
  const remote = new FakeRemote(server);
  const outbox = over.outbox ?? memoryOutbox();
  const kv = over.kv ?? memoryKV();
  const deviceId = over.deviceId ?? randomB64url(16);
  const engine = new SyncEngine({ remote, outbox, ctx: await vaultCtx(), kv, deviceId, locker: memoryLocker(), writeTimeoutMs: 1000, probeEveryMs: 20, ...over });
  await engine.start();
  await engine.settled();
  return { engine, remote, outbox, kv, deviceId };
}

export const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/** Waits until a condition holds (polling), failing after `ms`. */
export async function until(cond: () => boolean, ms = 2000) {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('timed out waiting');
    await tick(5);
  }
}

export { FakeServer };
