import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import V from '../../../src/crypto/vectors.json';
import { fromB64url, toB64url } from '../../../src/crypto/b64';
import { deriveEncKey, deriveVaultId, hkdfBytes, vaultHash } from '../../../src/crypto/hkdf';
import { encodeAad } from '../../../src/crypto/aad';
import { decryptDoc, encryptRecord, type WireDoc } from '../../../src/crypto/record';
import { buildLink, newSecret, parseFragment, parsePasted, secretBytes } from '../../../src/crypto/link';
import type { PlainRecord } from '../../../src/domain/schema';

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const secret = fromB64url(V.secret)!;

async function ctx(s = secret) {
  return { key: await deriveEncKey(s), vaultId: await deriveVaultId(s) };
}
const rec = (o: Partial<PlainRecord> = {}): PlainRecord => ({
  id: V.record.recordId, kind: 'deal', schemaVersion: 1, version: V.record.version, deleted: false,
  body: { makeModel: 'Test vector only' } as never, ...o,
});

describe('hkdf_labels', () => {
  it('fixed vector for both labels (cross-checked by scripts/gen_vectors.py, Python stdlib)', async () => {
    expect(hex(await hkdfBytes(secret, 'enc-v1'))).toBe(V.hkdf_enc_v1_hex);
    expect(await deriveVaultId(secret)).toBe(V.vault_id);
    expect(hex(await hkdfBytes(secret, 'enc-v1'))).not.toBe(hex(fromB64url(V.vault_id)!));
  });
});

describe('aad_vector', () => {
  it('length-prefixed encoding matches the vector', () => {
    const r = V.record;
    expect(hex(encodeAad({ vaultId: V.vault_id, recordId: r.recordId, kind: r.kind, schemaVersion: r.schemaVersion, version: r.version, deleted: r.deleted }))).toBe(V.aad_hex);
  });
  it('fields cannot bleed into each other', () => {
    const a = encodeAad({ vaultId: 'ab', recordId: 'c', kind: 'deal', schemaVersion: 1, version: 'v', deleted: false });
    const b = encodeAad({ vaultId: 'a', recordId: 'bc', kind: 'deal', schemaVersion: 1, version: 'v', deleted: false });
    expect(hex(a)).not.toBe(hex(b));
  });
});

describe('vault_hash_vector_uppercase', () => {
  it('sha256 of the UTF-8 vault ID, uppercase hex', async () => {
    const h = await vaultHash(V.vault_id);
    expect(h).toBe(V.vault_hash_upper);
    expect(h).toMatch(/^[0-9A-F]{64}$/);
  });
});

describe('encrypted record vector', () => {
  it('fixed IV reproduces the stored ct and decrypts', async () => {
    const c = await ctx();
    const iv = Uint8Array.from(V.iv_hex.match(/../g)!.map((h) => parseInt(h, 16)));
    const w = await encryptRecord(c, rec(), iv);
    expect(w.ct).toBe(V.ct);
    const d = await decryptDoc(c, V.record.recordId, { ...w });
    expect(d.ok && (d.record.body as { makeModel: string }).makeModel).toBe('Test vector only');
  });
});

describe('decrypt_wrong_key_fails', () => {
  it('another secret cannot read the record', async () => {
    const w = await encryptRecord(await ctx(), rec());
    const other = secretBytes(newSecret())!;
    const c2 = { key: await deriveEncKey(other), vaultId: (await ctx()).vaultId };
    expect((await decryptDoc(c2, V.record.recordId, w)).ok).toBe(false);
  });
});

describe('metadata_tamper_detected', () => {
  it('flipping any AAD field makes the record rejected', async () => {
    const c = await ctx();
    const w = await encryptRecord(c, rec());
    expect((await decryptDoc(c, V.record.recordId, w)).ok).toBe(true);
    const later = '001765300000001-ZGV2aWNlLWlkLWZvci10ZQ';
    const tampered: [string, string, Partial<WireDoc>][] = [
      ['kind', V.record.recordId, { kind: 'comp' }],
      ['schemaVersion', V.record.recordId, { schemaVersion: 2 }],
      ['version', V.record.recordId, { version: later, updatedAt: 1765300000001 }],
      ['deleted (forged tombstone)', V.record.recordId, { deleted: true }],
      ['recordId', 'BBECAwQFBgcICQoLDA0ODw', {}],
    ];
    for (const [name, id, patch] of tampered) {
      const r = await decryptDoc(c, id, { ...w, ...patch });
      expect(r.ok, name).toBe(false);
    }
    const otherVault = { key: c.key, vaultId: 'X' + c.vaultId.slice(1) };
    expect((await decryptDoc(otherVault, V.record.recordId, w)).ok, 'vaultId').toBe(false);
    // shape checks: extra field, updatedAt not matching version
    expect((await decryptDoc(c, V.record.recordId, { ...w, extra: 1 })).ok).toBe(false);
    expect((await decryptDoc(c, V.record.recordId, { ...w, updatedAt: 5 })).ok).toBe(false);
  });
  it('a real tombstone authenticates', async () => {
    const c = await ctx();
    const w = await encryptRecord(c, rec({ deleted: true, body: null }));
    const r = await decryptDoc(c, V.record.recordId, w);
    expect(r.ok && r.record.deleted).toBe(true);
  });
});

describe('iv_from_csprng', () => {
  it('uses crypto.getRandomValues for the IV (code check)', () => {
    const src = readFileSync('src/crypto/aead.ts', 'utf8');
    expect(src).toMatch(/crypto\.getRandomValues\(new Uint8Array\(12\)\)/);
    expect(src).not.toMatch(/Math\.random/);
  });
  it('no IV repeats in 1,000 writes', async () => {
    const c = await ctx();
    const ivs = new Set<string>();
    for (let i = 0; i < 1000; i++) ivs.add((await encryptRecord(c, rec())).ct.slice(0, 16));
    expect(ivs.size).toBe(1000);
  });
});

describe('cryptokey_not_extractable', () => {
  it('the AES key cannot be exported', async () => {
    const k = await deriveEncKey(secret);
    expect(k.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('raw', k)).rejects.toThrow();
  });
});

describe('link', () => {
  it('parses and builds links; rejects malformed secrets', () => {
    const s = newSecret();
    expect(s).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(parseFragment('#k=' + s)).toEqual({ kind: 'ok', secret: s });
    expect(parseFragment('')).toEqual({ kind: 'none' });
    expect(parseFragment('#k=short')).toEqual({ kind: 'bad' });
    expect(parseFragment('#k=' + s + 'x')).toEqual({ kind: 'bad' });
    expect(parseFragment('#k=' + s.slice(0, 42) + '!')).toEqual({ kind: 'bad' });
    const link = buildLink('https://flomiami.github.io/resale-platform/', s);
    expect(link).toBe('https://flomiami.github.io/resale-platform/#k=' + s);
    expect(parsePasted('  ' + link + ' ')).toEqual({ kind: 'ok', secret: s });
    expect(parsePasted(s)).toEqual({ kind: 'ok', secret: s });
    expect(parsePasted('nope')).toEqual({ kind: 'bad' });
    expect(toB64url(secretBytes(s)!)).toBe(s);
  });
});
