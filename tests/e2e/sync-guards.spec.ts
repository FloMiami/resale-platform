// T8b: schema guard, record cap, pending count, vault probe (real Firestore emulator).
import { newDeal } from '../../src/domain/deal';
import { deriveVaultId, vaultHash } from '../../src/crypto/hkdf';
import { newSecret, secretBytes } from '../../src/crypto/link';
import { makeVersion } from '../../src/sync/version';
import { randomB64url } from '../../src/crypto/b64';
import type { PlainRecord } from '../../src/domain/schema';
import { addDeal, allowHashes, BASE, engine, expect, openApp, rawDocs, seed, test, waitSynced } from './helpers';

const rec = (id: string, name: string, schemaVersion = 1, t = Date.now()): PlainRecord => ({
  id, kind: 'deal', schemaVersion, version: makeVersion(t, randomB64url(16)), deleted: false, body: newDeal('chipper', name, '1000'),
});

test('old_client_wont_downgrade + outbox_kept_until_update', async ({ page }) => {
  const id = randomB64url(16);
  await seed([rec(id, 'saved by app v2', 2)]);
  await openApp(page);
  await expect(page.getByTestId('deal-card')).toHaveCount(1);
  await engine(page).put('deal', id, newDeal('chipper', 'old app edit', '1000'));
  await expect(page.getByTestId('update-app')).toBeVisible({ timeout: 20_000 });
  const docs = await rawDocs();
  expect(docs[0].data.schemaVersion).toBe(2); // never overwritten by the older app
  await page.reload();
  await expect(page.getByTestId('update-app')).toBeVisible({ timeout: 20_000 });
  expect((await engine(page).state()).pending).toBe(1); // kept until the app is updated
  expect((await rawDocs())[0].data.schemaVersion).toBe(2);
});

test('record_cap', async ({ page }) => {
  test.setTimeout(120_000);
  const t = Date.now() - 60_000;
  await seed(Array.from({ length: 2000 }, (_, i) => rec(randomB64url(16), 'seed ' + i, 1, t + i)));
  await openApp(page);
  await expect(page.getByTestId('nav-home')).toHaveText('Deals (2000)', { timeout: 60_000 });
  await page.getByTestId('add-deal').click();
  await page.getByTestId('type-chipper').click();
  await page.locator('input[name=makeModel]').fill('one too many');
  await page.locator('input[name=bid]').fill('100');
  await page.getByTestId('save-deal').click();
  await expect(page.getByTestId('error')).toContainText('This vault is full (2000 records)');
  expect(await rawDocs()).toHaveLength(2000);
});

test('pending_indicator', async ({ page, context }) => {
  await openApp(page);
  await waitSynced(page);
  await context.setOffline(true);
  await addDeal(page, 'Bandit 1590', '5,000');
  await expect(page.getByTestId('pending')).toHaveText('1 change waiting to sync');
  await addDeal(page, 'Bandit 1890', '7,000');
  await expect(page.getByTestId('pending')).toHaveText('2 changes waiting to sync');
  await context.setOffline(false);
  await waitSynced(page);
  expect(await rawDocs()).toHaveLength(2);
});

test('vault_not_enabled_waits', async ({ page }) => {
  test.setTimeout(90_000);
  const secret = newSecret();
  const hash = await vaultHash(await deriveVaultId(secretBytes(secret)!));
  await openApp(page, BASE + '#k=' + secret);
  await addDeal(page, 'waits for the vault', '1,000');
  await expect(page.getByTestId('vault-waiting')).toBeVisible({ timeout: 20_000 });
  expect((await engine(page).state()).pending).toBe(1);
  await allowHashes([hash]); // runbook (a): the founder lists the new hash and deploys the rules
  await expect.poll(async () => (await engine(page).state()).pending, { timeout: 45_000 }).toBe(0); // re-probed every 30 s
  await waitSynced(page);
  await expect(page.getByTestId('vault-waiting')).toHaveCount(0);
});
