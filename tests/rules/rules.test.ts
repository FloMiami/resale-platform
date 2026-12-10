import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, setDoc, type Firestore } from 'firebase/firestore';
import { createHash } from 'node:crypto';
import V from '../../src/crypto/vectors.json' with { type: 'json' };
import { PROJECT, rulesWith } from './helpers';

const OTHER_VAULT = 'otherVaultIdNotAllowed00000000000000000000';
const sha = (s: string) => createHash('sha256').update(s).digest('hex').toUpperCase();
const DEV = 'ZGV2aWNlLWlkLWZvci10ZQ';
const DEV2 = 'zzzzzzzzzzzzzzzzzzzzzz';
const ver = (ms: number, dev = DEV) => String(ms).padStart(15, '0') + '-' + dev;
const rec = (ms: number, over: Record<string, unknown> = {}, dev = DEV) => ({ kind: 'deal', schemaVersion: 1, version: ver(ms, dev), updatedAt: ms, deleted: false, ct: 'AAAA', ...over });

let env: RulesTestEnvironment;
let db: Firestore;
const r = (vault: string, id: string) => doc(db, 'v', vault, 'r', id);

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { rules: rulesWith([V.vault_hash_upper]), host: '127.0.0.1', port: 8080 } });
  db = env.unauthenticatedContext().firestore() as unknown as Firestore;
});
afterAll(async () => env?.cleanup());
beforeEach(async () => env.clearFirestore());

describe('firestore.rules (emulator, project demo-resale)', () => {
  it('rules_accept_app_vault_hash: the app’s own hash output from vectors.json is accepted', async () => {
    expect(sha(V.vault_id)).toBe(V.vault_hash_upper);
    await assertSucceeds(setDoc(r(V.vault_id, 'a'), rec(Date.now())));
  });
  it('rules_list_own_vault_ok', async () => {
    await assertSucceeds(setDoc(r(V.vault_id, 'a'), rec(Date.now())));
    const s = await assertSucceeds(getDocs(collection(db, 'v', V.vault_id, 'r')));
    expect(s.size).toBe(1);
    await assertSucceeds(getDoc(r(V.vault_id, 'a')));
  });
  it('rules_unlisted_vault_denied', async () => {
    await assertFails(setDoc(r(OTHER_VAULT, 'a'), rec(Date.now())));
    await assertFails(getDocs(collection(db, 'v', OTHER_VAULT, 'r')));
    await assertFails(getDoc(r(OTHER_VAULT, 'a')));
  });
  it('rules_no_root_list', async () => {
    await assertFails(getDocs(collection(db, 'v')));
    await assertFails(getDoc(doc(db, 'v', V.vault_id)));
    await assertFails(setDoc(doc(db, 'v', V.vault_id), { x: 1 }));
    await assertFails(setDoc(doc(db, 'other', 'x'), { x: 1 }));
  });
  it('rules_no_collection_group', async () => {
    await assertFails(getDocs(collectionGroup(db, 'r')));
  });
  it('rules_field_allowlist', async () => {
    const t = Date.now();
    await assertFails(setDoc(r(V.vault_id, 'a'), { ...rec(t), extra: 'x' }));
    const { ct: _ct, ...missing } = rec(t);
    await assertFails(setDoc(r(V.vault_id, 'a'), missing));
    for (const bad of [{ kind: 1 }, { schemaVersion: '1' }, { schemaVersion: 1.5 }, { deleted: 'no' }, { ct: 5 }, { updatedAt: String(t) }, { version: 'v1' }, { version: ver(t).slice(1) }, { updatedAt: t + 1 }, { kind: 'x'.repeat(17) }]) {
      await assertFails(setDoc(r(V.vault_id, 'a'), { ...rec(t), ...bad }));
    }
    await assertSucceeds(setDoc(r(V.vault_id, 'a'), rec(t)));
  });
  it('rules_ct_size_cap', async () => {
    const t = Date.now();
    await assertSucceeds(setDoc(r(V.vault_id, 'a'), rec(t, { ct: 'A'.repeat(65536) })));
    await assertFails(setDoc(r(V.vault_id, 'b'), rec(t, { ct: 'A'.repeat(65537) })));
  });
  it('rules_future_skew_rejected', async () => {
    const t = Date.now();
    await assertSucceeds(setDoc(r(V.vault_id, 'a'), rec(t + 4 * 60_000)));
    await assertFails(setDoc(r(V.vault_id, 'b'), rec(t + 6 * 60_000)));
  });
  it('rules_older_or_equal_version_rejected', async () => {
    const t = Date.now();
    await assertSucceeds(setDoc(r(V.vault_id, 'a'), rec(t)));
    await assertFails(setDoc(r(V.vault_id, 'a'), rec(t)));
    await assertFails(setDoc(r(V.vault_id, 'a'), rec(t - 1)));
    await assertSucceeds(setDoc(r(V.vault_id, 'a'), rec(t + 1)));
  });
  it('rules_tie_by_device', async () => {
    const t = Date.now();
    await assertSucceeds(setDoc(r(V.vault_id, 'a'), rec(t, {}, DEV)));
    await assertSucceeds(setDoc(r(V.vault_id, 'a'), rec(t, {}, DEV2))); // same ms, larger device ID wins
    await assertFails(setDoc(r(V.vault_id, 'a'), rec(t, {}, DEV)));
  });
  it('rules_no_schema_downgrade: an older app cannot overwrite a newer schemaVersion (AC-15 guard, server side)', async () => {
    const t = Date.now();
    await assertSucceeds(setDoc(r(V.vault_id, 'a'), rec(t, { schemaVersion: 2 })));
    await assertFails(setDoc(r(V.vault_id, 'a'), rec(t + 1, { schemaVersion: 1 })));
    await assertSucceeds(setDoc(r(V.vault_id, 'a'), rec(t + 2, { schemaVersion: 2 })));
  });
  it('rules_delete_denied', async () => {
    await assertSucceeds(setDoc(r(V.vault_id, 'a'), rec(Date.now())));
    await assertFails(deleteDoc(r(V.vault_id, 'a')));
    await assertSucceeds(setDoc(r(V.vault_id, 'a'), rec(Date.now() + 1, { deleted: true }))); // tombstone instead
  });
  it('deployed rules file allows no vault until the founder adds a hash', async () => {
    const env2 = await initializeTestEnvironment({ projectId: PROJECT + '-x', firestore: { rules: rulesWith([]), host: '127.0.0.1', port: 8080 } });
    const db2 = env2.unauthenticatedContext().firestore() as unknown as Firestore;
    await assertFails(setDoc(doc(db2, 'v', V.vault_id, 'r', 'a'), rec(Date.now())));
    await env2.cleanup();
  });
});
