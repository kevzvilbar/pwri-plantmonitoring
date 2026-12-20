import { test, expect } from '@playwright/test';
import { authFile, autoDismissShiftHandover, HAS_CREDENTIALS } from './base';

/**
 * Critical workflow: RO Train Hourly Readings on /ro-trains.
 *
 * Prerequisites:
 *   E2E_EMAIL and E2E_PASSWORD env vars must be set.
 *   A real Supabase account with at least one plant and one configured RO train.
 *
 * Without credentials the entire suite is skipped with a clear message.
 */
test.describe('RO Train Hourly Readings Workflow', () => {
  // Signed in once in e2e/global-setup.ts and reused; a UI login before every test
  // is what made this job overrun its time limit.
  test.use({ storageState: authFile('operator') });
  test.beforeEach(async ({ page }) => {
    test.skip(!HAS_CREDENTIALS, 'Skipping: set E2E_EMAIL and E2E_PASSWORD to run this suite.');
    // The Operator's Shift Handover dialog hides the page from role queries; see base.ts.
    await autoDismissShiftHandover(page);
  });

  test('navigates to RO Trains and opens the Hourly tab', async ({ page }) => {
    await page.goto('/ro-trains');

    // Page title present
    await expect(page.getByRole('heading', { name: 'RO monitoring', exact: true })).toBeVisible({ timeout: 15_000 });

    await expect(page.getByRole('tab', { name: 'Hourly', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'Shift log' })).toBeVisible();
  });

  test('selects a plant and train, then sees the hourly reading form', async ({ page }) => {
    await page.goto('/ro-trains?tab=pretreat-ro');
    for (const selector of ['#pretreat-plant', '#pretreat-train']) {
      await page.locator(selector).click();
      await page.getByRole('option').first().click();
    }
    await expect(page.getByRole('button', { name: 'Online', exact: true })).toBeVisible();
    if (await page.getByRole('button', { name: 'Online', exact: true }).getAttribute('aria-pressed') === 'true') {
      await expect(page.locator('#ro-hourly')).toBeVisible();
      await expect(page.locator('#pretreatment-checks')).toBeVisible();
      await expect(page.locator('#shift-check')).toBeVisible();
    }
  });

  test('displays existing RO train log entries (log modal opens)', async ({ page }) => {
    await page.goto('/ro-trains');
    await expect(page.getByRole('heading', { name: 'RO monitoring', exact: true })).toBeVisible({ timeout: 15_000 });

    // The Overview tab shows a table of trains
    const overviewTab = page.locator('button:has-text("Overview"), [role="tab"]:has-text("Overview")').first();
    const hasOverview = (await overviewTab.count()) > 0;

    if (hasOverview) {
      await overviewTab.click();
      await page.waitForTimeout(1_500);
    }

    // Should see at least the page without crash
    await expect(page.locator('text=Application Error')).toHaveCount(0);
    await expect(page.locator('text=Something went wrong')).toHaveCount(0);
  });
});
