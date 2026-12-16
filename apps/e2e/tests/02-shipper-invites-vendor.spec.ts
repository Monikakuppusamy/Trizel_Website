import { test, expect } from '@playwright/test';
import { TestHelpers, TEST_ACCOUNTS } from './utils/test-helpers';
import { MailpitHelper } from './utils/mailpit';

test.describe('Shipper Invites Vendor and Rate Card Approval Flow', () => {
  let helpers: TestHelpers;
  let mailpit: MailpitHelper;

  test.beforeEach(async ({ page }) => {
    helpers = new TestHelpers(page);
    mailpit = new MailpitHelper(page);
  });

  test('Shipper invites vendor and vendor accepts invitation', async ({ page }) => {
    // Step 1: Login as shipper
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.shipper.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.shipper.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Navigate to vendors
    await page.click('[data-test="nav-vendors"]');
    await expect(page).toHaveURL(/\/vendors/);

    // Step 2: Invite vendor
    await page.click('[data-test="invite-vendor-button"]');
    
    // Fill vendor invitation form
    await helpers.fillFormField('Company Name', TEST_ACCOUNTS.vendor.accountName);
    await helpers.fillFormField('Contact Email', TEST_ACCOUNTS.vendor.email);
    await helpers.fillFormField('Contact Person', 'Toll Admin');
    await helpers.fillFormField('Contact Phone', '+61-2-9876-5432');
    
    // Select vendor type
    await helpers.selectOption('Vendor Type', 'freight_forwarder');
    
    // Add services
    await page.click('[data-test="add-service"]');
    await page.click('[data-test="service-ocean-freight"]');
    await page.click('[data-test="service-air-freight"]');
    await page.click('[data-test="service-customs-clearance"]');
    
    // Add personal message
    await page.fill(
      'textarea[name="personalMessage"]',
      'We look forward to partnering with Toll Group for our logistics needs.'
    );
    
    // Send invitation
    await page.click('[data-test="send-invitation"]');
    await helpers.waitForToast('Vendor invitation sent successfully');

    // Step 3: Verify email sent to vendor
    const vendorEmail = await mailpit.waitForEmail(
      TEST_ACCOUNTS.vendor.email,
      'Vendor Invitation'
    );
    
    expect(vendorEmail).toBeTruthy();
    expect(vendorEmail.body).toContain(TEST_ACCOUNTS.shipper.accountName);
    expect(vendorEmail.body).toContain('freight forwarding services');
    
    // Step 4: Vendor accepts invitation
    const inviteLink = mailpit.extractLink(vendorEmail.html || vendorEmail.body, 'Accept Invitation');
    await page.goto(inviteLink!);
    
    // Should see vendor onboarding
    await expect(page.getByText('Join as Vendor')).toBeVisible();
    await expect(page.getByText(TEST_ACCOUNTS.shipper.accountName)).toBeVisible();
    
    // Create vendor account
    await helpers.fillFormField('Password', TEST_ACCOUNTS.vendor.password);
    await helpers.fillFormField('Confirm Password', TEST_ACCOUNTS.vendor.password);
    
    // Fill company details
    await helpers.fillFormField('Registration Number', 'ACN-123-456-789');
    await helpers.fillFormField('Tax ID', 'ABN-12-345-678-901');
    await helpers.fillFormField('Business Address', '1 Toll Way, Melbourne, VIC 3000, Australia');
    
    await page.check('[data-test="accept-terms"]');
    await page.click('[data-test="create-vendor-account"]');
    
    // Should redirect to vendor dashboard
    await page.waitForURL(/\/home/);
    await expect(page.getByText('Vendor Dashboard')).toBeVisible();
    
    // Verify vendor is linked to shipper
    await expect(page.getByText(`Vendor for ${TEST_ACCOUNTS.shipper.accountName}`)).toBeVisible();
  });

  test('Vendor creates rate card and submits for approval', async ({ page }) => {
    // Login as vendor
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.vendor.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.vendor.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Navigate to rate cards
    await page.click('[data-test="nav-rate-cards"]');
    
    // Create new rate card
    await page.click('[data-test="create-rate-card"]');
    
    // Fill rate card details
    await helpers.fillFormField('Rate Card Name', 'Toll Ocean Freight Rates Q1 2024');
    await helpers.fillFormField('Effective From', '2024-01-01');
    await helpers.fillFormField('Effective To', '2024-03-31');
    
    // Select trade lane
    await helpers.selectOption('Origin Port', 'AUMEL'); // Melbourne
    await helpers.selectOption('Destination Port', 'INMAA'); // Chennai
    
    // Equipment type
    await helpers.selectOption('Equipment Type', '20GP');
    
    // Add charges
    await page.click('[data-test="add-charge"]');
    await helpers.selectOption('Charge Code', 'OCEAN-FREIGHT');
    await helpers.fillFormField('Rate', '1500');
    await helpers.selectOption('Currency', 'USD');
    await helpers.selectOption('Unit', 'container');
    
    // Add another charge
    await page.click('[data-test="add-charge"]');
    await helpers.selectOption('Charge Code', 'DOC-FEE');
    await helpers.fillFormField('Rate', '50');
    await helpers.selectOption('Currency', 'USD');
    await helpers.selectOption('Unit', 'shipment');
    
    // Add notes
    await page.fill(
      'textarea[name="notes"]',
      'Standard ocean freight rates for 20GP containers from Melbourne to Chennai.'
    );
    
    // Submit for approval
    await page.click('[data-test="submit-for-approval"]');
    
    // Confirm submission
    await page.click('[data-test="confirm-submit"]');
    
    await helpers.waitForToast('Rate card submitted for approval');
    
    // Verify status
    await expect(page.getByText('Pending Approval')).toBeVisible();
    
    // Take screenshot
    await helpers.takeScreenshot('vendor-rate-card-submitted');
  });

  test('Shipper reviews and approves vendor rate card', async ({ page }) => {
    // Login as shipper
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.shipper.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.shipper.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Navigate to rate card approvals
    await page.click('[data-test="nav-rate-cards"]');
    await page.click('[data-test="pending-approvals-tab"]');
    
    // Find the submitted rate card
    const rateCard = page.locator('[data-test="rate-card-row"]', {
      hasText: 'Toll Ocean Freight Rates Q1 2024'
    });
    
    await expect(rateCard).toBeVisible();
    await expect(rateCard.getByText('Pending')).toBeVisible();
    
    // Click to review
    await rateCard.click();
    
    // Review details
    await expect(page.getByText('Rate Card Details')).toBeVisible();
    await expect(page.getByText('AUMEL → INMAA')).toBeVisible();
    await expect(page.getByText('$1,500 per container')).toBeVisible();
    await expect(page.getByText('$50 per shipment')).toBeVisible();
    
    // Add approval comment
    await page.fill(
      'textarea[name="approvalComment"]',
      'Rates approved. Competitive pricing for this trade lane.'
    );
    
    // Approve
    await page.click('[data-test="approve-rate-card"]');
    
    // Confirm approval
    await page.click('[data-test="confirm-approval"]');
    
    await helpers.waitForToast('Rate card approved successfully');
    
    // Verify notification sent to vendor
    const approvalEmail = await mailpit.getLatestEmail(
      TEST_ACCOUNTS.vendor.email,
      'Rate Card Approved'
    );
    
    expect(approvalEmail).toBeTruthy();
    expect(approvalEmail.body).toContain('approved');
    expect(approvalEmail.body).toContain('Toll Ocean Freight Rates Q1 2024');
  });

  test('Vendor can view approved rate cards and analytics', async ({ page }) => {
    // Login as vendor
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.vendor.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.vendor.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Navigate to rate cards
    await page.click('[data-test="nav-rate-cards"]');
    
    // Switch to approved tab
    await page.click('[data-test="approved-tab"]');
    
    // Verify approved rate card
    const approvedCard = page.locator('[data-test="rate-card-row"]', {
      hasText: 'Toll Ocean Freight Rates Q1 2024'
    });
    
    await expect(approvedCard).toBeVisible();
    await expect(approvedCard.getByText('Approved')).toBeVisible();
    
    // View analytics
    await page.click('[data-test="nav-analytics"]');
    
    // Should see vendor analytics dashboard
    await expect(page.getByText('Vendor Performance')).toBeVisible();
    await expect(page.getByText('Active Rate Cards')).toBeVisible();
    await expect(page.getByText('1')).toBeVisible(); // One approved rate card
    
    // Check rate card usage (will be 0 initially)
    await expect(page.getByText('Rate Card Usage')).toBeVisible();
    await expect(page.getByText('0 bookings')).toBeVisible();
  });

  test('Shipper can manage vendor relationship', async ({ page }) => {
    // Login as shipper
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.shipper.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.shipper.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Navigate to vendors
    await page.click('[data-test="nav-vendors"]');
    
    // Find vendor in list
    const vendorRow = page.locator('[data-test="vendor-row"]', {
      hasText: TEST_ACCOUNTS.vendor.accountName
    });
    
    await expect(vendorRow).toBeVisible();
    await expect(vendorRow.getByText('Active')).toBeVisible();
    
    // Click manage
    await vendorRow.getByRole('button', { name: 'Manage' }).click();
    
    // View vendor profile
    await expect(page.getByText('Vendor Profile')).toBeVisible();
    await expect(page.getByText(TEST_ACCOUNTS.vendor.accountName)).toBeVisible();
    
    // Check vendor metrics
    await expect(page.getByText('Performance Metrics')).toBeVisible();
    await expect(page.getByText('Active Rate Cards: 1')).toBeVisible();
    await expect(page.getByText('On-time Performance: N/A')).toBeVisible();
    
    // Update vendor settings
    await page.click('[data-test="vendor-settings-tab"]');
    
    // Update payment terms
    await helpers.selectOption('Payment Terms', 'net30');
    
    // Update credit limit
    await helpers.fillFormField('Credit Limit', '50000');
    
    // Save changes
    await page.click('[data-test="save-vendor-settings"]');
    await helpers.waitForToast('Vendor settings updated');
  });
});