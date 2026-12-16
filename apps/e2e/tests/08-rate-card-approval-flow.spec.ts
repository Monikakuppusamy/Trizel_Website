import { test, expect } from '@playwright/test';
import { TestHelpers, TEST_ACCOUNTS } from './utils/test-helpers';
import { MailpitHelper } from './utils/mailpit';

test.describe('Rate Card Approval Flow', () => {
  let helpers: TestHelpers;
  let mailpit: MailpitHelper;

  test.beforeEach(async ({ page }) => {
    helpers = new TestHelpers(page);
    mailpit = new MailpitHelper(page);
  });

  test('Vendor submits rate card and shipper approves it', async ({ page }) => {
    // Step 1: Login as vendor
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.vendor.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.vendor.password);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/home/);

    // Step 2: Navigate to rate cards page
    await page.click('[data-test="nav-rate-cards"]');
    await expect(page).toHaveURL(/\/rate-cards/);

    // Step 3: Create new rate card
    await page.click('[data-test="create-rate-card-button"]');
    
    // Fill rate card details
    await helpers.fillFormField('Rate Card Name', 'Toll Ocean Freight Rates Q2 2024');
    await helpers.selectOption('Transport Mode', 'sea');
    await helpers.selectOption('Currency', 'USD');
    
    // Add lane pair
    await page.click('[data-test="add-lane-pair-button"]');
    await helpers.fillFormField('Origin', 'INMAA');
    await helpers.fillFormField('Destination', 'USLAX');
    await helpers.selectOption('Container Type', 'fcl');
    await helpers.selectOption('Container Size', '40GP');
    
    // Add charge
    await page.click('[data-test="add-charge-button"]');
    await helpers.selectOption('Charge Code', '2001');
    await helpers.fillFormField('Rate', '1600');
    await helpers.selectOption('Unit', 'CNTR');
    
    // Save rate card
    await page.click('[data-test="save-rate-card-button"]');
    await helpers.waitForToast('Rate card created successfully');

    // Step 4: Submit for approval
    await page.click('[data-test="submit-for-approval-button"]');
    await page.click('[data-test="confirm-submission-button"]');
    await helpers.waitForToast('Rate card submitted for approval');

    // Step 5: Login as shipper
    await helpers.logout();
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.shipper.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.shipper.password);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/home/);

    // Step 6: Navigate to rate cards page
    await page.click('[data-test="nav-rate-cards"]');
    await expect(page).toHaveURL(/\/rate-cards/);

    // Step 7: Find and approve rate card
    const rateCardRow = page.locator('[data-test="rate-card-row"]', {
      hasText: 'Toll Ocean Freight Rates Q2 2024'
    });
    
    await expect(rateCardRow).toBeVisible();
    await rateCardRow.getByRole('button', { name: 'Review' }).click();
    
    await page.click('[data-test="approve-rate-card-button"]');
    await page.click('[data-test="confirm-approval-button"]');
    await helpers.waitForToast('Rate card approved successfully');

    // Step 8: Verify rate card is active
    await expect(rateCardRow.getByText('Active')).toBeVisible();
  });
});
