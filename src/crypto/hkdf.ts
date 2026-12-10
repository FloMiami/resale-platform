// Key derivation (spec C-4): HKDF-SHA256 from the link secret, empty salt, separate info labels.
import { hexUpper, toB64url, utf8 } from './b64';

export const ENC_LABEL = 'enc-v1';
export const VAULT_ID_LABEL = 'vault-id-v1';

const buf = (b: Uint8Array) => b as Uint8Array<ArrayBuffer>;

async function ikm(secret: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', buf(secret), 'HKDF', false, ['deriveKey', 'deriveBits']);
}
const params = (info: string): HkdfParams => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8(info) });

/** The AES-256-GCM key. Non-extractable in the app; `extractable` exists only for the test vector. */
export async function deriveEncKey(secret: Uint8Array, extractable = false): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(params(ENC_LABEL), await ikm(secret), { name: 'AES-GCM', length: 256 }, extractable, ['encrypt', 'decrypt']);
}

/** Raw HKDF output for a label (32 bytes). Used for the vault ID and by the test vectors. */
export async function hkdfBytes(secret: Uint8Array, label: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.deriveBits(params(label), await ikm(secret), 256));
}

/** The vault ID: 32 HKDF bytes under "vault-id-v1", base64url. Can't be turned back into the secret or key. */
export async function deriveVaultId(secret: Uint8Array): Promise<string> {
  return toB64url(await hkdfBytes(secret, VAULT_ID_LABEL));
}

/** SHA-256 of the UTF-8 vault-ID string as uppercase hex: what firestore.rules compares (plan m3). */
export async function vaultHash(vaultId: string): Promise<string> {
  return hexUpper(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(vaultId))));
}
