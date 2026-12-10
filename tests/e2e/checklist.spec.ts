// T14: checklists and emissions notices.
import { MACHINE_CLASSES, noticeFor, TAMPER_NOTICE } from '../../src/config/emissions';
import { addDeal, expect, openApp, test, waitSynced } from './helpers';

test('checklist_state_persist (done, n/a with reason, survives reload)', async ({ page }) => {
  await openApp(page);
  await addDeal(page, 'Bandit 250XP', '9,000', 'chipper');
  await page.getByTestId('tab-check').click();
  await expect(page.getByTestId('chk-no-title')).toBeVisible(); // type-specific item
  await expect(page.getByTestId('chk-ucc')).toContainText('Source:');
  await page.getByTestId('chk-ucc').locator('input[type=checkbox]').check();
  await page.getByTestId('chk-title').getByRole('button', { name: 'n/a…' }).click();
  await page.getByTestId('chk-title').getByLabel('Why n/a?').fill('Seller is a dealer, bill of sale only');
  await page.getByTestId('chk-title').getByRole('button', { name: 'Mark n/a' }).click();
  await expect(page.getByTestId('checklist-progress')).toContainText('2 of');
  await waitSynced(page);
  await page.reload();
  await page.getByTestId('deal-card').click();
  await page.getByTestId('tab-check').click();
  await expect(page.getByTestId('chk-ucc').locator('input[type=checkbox]')).toBeChecked();
  await expect(page.getByTestId('chk-title')).toContainText('Seller is a dealer, bill of sale only');
  await expect(page.getByTestId('checklist-progress')).toContainText('2 of');
});

test('emissions_notice_shown_per_class + tamper_notice', async ({ page }) => {
  await openApp(page);
  await addDeal(page, 'Some machine', '5,000', 'skid');
  await page.getByTestId('tab-check').click();
  const card = page.getByTestId('emissions');
  await expect(card.getByTestId('emissions-notice')).toHaveCount(0);
  for (const c of MACHINE_CLASSES) {
    await card.locator('select[name=machineClass]').selectOption(c.id);
    const n = noticeFor(c.id);
    await expect(card.getByTestId('emissions-notice')).toContainText(n.text);
    await expect(card.getByTestId('emissions-notice')).toContainText(n.sourceUrl);
  }
  await expect(card.getByTestId('tamper-notice')).toHaveCount(0);
  await card.getByTestId('tamper-flag').check();
  await expect(card.getByTestId('tamper-notice')).toContainText(TAMPER_NOTICE);
  await expect(card).toContainText('Informational only, not legal advice.');
});
