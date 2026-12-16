import { test, expect } from '@playwright/test';
import { PricingPage } from './pages/pricing.page';
import { UpgradePage } from './pages/upgrade.page';
import { AuthPageObject, allowSignUp, signUpPath } from './authentication/auth.po';
import path from 'path';

test.describe('Customer to Shipper Upgrade Flow', () => {
  let pricingPage: PricingPage;
  let upgradePage: UpgradePage;
  let authPage: AuthPageObject;
  let releaseSignUp: (() => Promise<void>) | undefined;

  const customerAccount = {
    email: 'customer-upgrade-test@example.com',
    password: 'Test123!@#',
    accountName: 'Test Customer Corp',
  };

  const upgradeDetails = {
    companyName: 'Test Shipping International',
    registrationNumber: 'REG-2024-001',
    taxId: 'TAX-123456789',
    address: '123 Shipping Lane, Port City, State 12345, Country',
    contactPerson: 'John Smith',
    contactEmail: 'john.smith@testshipping.com',
    contactPhone: '+1-234-567-8900',
    businessDescription: 'We are an established shipping company with over 10 years of experience in international freight forwarding. Our services include ocean freight, air freight, and customs clearance.',
  };

  test.beforeEach(async ({ page }) => {
    pricingPage = new PricingPage(page);
    upgradePage = new UpgradePage(page);
    authPage = new AuthPageObject(page);
  });

  // The invitation recorded for the sign-up is deleted whether or not the test got that far.
  test.afterEach(async () => {
    await releaseSignUp?.();
    releaseSignUp = undefined;
  });

  test('should complete full upgrade journey from pricing to application', async ({ page }) => {
    // Step 1: View pricing as unauthenticated user
    await pricingPage.navigateToPricing();
    
    // Verify pricing tiers are displayed
    const tierCount = await pricingPage.getPricingCardCount();
    expect(tierCount).toBeGreaterThan(0);

    // Check enterprise option for shippers
    const hasEnterprise = await pricingPage.isEnterpriseOptionAvailable();
    expect(hasEnterprise).toBe(true);

    // Step 2: Sign up as customer
    // Sign-up is by invitation only: the page needs the token of an open invitation.
    const allowance = await allowSignUp(customerAccount.email);
    releaseSignUp = allowance.release;
    await page.goto(signUpPath(allowance.token));
    await authPage.signUp({
      email: customerAccount.email,
      password: customerAccount.password,
      repeatPassword: customerAccount.password,
    });
    
    // Complete onboarding if required
    await page.waitForURL(/\/home/);

    // Step 3: Navigate to upgrade page
    await page.goto('/home/account/upgrade');
    
    // Select shipper role
    await upgradePage.selectDesiredRole('shipper');

    // Step 4: Fill company details
    await upgradePage.fillCompanyDetails(upgradeDetails);

    // Step 5: Upload required documents
    const documents = [
      { type: 'Business Registration Certificate', path: path.join(__dirname, 'fixtures/test-document.pdf') },
      { type: 'Tax Registration Document', path: path.join(__dirname, 'fixtures/test-document.pdf') },
      { type: 'Proof of Address', path: path.join(__dirname, 'fixtures/test-document.pdf') },
      { type: 'Import/Export License', path: path.join(__dirname, 'fixtures/test-document.pdf') },
      { type: 'Insurance Certificate', path: path.join(__dirname, 'fixtures/test-document.pdf') },
    ];

    await upgradePage.uploadMultipleDocuments(documents);

    // Verify all documents are uploaded
    for (const doc of documents) {
      const isUploaded = await upgradePage.isDocumentUploaded(doc.type);
      expect(isUploaded).toBe(true);
    }

    // Step 6: Submit application
    await upgradePage.submitApplication();

    // Wait for success message
    await page.waitForSelector('[data-test="application-success"]');
    
    // Verify application was submitted
    const isSubmitted = await upgradePage.isApplicationSubmitted();
    expect(isSubmitted).toBe(true);

    // Step 7: Check application status
    await page.goto('/home/account/applications');
    
    const status = await page.getByText('Pending Review').isVisible();
    expect(status).toBe(true);
  });

  test('should validate required fields', async ({ page }) => {
    // Login as customer
    await authPage.signIn(customerAccount.email, customerAccount.password);
    
    // Navigate to upgrade
    await upgradePage.navigateToUpgrade('account');
    await upgradePage.selectDesiredRole('shipper');

    // Try to submit without filling required fields
    await upgradePage.submitApplication();

    // Check validation errors
    const companyError = await upgradePage.getValidationError('company-name');
    expect(companyError).toContain('required');

    const emailError = await upgradePage.getValidationError('contact-email');
    expect(emailError).toContain('required');
  });

  test('should handle document upload errors', async ({ page }) => {
    await authPage.signIn(customerAccount.email, customerAccount.password);
    await upgradePage.navigateToUpgrade('account');

    // Try to upload invalid file type
    const invalidFile = path.join(__dirname, 'fixtures/invalid-file.txt');
    await upgradePage.uploadDocument('Business Registration Certificate', invalidFile);

    // Should show error
    const error = await page.getByText(/file type not allowed/i).isVisible();
    expect(error).toBe(true);
  });

  test('should save application as draft', async ({ page }) => {
    await authPage.signIn(customerAccount.email, customerAccount.password);
    await upgradePage.navigateToUpgrade('account');

    // Fill partial details
    await upgradePage.selectDesiredRole('lsp');
    await upgradePage.fillCompanyDetails({
      ...upgradeDetails,
      companyName: 'Draft LSP Company',
    });

    // Save as draft
    await upgradePage.saveAsDraft();

    // Should show success message
    await upgradePage.waitForToast('Application saved as draft');

    // Navigate away and come back
    await page.goto('/home');
    await upgradePage.navigateToUpgrade('account');

    // Check if draft data is preserved
    const companyName = await page.inputValue('[data-test="company-name"]');
    expect(companyName).toBe('Draft LSP Company');
  });

  test('should show different document requirements for LSP', async ({ page }) => {
    await authPage.signIn(customerAccount.email, customerAccount.password);
    await upgradePage.navigateToUpgrade('account');

    // Select LSP role
    await upgradePage.selectDesiredRole('lsp');

    // Get required documents
    const documents = await upgradePage.getRequiredDocuments();

    // LSP should require specific documents
    expect(documents).toContain('Freight Forwarding License');
    expect(documents).toContain('NVOCC License (if applicable)');
    expect(documents).toContain('ISO Certifications (if any)');
  });

  test('should prevent duplicate applications', async ({ page }) => {
    // Assume user already has a pending application
    await authPage.signIn(customerAccount.email, customerAccount.password);
    
    // Try to access upgrade page
    await page.goto('/home/account/upgrade');

    // Should redirect or show message about existing application
    const existingAppMessage = await page.getByText(/already have a pending application/i).isVisible();
    expect(existingAppMessage).toBe(true);
  });

  test('should track application progress', async ({ page }) => {
    await authPage.signIn(customerAccount.email, customerAccount.password);
    await upgradePage.navigateToUpgrade('account');

    // Initially should show 0% progress
    let progress = await upgradePage.getProgressPercentage();
    expect(progress).toBe(0);

    // Fill some fields
    await upgradePage.selectDesiredRole('shipper');
    await upgradePage.fillCompanyDetails({
      companyName: 'Progress Test Company',
      registrationNumber: 'REG-123',
      taxId: 'TAX-123',
      address: '',
      contactPerson: '',
      contactEmail: '',
      contactPhone: '',
      businessDescription: '',
    });

    // Progress should increase
    progress = await upgradePage.getProgressPercentage();
    expect(progress).toBeGreaterThan(0);
    expect(progress).toBeLessThan(100);
  });
});