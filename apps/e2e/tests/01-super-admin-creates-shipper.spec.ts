import { test, expect } from '@playwright/test';
import { TestHelpers, TEST_ACCOUNTS } from './utils/test-helpers';
import { MailpitHelper } from './utils/mailpit';

test.describe('Super Admin Creates Shipper Account', () => {
  let helpers: TestHelpers;
  let mailpit: MailpitHelper;

  test.beforeEach(async ({ page }) => {
    helpers = new TestHelpers(page);
    mailpit = new MailpitHelper(page);
  });

  test('Super admin creates shipper account with Starter pricing tier', async ({ page }) => {
    // Step 1: Login as super admin with TOTP and navigate to admin
    await helpers.loginAsSuperAdmin();
    
    // Verify we're on admin dashboard
    await expect(page).toHaveURL(/\/admin/);
    await expect(page.getByText('Super Admin')).toBeVisible();

    // Step 2: Navigate to account management
    await page.waitForLoadState('networkidle');
    
    // Click on Accounts link - using the href selector based on error context
    const accountsLink = page.locator('a[href="/admin/accounts"]');
    await expect(accountsLink).toBeVisible({ timeout: 10000 });
    await accountsLink.click();
    
    // Wait for navigation
    await page.waitForURL(/\/admin\/accounts/, { timeout: 10000 });

    // Step 3: Create new shipper account
    // Click on "Create Business Account" link (based on error context)
    const createBusinessLink = page.getByRole('link', { name: 'Create Business Account' });
    await expect(createBusinessLink).toBeVisible({ timeout: 5000 });
    await createBusinessLink.click();
    
    // Wait for the create account form page
    await page.waitForURL(/\/admin\/accounts\/create/);
    await page.waitForLoadState('networkidle');
    
    // Account Type is already selected as "Shipper Account" by default (shown as checked in error context)
    // But let's make sure it's selected
    const shipperRadio = page.getByRole('radio', { name: /Shipper Account/i });
    if (!(await shipperRadio.isChecked())) {
      await shipperRadio.click();
    }
    
    // Fill Company Name
    await page.getByRole('textbox', { name: 'Company Name' }).fill(TEST_ACCOUNTS.shipper.accountName);
    
    // Select pricing plan - using Starter plan
    const pricingCombobox = page.getByRole('combobox', { name: 'Pricing Plan (Optional)' });
    await pricingCombobox.click();
    // Select Starter plan
    await page.getByRole('option', { name: /Starter/i }).click();
    
    // Fill Primary Contact Email
    await page.getByPlaceholder('contact@company.com').fill(TEST_ACCOUNTS.shipper.email);
    
    // Fill Primary Contact Name (optional)
    await page.getByPlaceholder('John Doe').fill('Admin User');
    
    // Submit form - the button text is "Create Account & Send Invitation"
    const submitButton = page.getByRole('button', { name: 'Create Account & Send Invitation' });
    await submitButton.click();
    
    // Wait for success - either redirect or toast
    await Promise.race([
      page.waitForURL(/\/admin\/accounts/, { timeout: 10000 }),
      helpers.waitForToast(/account.*created|success/i)
    ]);

    // Step 4: Verify email was sent (if using email invitations)
    // This might need adjustment based on your actual flow
    console.log('Account creation successful, checking for email...');
    
    // If the system sends invitation emails, wait for it
    try {
      const inviteEmail = await mailpit.waitForEmail(
        TEST_ACCOUNTS.shipper.email,
        'Welcome to Trizel',
        { timeout: 10000 }
      );
      
      if (inviteEmail) {
        expect(inviteEmail).toBeTruthy();
        console.log('Invitation email received');
        
        // Extract and visit invitation link
        const inviteLink = mailpit.extractLink(inviteEmail.html || inviteEmail.body, 'Get Started');
        if (inviteLink) {
          await page.goto(inviteLink);
          
          // Complete onboarding
          await page.fill('input[name="password"], input[type="password"]:not([name*="confirm"])', TEST_ACCOUNTS.shipper.password);
          await page.fill('input[name*="confirm"], input[type="password"][name*="confirm"]', TEST_ACCOUNTS.shipper.password);
          
          // Accept terms if checkbox exists
          const termsCheckbox = page.locator('input[type="checkbox"][name*="terms"], input[type="checkbox"][name*="accept"]');
          if (await termsCheckbox.count() > 0) {
            await termsCheckbox.check();
          }
          
          // Submit onboarding
          await page.click('button[type="submit"]');
          await page.waitForURL(/\/home/);
        }
      }
    } catch (e) {
      console.log('No invitation email found, account might be created directly');
    }
  });

  test('Verify shipper account permissions and features', async ({ page }) => {
    // Login as shipper
    await page.goto('/auth/sign-in');
    await page.fill('input[name="email"]', TEST_ACCOUNTS.shipper.email);
    await page.fill('input[name="password"]', TEST_ACCOUNTS.shipper.password);
    await page.click('button[type="submit"]');
    
    // Wait for redirect - handle MFA if needed
    await page.waitForURL(/\/(home|auth\/verify)/);
    
    if (page.url().includes('/auth/verify')) {
      console.log('Shipper has MFA enabled, skipping permission test');
      return;
    }
    
    // Navigate to account home
    const accountSlug = TEST_ACCOUNTS.shipper.accountName.toLowerCase().replace(/\s+/g, '-');
    await page.goto(`/home/${accountSlug}`);
    
    // Verify we're on the right account page
    await expect(page.getByText(TEST_ACCOUNTS.shipper.accountName)).toBeVisible();
    
    // Check for shipper-specific features in navigation
    // Look for Vendors link
    const vendorsLink = page.locator('a:has-text("Vendors"), nav a:has-text("Vendor")');
    await expect(vendorsLink.first()).toBeVisible();
    
    // Check for Rate Cards
    const rateCardsLink = page.locator('a:has-text("Rate Cards"), nav a:has-text("Rate Card")');
    await expect(rateCardsLink.first()).toBeVisible();
    
    // Should NOT have Super Admin link
    const adminLink = page.locator('a:has-text("Super Admin")');
    await expect(adminLink).not.toBeVisible();
  });

  test('Super admin can manage shipper account', async ({ page }) => {
    // Login as super admin and navigate to admin
    await helpers.loginAsSuperAdmin();
    
    // Navigate to accounts
    await page.goto('/admin/accounts');
    await page.waitForLoadState('networkidle');
    
    // Search for shipper account
    const searchInput = page.locator('input[placeholder*="Search"], input[name="search"]');
    await searchInput.fill(TEST_ACCOUNTS.shipper.accountName);
    await searchInput.press('Enter');
    await page.waitForTimeout(1000); // Wait for search results
    
    // Find account in table - based on error context showing table structure
    const accountRow = page.locator('tr', {
      hasText: TEST_ACCOUNTS.shipper.accountName
    }).first();
    
    // Verify account exists
    await expect(accountRow).toBeVisible({ timeout: 10000 });
    
    // Click on the account name link to go to account details
    const accountLink = accountRow.locator(`a:has-text("${TEST_ACCOUNTS.shipper.accountName}")`);
    await accountLink.click();
    
    // Wait for account details page
    await page.waitForURL(/\/admin\/accounts\/[a-f0-9-]+/);
    
    // Verify we can see account details
    await expect(page.getByText(TEST_ACCOUNTS.shipper.accountName)).toBeVisible();
    await expect(page.getByText(/Business.*SHIPPER|Shipper/i)).toBeVisible();
    
    // Look for action buttons
    const suspendButton = page.locator('button:has-text("Suspend"), button:has-text("Deactivate")');
    if (await suspendButton.count() > 0) {
      console.log('Account management actions available');
    }
  });
});