import { expect, test } from '@playwright/test';
import { SubcontractorsPage } from './subcontractors.po';
import { AuthPage } from '../authentication/auth.po';
import { MailboxPage } from '../utils/mailbox';
import { createTestAccount, cleanupTestAccount } from '../utils/test-helpers';

test.describe('LSP Subcontractor Management', () => {
  let authPage: AuthPage;
  let subcontractorsPage: SubcontractorsPage;
  let mailbox: MailboxPage;
  
  const testPrefix = 'subcontractor-test';
  const lspAccount = {
    email: `${testPrefix}-lsp@test.com`,
    password: 'Test123!@#',
    accountName: `${testPrefix} LSP Corp`,
    accountType: 'lsp',
  };
  
  const subcontractorAccount = {
    email: `${testPrefix}-sub@test.com`,
    password: 'Test123!@#',
    accountName: `${testPrefix} Sub Logistics`,
    accountType: 'lsp',
  };

  test.beforeAll(async ({ browser }) => {
    // Create test accounts
    await createTestAccount(lspAccount);
    await createTestAccount(subcontractorAccount);
  });

  test.afterAll(async () => {
    // Cleanup test data
    await cleanupTestAccount(testPrefix);
  });

  test.beforeEach(async ({ page }) => {
    authPage = new AuthPage(page);
    subcontractorsPage = new SubcontractorsPage(page);
    mailbox = new MailboxPage();
  });

  test.describe('Subcontractor Invitation Flow', () => {
    test('should send invitation to subcontractor', async ({ page }) => {
      // Login as primary LSP
      await authPage.signIn(lspAccount.email, lspAccount.password);
      
      // Navigate to subcontractors page
      await page.goto(`/home/${lspAccount.accountName}/subcontractors`);
      
      // Send invitation
      await subcontractorsPage.inviteSubcontractor({
        email: subcontractorAccount.email,
        companyName: subcontractorAccount.accountName,
        markupPercentage: 20,
        markupType: 'percentage',
        message: 'Looking forward to partnering with you!',
      });
      
      // Verify invitation sent
      await expect(page.getByText('Invitation sent successfully')).toBeVisible();
      
      // Check invitation appears in pending list
      await expect(
        page.getByRole('cell', { name: subcontractorAccount.email })
      ).toBeVisible();
      
      // Verify email was sent
      const email = await mailbox.getLatestEmail(subcontractorAccount.email);
      expect(email.subject).toContain('Partnership Invitation');
      expect(email.body).toContain('20%');
      expect(email.body).toContain('Looking forward to partnering with you!');
    });

    test('should accept subcontractor invitation', async ({ page }) => {
      // Get invitation link from email
      const email = await mailbox.getLatestEmail(subcontractorAccount.email);
      const invitationLink = mailbox.extractLink(email.body, 'Accept Partnership');
      
      // Navigate to invitation link
      await page.goto(invitationLink);
      
      // Should see onboarding page
      await expect(page.getByText('Join as Subcontractor')).toBeVisible();
      await expect(page.getByText(lspAccount.accountName)).toBeVisible();
      await expect(page.getByText('20% markup')).toBeVisible();
      
      // Accept invitation
      await page.getByRole('button', { name: 'Accept Invitation' }).click();
      
      // Should redirect to login
      await expect(page).toHaveURL(/\/auth\/sign-in/);
      
      // Login as subcontractor
      await authPage.signIn(subcontractorAccount.email, subcontractorAccount.password);
      
      // Should see relationship confirmed
      await expect(page.getByText('Partnership established')).toBeVisible();
    });
  });

  test.describe('Rate Card Management', () => {
    test('should submit rate card as subcontractor', async ({ page }) => {
      // Login as subcontractor
      await authPage.signIn(subcontractorAccount.email, subcontractorAccount.password);
      
      // Navigate to primary LSP account
      await page.goto(`/home/${lspAccount.accountName}/rate-cards`);
      
      // Should see subcontractor view
      await expect(page.getByText('Rate Card Submission')).toBeVisible();
      await expect(page.getByText('20% markup will be applied')).toBeVisible();
      
      // Create new rate card
      await page.getByRole('button', { name: 'Create Rate Card' }).click();
      
      // Fill rate card details
      await page.getByLabel('Rate Card Name').fill('Test Subcontractor Rates');
      await page.getByLabel('Effective From').fill('2024-01-01');
      await page.getByLabel('Effective To').fill('2024-12-31');
      
      // Add a charge
      await page.getByRole('button', { name: 'Add Charge' }).click();
      await page.getByLabel('Charge Code').selectOption('Ocean Freight');
      await page.getByLabel('Rate').fill('1000');
      
      // Submit rate card
      await page.getByRole('button', { name: 'Submit Rate Card' }).click();
      
      // Verify submission
      await expect(page.getByText('Rate card submitted successfully')).toBeVisible();
    });

    test('should import rate card with markup as primary LSP', async ({ page }) => {
      // Login as primary LSP
      await authPage.signIn(lspAccount.email, lspAccount.password);
      
      // Navigate to subcontractor profile
      await page.goto(`/home/${lspAccount.accountName}/subcontractors`);
      await page.getByRole('link', { name: 'View Details' }).first().click();
      
      // Go to rate cards tab
      await page.getByRole('tab', { name: 'Rate Cards' }).click();
      
      // Find submitted rate card
      await expect(page.getByText('Test Subcontractor Rates')).toBeVisible();
      
      // Import with markup
      await page.getByRole('button', { name: 'Import with Markup' }).click();
      
      // Verify import
      await expect(page.getByText('Rate card imported successfully')).toBeVisible();
      
      // Navigate to own rate cards
      await page.goto(`/home/${lspAccount.accountName}/rate-cards`);
      
      // Verify imported rate card exists with markup
      await expect(
        page.getByText('Test Subcontractor Rates (Imported)')
      ).toBeVisible();
      
      // Check rate has markup applied (1000 + 20% = 1200)
      await page.getByRole('link', { name: 'View Details' }).first().click();
      await expect(page.getByText('$1,200')).toBeVisible();
    });
  });

  test.describe('Invoice Chain Management', () => {
    test('should create invoice through subcontractor', async ({ page }) => {
      // This would test the multi-tier invoice creation flow
      // Implementation depends on invoice creation UI
    });
  });

  test.describe('Metrics and Reporting', () => {
    test('should display subcontractor metrics', async ({ page }) => {
      // Login as primary LSP
      await authPage.signIn(lspAccount.email, lspAccount.password);
      
      // Navigate to subcontractor profile
      await page.goto(`/home/${lspAccount.accountName}/subcontractors`);
      await page.getByRole('link', { name: 'View Details' }).first().click();
      
      // Verify metrics tab
      await page.getByRole('tab', { name: 'Metrics' }).click();
      
      // Check key metrics are displayed
      await expect(page.getByText('Total Revenue')).toBeVisible();
      await expect(page.getByText('Active Rate Cards')).toBeVisible();
      await expect(page.getByText('Total Invoices')).toBeVisible();
      await expect(page.getByText('Average Markup')).toBeVisible();
      
      // Check performance summary
      await expect(page.getByText('Performance Summary')).toBeVisible();
    });
  });

  test.describe('Markup Management', () => {
    test('should update markup percentage', async ({ page }) => {
      // Login as primary LSP
      await authPage.signIn(lspAccount.email, lspAccount.password);
      
      // Navigate to subcontractor profile
      await page.goto(`/home/${lspAccount.accountName}/subcontractors`);
      await page.getByRole('link', { name: 'View Details' }).first().click();
      
      // Click update markup
      await page.getByRole('button', { name: 'Update Markup' }).click();
      
      // Change markup to 25%
      await page.getByRole('slider').fill('25');
      
      // Save changes
      await page.getByRole('button', { name: 'Update Markup' }).click();
      
      // Verify update
      await expect(page.getByText('Markup updated successfully')).toBeVisible();
      await expect(page.getByText('25%')).toBeVisible();
    });
  });
});