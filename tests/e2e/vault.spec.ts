// T10: backup, restore and the vault lifecycle, in the UI against the emulator.
import { readFileSync } from 'node:fs';
import { newDeal } from '../../src/domain/deal';
import { addDeal, BASE, clearServer, engine, expect, LINK, newPhone, openApp, rawDocs, skewClock, test, waitSynced } from './helpers';
import type { Page } from '@playwright/test';

const deal = (n: string) => newDeal('chipper', n, '1000');
const nameOf = async (page: Page, id: string) => ((await engine(page).record(id))?.body as { makeModel?: string } | null)?.makeModel;

async function exportFile(page: Page): Promise<string> {
  await page.getByTestId('nav-settings').click();
  const dl = page.waitForEvent('download');
  await page.getByTestId('export').click();
  const d = await dl;
  return readFileSync((await d.path())!, 'utf8');
}
async function importFile(page: Page, text: string) {
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('import-file').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.getByTestId('import-choice')).toBeVisible();
}

test('export_roundtrip + export_no_network', async ({ page, requests }) => {
  await openApp(page);
  await addDeal(page, 'Vermeer BC1500', '12,000');
  await waitSynced(page);
  const before = requests.length;
  const text = await exportFile(page);
  const j = JSON.parse(text);
  expect(j.app).toBe('flip-tracker');
  expect(j.records.map((r: { body: { makeModel: string } }) => r.body.makeModel)).toEqual(['Vermeer BC1500']);
  await page.waitForTimeout(500);
  const after = requests.slice(before).map((r) => r.url()).filter((u) => !u.startsWith('blob:'));
  expect(after.filter((u) => !u.startsWith('http://127.0.0.1:8080/google.firestore'))).toEqual([]); // only the open Listen channel
  expect(requests.slice(before).filter((r) => r.method() === 'POST' && (r.postData() ?? '').includes('BC1500'))).toEqual([]);
});

test('import_merge_lww', async ({ page }) => {
  await openApp(page);
  const id = await engine(page).put('deal', null, deal('original'));
  await waitSynced(page);
  const oldFile = await exportFile(page);
  await engine(page).put('deal', id, deal('edited later'));
  await waitSynced(page);
  await importFile(page, oldFile);
  await page.getByTestId('import-merge').click();
  await expect(page.getByTestId('settings-msg')).toContainText('Merged: 0 changes');
  expect(await nameOf(page, id)).toBe('edited later'); // the older file copy lost
});

test('restore_overrides_vandal', async ({ page, browser }) => {
  await openApp(page);
  const id = await engine(page).put('deal', null, deal('good'));
  await waitSynced(page);
  const backup = await exportFile(page);
  const vc = await newPhone(browser);
  const vandal = await vc.newPage();
  await skewClock(vandal, 4 * 60_000); // pushes its versions ahead (still inside the 5-minute rule)
  await openApp(vandal);
  await waitSynced(vandal);
  const junk = await engine(vandal).put('deal', null, deal('junk'));
  await engine(vandal).put('deal', id, deal('vandalized'));
  await waitSynced(vandal);
  await expect.poll(() => nameOf(page, id)).toBe('vandalized');
  await importFile(page, backup);
  await expect(page.getByTestId('import-restore')).toBeDisabled();
  await page.getByTestId('restore-typed').fill('RESTORE');
  await page.getByTestId('restore-tombstone').check();
  await page.getByTestId('import-restore').click();
  await expect(page.getByTestId('settings-msg')).toContainText('Restored: 2 records');
  await waitSynced(page);
  await expect.poll(() => nameOf(vandal, id)).toBe('good');
  await expect.poll(async () => (await engine(vandal).record(junk))?.deleted).toBe(true);
});

test('first_run_forces_copy_confirm', async ({ page, context, requests }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(BASE);
  await page.getByTestId('start-vault').click();
  const link = (await page.getByTestId('new-link').textContent())!;
  expect(link).toMatch(/^http:\/\/127\.0\.0\.1:4173\/resale-platform\/#k=[A-Za-z0-9_-]{43}$/);
  await expect(page.getByTestId('new-hash')).toHaveText(/^[0-9A-F]{64}$/);
  await expect(page.getByTestId('new-confirm')).toBeDisabled();
  await page.locator('input[name=confirmLink]').fill(link);
  await expect(page.getByTestId('new-confirm')).toBeDisabled(); // copy first
  await page.getByTestId('new-copy').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  await page.locator('input[name=confirmLink]').fill(link.slice(0, -1) + (link.endsWith('A') ? 'B' : 'A'));
  await page.getByTestId('new-confirm').click();
  await expect(page.getByText('That doesn’t match the new link')).toBeVisible();
  expect(requests.map((r) => r.url()).filter((u) => u.includes(':8080'))).toEqual([]); // nothing sent before confirming
  await page.locator('input[name=confirmLink]').fill(link);
  await page.getByTestId('new-confirm').click();
  await expect(page.getByRole('heading', { name: 'Deals' })).toBeVisible();
  expect(await rawDocs()).toEqual([]); // a new vault writes nothing (its hash isn't allowed yet anyway)
  await expect(page.getByTestId('vault-waiting')).toBeVisible({ timeout: 20_000 });
});

test('retired_record_stops_writes + retired_shows_unsynced_edits + retired_is_sticky', async ({ page, browser }) => {
  await openApp(page);
  await waitSynced(page);
  const bc = await newPhone(browser);
  const b = await bc.newPage();
  await skewClock(b, 10 * 60_000); // b's edit can't sync (clock), so it is still unsynced when the retire lands
  await openApp(b);
  await engine(b).put('deal', null, deal('unsynced on b'));
  await expect(b.getByTestId('clock-message')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('nav-settings').click();
  await page.locator('summary', { hasText: 'Retire this vault' }).click();
  await expect(page.getByTestId('retire')).toBeDisabled();
  await page.getByTestId('retire-typed').fill('RETIRE');
  await page.getByTestId('retire').click();
  await expect(page.getByTestId('retired')).toBeVisible();
  await waitSynced(page);
  await expect(b.getByTestId('retired')).toBeVisible({ timeout: 20_000 });
  await expect(b.getByTestId('retired')).toContainText('unsynced on b');
  await b.getByTestId('nav-home').click();
  await b.getByTestId('add-deal').click();
  await b.getByTestId('type-chipper').click();
  await b.locator('input[name=makeModel]').fill('after retire');
  await b.locator('input[name=bid]').fill('1');
  await b.getByTestId('save-deal').click();
  await expect(b.getByTestId('error')).toBeVisible();
  // sticky: even if the retired record vanished from the server, this phone stays retired
  await clearServer();
  await b.reload();
  await expect(b.getByTestId('retired')).toBeVisible();
  expect((await rawDocs()).filter((d) => d.data.kind === 'deal')).toEqual([]);
});

// ---- T18: the runbooks, dry-run end to end against the emulator ----
import { allowHashes } from './helpers';

test('runbook (a): create the vault, enable it, then it syncs', async ({ page, context }) => {
  test.setTimeout(90_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(BASE);
  await page.getByTestId('start-vault').click(); // 1. "Start a new vault"
  const link = (await page.getByTestId('new-link').textContent())!;
  const hash = (await page.getByTestId('new-hash').textContent())!;
  await page.getByTestId('new-copy').click(); // 2. copy and confirm
  await page.locator('input[name=confirmLink]').fill(link);
  await page.getByTestId('new-confirm').click();
  await addDeal(page, 'first deal', '1,000');
  await expect(page.getByTestId('vault-waiting')).toBeVisible({ timeout: 20_000 }); // writes nothing until enabled
  await allowHashes([hash]); // 3. add the hash to allowedVaults and deploy the rules
  await expect.poll(async () => (await engine(page).state()).pending, { timeout: 45_000 }).toBe(0);
  await expect(page.getByTestId('vault-waiting')).toHaveCount(0);
});

test('runbook (b): rotation in the spec order', async ({ page, context, browser }) => {
  test.setTimeout(120_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  // before: both phones on the old vault, with data
  await openApp(page);
  const bc = await newPhone(browser);
  const b = await bc.newPage();
  await openApp(b);
  await addDeal(page, 'keep me', '6,900');
  await waitSynced(page);
  await expect(b.getByTestId('deal-card')).toContainText('keep me');
  // 1. retire the old vault
  await page.getByTestId('nav-settings').click();
  await page.locator('summary', { hasText: 'Retire this vault' }).click();
  await page.getByTestId('retire-typed').fill('RETIRE');
  await page.getByTestId('retire').click();
  await expect(b.getByTestId('retired')).toBeVisible({ timeout: 20_000 });
  // 2. both phones show 0 waiting changes
  await waitSynced(page);
  await expect.poll(async () => (await engine(b).state()).pending).toBe(0);
  // 3. export JSON
  const dl = page.waitForEvent('download');
  await page.getByTestId('export').click();
  const file = readFileSync((await (await dl).path())!, 'utf8');
  // 4. new vault, both hashes allowed, force-copy and confirm
  await page.getByTestId('settings-new-vault').click();
  const newLink = (await page.getByTestId('new-link').textContent())!;
  const newHash = (await page.getByTestId('new-hash').textContent())!;
  expect(newLink).not.toContain(LINK.split('#k=')[1]);
  await allowHashes([newHash]);
  await page.getByTestId('new-copy').click();
  await page.locator('input[name=confirmLink]').fill(newLink);
  await page.getByTestId('new-confirm').click();
  await expect(page.getByRole('heading', { name: 'Deals' })).toBeVisible();
  await expect(page.getByTestId('retired')).toHaveCount(0);
  // 5. import with restore: overwrite
  await importFile(page, file);
  await page.getByTestId('restore-typed').fill('RESTORE');
  await page.getByTestId('import-restore').click();
  await expect(page.getByTestId('settings-msg')).toContainText('Restored: 1 record');
  await waitSynced(page);
  await expect(page.getByTestId('retired')).toHaveCount(0); // the old vault's marker didn't come along
  // 6. the other phone opens the new link
  await b.getByTestId('nav-settings').click();
  await b.locator('input[name=switchLink]').fill(newLink);
  await b.getByTestId('switch-open').click();
  await expect(b.getByRole('heading', { name: 'Deals' })).toBeVisible();
  await expect(b.getByTestId('deal-card')).toContainText('keep me');
  await expect(b.getByTestId('retired')).toHaveCount(0);
  await engine(b).put('deal', null, newDeal('chipper', 'edit after rotation', '1'));
  await waitSynced(b);
  // 7. remove the old hash: the old vault is no longer readable at all
  await allowHashes([newHash], false);
  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('deal-card')).toHaveCount(2);
  const old = await (await newPhone(browser)).newPage();
  await old.goto(LINK);
  await expect(old.getByTestId('vault-waiting')).toBeVisible({ timeout: 20_000 });
});
