import { test, expect } from '@playwright/test';
import { TestHelpers, TEST_ACCOUNTS } from './utils/test-helpers';

test.describe('Verify TOTP is Working', () => {
  test('Super admin TOTP login works correctly', async ({ page }) => {
    const helpers = new TestHelpers(page);
    
    console.log('Starting TOTP login test...');
    
    // Login with TOTP
    await helpers.loginWithTOTP(TEST_ACCOUNTS.superAdmin.email, TEST_ACCOUNTS.superAdmin.password);
    
    console.log('TOTP login completed, checking redirect...');
    
    // Verify successful login - should be on home page
    await expect(page).toHaveURL('/home');
    console.log('✅ Successfully redirected to /home');
    
    // Navigate to admin
    await page.goto('/admin');
    console.log('Navigating to admin...');
    
    // Verify we can access admin
    await expect(page).toHaveURL('/admin');
    console.log('✅ Successfully accessed /admin');
    
    // Verify admin page loaded correctly
    await expect(page.getByText('Super Admin')).toBeVisible();
    console.log('✅ Admin page loaded correctly');
  });
});