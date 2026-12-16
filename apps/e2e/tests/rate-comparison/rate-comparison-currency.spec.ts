import { expect, test } from '@playwright/test';

import { AuthPageObject } from '../authentication/auth.po';
import { RateComparisonPage } from './rate-comparison-currency.po';

/**
 * End-to-end coverage for the rate-comparison single-currency enhancement:
 *  - one comparison currency for the whole view (converts every total/charge),
 *  - upload-time vs current rate mode,
 *  - per-LSP base currency labels.
 *
 * Uses the seeded `lovisa-corp` shipper account, which has multi-vendor,
 * mixed-currency rate cards (incl. genuinely comparable lanes like CNSHA→USLAX).
 * Seed password for all users is `testingpassword` (see apps/web/supabase/seed.sql).
 */

const ACCOUNT_SLUG = 'lovisa-corp';
const USER = { email: 'lovisa@trizel.ai', password: 'testingpassword' };

test.describe('Rate comparison — comparison currency + rate mode', () => {
  let comparison: RateComparisonPage;

  test.beforeEach(async ({ page }) => {
    const auth = new AuthPageObject(page);

    await auth.goToSignIn();
    await auth.signIn(USER);
    await page.waitForURL('**/home', { timeout: 30_000 });

    comparison = new RateComparisonPage(page);
    await comparison.gotoCompare(ACCOUNT_SLUG);
    await comparison.waitForLoaded();
  });

  test('shows the currency control, lane totals and per-LSP base currency', async () => {
    await expect(comparison.currencySelect()).toBeVisible();

    // Each LSP exposes its native base currency.
    await expect(comparison.baseCurrencyLabel()).toBeVisible();

    // Default comparison currency is the account base (AUD): totals render as "AUD <n>".
    await expect(comparison.amountWithCurrency('AUD')).toBeVisible();
  });

  test('switching the comparison currency re-renders every total in that currency', async () => {
    await expect(comparison.amountWithCurrency('AUD')).toBeVisible();

    await comparison.selectCurrency('USD');
    await expect(async () => {
      await expect(comparison.amountWithCurrency('USD')).toBeVisible();
    }).toPass({ timeout: 15_000 });

    await comparison.selectCurrency('CNY');
    await expect(async () => {
      await expect(comparison.amountWithCurrency('CNY')).toBeVisible();
    }).toPass({ timeout: 15_000 });
  });

  test('rate-mode toggle switches between upload-time and current', async () => {
    // Defaults to upload-time (stored).
    await expect(comparison.modeButton('stored')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await comparison.setMode('live');
    await expect(comparison.modeButton('live')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(comparison.modeButton('stored')).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    // Totals still render after re-valuing at current rates.
    await expect(comparison.amountWithCurrency('AUD')).toBeVisible();
  });

  test('comparison dashboard converts a comparable lane into the selected currency', async () => {
    const hasComparable = await comparison.selectComparableButton().isVisible();
    test.skip(
      !hasComparable,
      'No comparable (multi-vendor) lanes in this environment',
    );

    await comparison.openDashboardForComparableLanes();

    // The dashboard carries the same control strip + per-LSP base currency.
    await expect(comparison.currencySelect()).toBeVisible();
    await expect(comparison.baseCurrencyLabel()).toBeVisible();

    await comparison.selectCurrency('USD');
    await expect(async () => {
      await expect(comparison.amountWithCurrency('USD')).toBeVisible();
    }).toPass({ timeout: 15_000 });
  });
});
