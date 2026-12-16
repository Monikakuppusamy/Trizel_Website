import { FullConfig } from '@playwright/test';

async function globalTeardown(config: FullConfig) {
  console.log('🧹 Running E2E test teardown...');
  
  // Clean up test data if needed
  // This could include:
  // - Deleting test accounts from database
  // - Clearing test invoices
  // - Resetting rate cards
  
  console.log('✅ E2E test teardown complete!');
}

export default globalTeardown;