import { expect, test as base, type Page, type Request } from '@playwright/test';
import V from '../../src/crypto/vectors.json' with { type: 'json' };

export const BASE = 'http://127.0.0.1:4173/resale-platform/';
export const EMU = 'http://127.0.0.1:8080';
/** TEST-ONLY vault (public vector secret; its hash is allowed only in the emulator). */
export const SECRET = V.secret;
export const LINK = BASE + '#k=' + SECRET;

export async function clearServer() {
  const r = await fetch(`${EMU}/emulator/v1/projects/demo-resale/databases/(default)/documents`, { method: 'DELETE' });
  if (!r.ok) throw new Error('could not clear emulator: ' + r.status);
}

/** Server documents of the test vault, read through the emulator's REST API (no rules: admin view). */
export async function serverDocs(): Promise<{ id: string; fields: Record<string, unknown> }[]> {
  const r = await fetch(`${EMU}/v1/projects/demo-resale/databases/(default)/documents/v/${V.vault_id}/r?pageSize=300`, { headers: { Authorization: 'Bearer owner' } });
  const j = (await r.json()) as { documents?: { name: string; fields: Record<string, unknown> }[] };
  return (j.documents ?? []).map((d) => ({ id: d.name.split('/').pop()!, fields: d.fields }));
}

export const test = base.extend<{ requests: Request[] }>({
  requests: async ({ page }, use) => {
    const reqs: Request[] = [];
    page.on('request', (r) => reqs.push(r));
    await use(reqs);
  },
});
test.beforeEach(async () => clearServer());
export { expect };

export async function openApp(page: Page, link = LINK) {
  await page.goto(link);
  await expect(page.getByTestId('pending')).toBeVisible();
}

export async function waitSynced(page: Page) {
  await expect(page.getByTestId('pending')).toHaveText(/All synced/, { timeout: 20_000 });
}

/** Quick-add through the UI, returning after the deal screen opens. */
export async function addDeal(page: Page, makeModel = 'Vermeer BC1000XL', bid = '6,900', type = 'chipper') {
  await page.getByTestId('nav-home').click();
  await page.getByTestId('add-deal').click();
  await page.getByTestId(`type-${type}`).click();
  await page.locator('input[name=makeModel]').fill(makeModel);
  await page.locator('input[name=bid]').fill(bid);
  await page.getByTestId('save-deal').click();
  await expect(page.getByTestId('deal-title')).toHaveText(makeModel);
}
