// Vault key handling (spec C-3, C-4, C-6, AC-11, AC-16, AC-20a). The raw secret lives only in this
// origin's storage and memory; the AES key is a non-extractable CryptoKey kept in IndexedDB.
import { buildLink, newSecret, parsePasted, secretBytes, type FragmentParse } from '../crypto/link';
import { deriveEncKey, deriveVaultId, vaultHash } from '../crypto/hkdf';
import { randomB64url } from '../crypto/b64';
import type { VaultCtx } from '../crypto/record';

const SECRET_KEY = 'vault.secret';
const PENDING_KEY = 'vault.pendingNew';
const DEVICE_KEY = 'deviceId';

export interface OpenVault { secret: string; ctx: VaultCtx; hash: string; link: string }
export type BootResult = { kind: 'open'; vault: OpenVault } | { kind: 'none' } | { kind: 'bad' } | { kind: 'pending-new'; secret: string };

export function appUrl(): string {
  return location.origin + location.pathname;
}

function idbKeys(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('vault-keys', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('keys');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idb<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await idbKeys();
  return new Promise((res, rej) => {
    const t = db.transaction('keys', mode);
    const q = f(t.objectStore('keys'));
    t.oncomplete = () => { db.close(); res(q.result); };
    t.onerror = () => { db.close(); rej(t.error); };
  });
}

export async function openWithSecret(secret: string): Promise<OpenVault> {
  const bytes = secretBytes(secret);
  if (!bytes) throw new Error('bad secret');
  const vaultId = await deriveVaultId(bytes);
  let key = (await idb('readonly', (s) => s.get(vaultId)).catch(() => undefined)) as CryptoKey | undefined;
  if (!key) {
    key = await deriveEncKey(bytes); // non-extractable
    await idb('readwrite', (s) => s.put(key!, vaultId)).catch(() => undefined);
  }
  return { secret, ctx: { key, vaultId }, hash: await vaultHash(vaultId), link: buildLink(appUrl(), secret) };
}

/** Decides what to open from the (already stripped) fragment and storage. A bad fragment stores nothing. */
export async function boot(frag: FragmentParse): Promise<BootResult> {
  if (frag.kind === 'bad') return { kind: 'bad' };
  if (frag.kind === 'ok') {
    localStorage.setItem(SECRET_KEY, frag.secret);
    localStorage.removeItem(PENDING_KEY);
    return { kind: 'open', vault: await openWithSecret(frag.secret) };
  }
  const pending = localStorage.getItem(PENDING_KEY);
  if (pending && secretBytes(pending)) return { kind: 'pending-new', secret: pending };
  const stored = localStorage.getItem(SECRET_KEY);
  if (stored && secretBytes(stored)) return { kind: 'open', vault: await openWithSecret(stored) };
  return { kind: 'none' };
}

/** "Paste your link": the same as opening it. */
export async function adoptPasted(text: string): Promise<BootResult> {
  const p = parsePasted(text);
  if (p.kind !== 'ok') return { kind: 'bad' };
  return boot(p);
}

/** "Start a new vault": a fresh secret on this device. Nothing is written anywhere but this phone. */
export function startNewVault(): string {
  const s = newSecret();
  localStorage.setItem(PENDING_KEY, s);
  return s;
}

export function cancelNewVault(): void {
  localStorage.removeItem(PENDING_KEY);
}

/** The new vault becomes usable only after the copied link is pasted back exactly (AC-16). */
export async function confirmNewVault(pasted: string): Promise<OpenVault | null> {
  const pending = localStorage.getItem(PENDING_KEY);
  const p = parsePasted(pasted);
  if (!pending || p.kind !== 'ok' || p.secret !== pending) return null;
  localStorage.setItem(SECRET_KEY, pending);
  localStorage.removeItem(PENDING_KEY);
  return openWithSecret(pending);
}

export function deviceId(): string {
  let d = localStorage.getItem(DEVICE_KEY);
  if (!d || !/^[A-Za-z0-9_-]{22}$/.test(d)) {
    d = randomB64url(16);
    localStorage.setItem(DEVICE_KEY, d);
  }
  return d;
}

/** "Forget this link on this phone" (used when a vault was retired and the user opens the new link). */
export function forgetVault(): void {
  localStorage.removeItem(SECRET_KEY);
}

/** Link and vault hash for a not-yet-confirmed vault, without storing anything. */
export async function previewVault(secret: string): Promise<{ link: string; hash: string }> {
  const vaultId = await deriveVaultId(secretBytes(secret)!);
  return { link: buildLink(appUrl(), secret), hash: await vaultHash(vaultId) };
}
