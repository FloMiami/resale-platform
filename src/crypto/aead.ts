// AES-256-GCM with a fresh random 96-bit IV per write, stored as ct = base64url(iv || ciphertext) (spec C-4).
import { fromB64url, toB64url } from './b64';

const buf = (b: Uint8Array) => b as Uint8Array<ArrayBuffer>;

export async function seal(key: CryptoKey, aad: Uint8Array, plaintext: Uint8Array, ivForTest?: Uint8Array): Promise<string> {
  const iv = ivForTest ?? crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buf(iv), additionalData: buf(aad), tagLength: 128 }, key, buf(plaintext)));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv, 0);
  out.set(ct, 12);
  return toB64url(out);
}

/** Returns the plaintext, or null when the ciphertext, key or AAD doesn't authenticate. */
export async function open(key: CryptoKey, aad: Uint8Array, ct: string): Promise<Uint8Array | null> {
  const raw = fromB64url(ct);
  if (!raw || raw.length < 12 + 16) return null;
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf(raw.slice(0, 12)), additionalData: buf(aad), tagLength: 128 }, key, buf(raw.slice(12))));
  } catch {
    return null;
  }
}
