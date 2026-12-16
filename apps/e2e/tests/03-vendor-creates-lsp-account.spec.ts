import { test, expect } from '@playwright/test';
import { TestHelpers, TEST_ACCOUNTS } from './utils/test-helpers';
import { MailpitHelper } from './utils/mailpit';
import path from 'path';

test.describe('Vendor Creates LSP Account and Gets Approved', () => {
  let helpers: TestHelpers;
  let mailpit: MailpitHelper;

  test.beforeEach(async ({ page }) => {
    helpers = new TestHelpers(page);
    mailpit = new MailpitHelper(page);
  });

  test('Vendor upgrades to LSP account with pricing tier', async ({ page }) => {
    // Step 1: Login as vendor
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.vendor.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.vendor.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Step 2: Navigate to upgrade page
    await page.click('[data-test="account-menu"]');
    await page.click('[data-test="upgrade-account"]');
    
    // Should see upgrade options
    await expect(page.getByText('Upgrade Your Account')).toBeVisible();
    await expect(page.getByText('Become a Logistics Service Provider')).toBeVisible();
    
    // Step 3: Select LSP upgrade
    await page.click('[data-test="upgrade-to-lsp"]');
    
    // Fill LSP application form
    await helpers.fillFormField('Company Legal Name', 'Toll Group Pty Ltd');
    await helpers.fillFormField('Registration Number', 'ACN 006 246 882');
    await helpers.fillFormField('Tax Registration', 'ABN 40 006 246 882');
    
    // Business details
    await helpers.fillFormField('Headquarters Address', 'Level 7, 380 St Kilda Road, Melbourne VIC 3004, Australia');
    await helpers.fillFormField('Primary Contact', 'John Smith');
    await helpers.fillFormField('Contact Email', 'john.smith@toll.com.au');
    await helpers.fillFormField('Contact Phone', '+61 3 9694 2888');
    
    // Business description
    await page.fill(
      'textarea[name="businessDescription"]',
      `Toll Group is a leading provider of integrated logistics services in the Asia-Pacific region. 
      With over 130 years of experience, we offer comprehensive freight forwarding, contract logistics, 
      and express services across road, sea, air, and rail. Our network spans 50 countries with 
      over 40,000 employees delivering innovative supply chain solutions.`
    );
    
    // Select services offered
    await page.check('[data-test="service-ocean-freight"]');
    await page.check('[data-test="service-air-freight"]');
    await page.check('[data-test="service-road-transport"]');
    await page.check('[data-test="service-warehousing"]');
    await page.check('[data-test="service-customs-clearance"]');
    await page.check('[data-test="service-project-cargo"]');
    
    // Coverage areas
    await page.click('[data-test="add-coverage-area"]');
    await helpers.selectOption('Region', 'Asia Pacific');
    await page.click('[data-test="add-coverage-area"]');
    await helpers.selectOption('Region', 'Europe');
    await page.click('[data-test="add-coverage-area"]');
    await helpers.selectOption('Region', 'Americas');
    
    // Step 4: Select pricing tier
    await page.click('[data-test="select-pricing-plan"]');
    
    // View available LSP pricing tiers
    await expect(page.getByText('LSP Professional')).toBeVisible();
    await expect(page.getByText('LSP Enterprise')).toBeVisible();
    
    // Select Professional tier
    const professionalTier = page.locator('[data-test="pricing-tier-lsp-professional"]');
    await expect(professionalTier.getByText('$499/month')).toBeVisible();
    await expect(professionalTier.getByText('Up to 1000 shipments/month')).toBeVisible();
    await expect(professionalTier.getByText('5 team members')).toBeVisible();
    await expect(professionalTier.getByText('API access')).toBeVisible();
    
    await professionalTier.click();
    await page.click('[data-test="confirm-tier-selection"]');
    
    // Step 5: Upload required documents
    const documentsPath = path.join(__dirname, 'fixtures');
    
    await helpers.uploadKYCDocuments([
      { type: 'Business Registration Certificate', path: path.join(documentsPath, 'test-document.pdf') },
      { type: 'Tax Registration Document', path: path.join(documentsPath, 'test-document.pdf') },
      { type: 'Freight Forwarding License', path: path.join(documentsPath, 'test-document.pdf') },
      { type: 'Insurance Certificate', path: path.join(documentsPath, 'test-document.pdf') },
      { type: 'Financial Statements', path: path.join(documentsPath, 'test-document.pdf') },
    ]);
    
    // Additional certifications
    await page.click('[data-test="add-certification"]');
    await helpers.fillFormField('Certification Name', 'ISO 9001:2015');
    await helpers.fillFormField('Issuing Body', 'Bureau Veritas');
    await helpers.fillFormField('Valid Until', '2025-12-31');
    await page.setInputFiles('[data-test="certification-file"]', path.join(documentsPath, 'test-document.pdf'));
    
    // Step 6: Review and submit application
    await page.click('[data-test="review-application"]');
    
    // Review summary
    await expect(page.getByText('Application Summary')).toBeVisible();
    await expect(page.getByText('Toll Group Pty Ltd')).toBeVisible();
    await expect(page.getByText('LSP Professional - $499/month')).toBeVisible();
    await expect(page.getByText('5 documents uploaded')).toBeVisible();
    
    // Submit application
    await page.click('[data-test="submit-lsp-application"]');
    
    // Confirm submission
    await page.check('[data-test="confirm-accuracy"]');
    await page.click('[data-test="confirm-submit"]');
    
    await helpers.waitForToast('LSP application submitted successfully');
    
    // Should see pending status
    await expect(page.getByText('Application Status: Pending Review')).toBeVisible();
    
    // Email notification to admin
    const adminNotification = await mailpit.getLatestEmail(
      TEST_ACCOUNTS.superAdmin.email,
      'New LSP Application'
    );
    
    expect(adminNotification).toBeTruthy();
    expect(adminNotification.body).toContain('Toll Group');
  });

  // TRZ-528: the review screen's selectors are not on either admin screen any more. Marked fixme until the spec is
  // rewritten against admin/account-applications (code-owner review on #667).
  test.fixme('Super admin reviews and approves LSP application', async ({ page }) => {
    // Login as super admin
    await helpers.loginWithTOTP(TEST_ACCOUNTS.superAdmin.email, TEST_ACCOUNTS.superAdmin.password);
    
    // Navigate to pending applications
    await page.goto('/admin/account-applications');
    await page.click('[data-test="filter-lsp-applications"]');
    
    // Find Toll Group application
    const application = page.locator('[data-test="application-row"]', {
      hasText: 'Toll Group'
    });
    
    await expect(application).toBeVisible();
    await expect(application.getByText('Pending Review')).toBeVisible();
    
    // Click to review
    await application.getByRole('button', { name: 'Review' }).click();
    
    // Review application details
    await expect(page.getByText('LSP Application Review')).toBeVisible();
    
    // Check company details
    await expect(page.getByText('Toll Group Pty Ltd')).toBeVisible();
    await expect(page.getByText('ACN 006 246 882')).toBeVisible();
    
    // Review documents
    await page.click('[data-test="documents-tab"]');
    const documents = ['Business Registration', 'Tax Registration', 'Freight Forwarding License'];
    
    for (const doc of documents) {
      const docRow = page.locator('[data-test="document-row"]', { hasText: doc });
      await expect(docRow).toBeVisible();
      
      // Click to view document
      await docRow.getByRole('button', { name: 'View' }).click();
      await page.waitForTimeout(1000); // Wait for modal
      await page.click('[data-test="close-document-viewer"]');
    }
    
    // Check pricing tier selection
    await page.click('[data-test="billing-tab"]');
    await expect(page.getByText('LSP Professional')).toBeVisible();
    await expect(page.getByText('$499/month')).toBeVisible();
    
    // Add approval notes
    await page.click('[data-test="approval-tab"]');
    await page.fill(
      'textarea[name="approvalNotes"]',
      'Application reviewed and approved. Toll Group meets all requirements for LSP status. Strong financial position and established operations.'
    );
    
    // Approve application
    await page.click('[data-test="approve-application"]');
    
    // Confirm approval
    await page.fill('[data-test="confirm-input"]', 'APPROVE');
    await page.click('[data-test="confirm-approve"]');
    
    await helpers.waitForToast('LSP application approved');
    
    // Verify email sent to vendor
    const approvalEmail = await mailpit.waitForEmail(
      TEST_ACCOUNTS.vendor.email,
      'LSP Application Approved'
    );
    
    expect(approvalEmail).toBeTruthy();
    expect(approvalEmail.body).toContain('Congratulations');
    expect(approvalEmail.body).toContain('LSP account is now active');
  });

  test('Vendor can now access LSP features', async ({ page }) => {
    // Login as vendor (now LSP)
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.vendor.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.vendor.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Should see LSP dashboard
    await expect(page.getByText('LSP Dashboard')).toBeVisible();
    
    // Verify LSP features are available
    const navigation = page.locator('[data-test="main-navigation"]');
    
    // New LSP menu items
    await expect(navigation.getByText('Customers')).toBeVisible();
    await expect(navigation.getByText('Subcontractors')).toBeVisible();
    await expect(navigation.getByText('Network')).toBeVisible();
    
    // Check customer management
    await page.click('[data-test="nav-customers"]');
    await expect(page).toHaveURL(/\/customers/);
    await expect(page.getByText('Customer Management')).toBeVisible();
    await expect(page.getByText('Invite Customer')).toBeVisible();
    
    // Check subcontractor management
    await page.click('[data-test="nav-subcontractors"]');
    await expect(page).toHaveURL(/\/subcontractors/);
    await expect(page.getByText('Subcontractor Network')).toBeVisible();
    await expect(page.getByText('Invite Subcontractor')).toBeVisible();
    
    // Check billing shows LSP plan
    await page.goto(`/home/${TEST_ACCOUNTS.vendor.accountName.toLowerCase().replace(' ', '-')}/billing`);
    await expect(page.getByText('LSP Professional')).toBeVisible();
    await expect(page.getByText('$499/month')).toBeVisible();
    await expect(page.getByText('Usage This Month')).toBeVisible();
    
    // Verify vendor relationship is maintained
    await page.goto(`/home/${TEST_ACCOUNTS.vendor.accountName.toLowerCase().replace(' ', '-')}/settings`);
    await page.click('[data-test="relationships-tab"]');
    
    await expect(page.getByText('Vendor Relationships')).toBeVisible();
    await expect(page.getByText(TEST_ACCOUNTS.shipper.accountName)).toBeVisible();
    await expect(page.getByText('Active Vendor')).toBeVisible();
    
    // Take screenshot of LSP dashboard
    await page.goto(`/home/${TEST_ACCOUNTS.vendor.accountName.toLowerCase().replace(' ', '-')}`);
    await helpers.takeScreenshot('lsp-dashboard-activated');
  });
});