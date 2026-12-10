// T10: backup, restore and the vault lifecycle, in the UI against the emulator.
import { readFileSync } from 'node:fs';
import { newDeal } from '../../src/domain/deal';
import { addDeal, BASE, clearServer, engine, expect, newPhone, openApp, rawDocs, skewClock, test, waitSynced } from './helpers';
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
