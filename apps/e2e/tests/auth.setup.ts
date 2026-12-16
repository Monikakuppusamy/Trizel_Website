import { test } from '@playwright/test';
import { join } from 'node:path';
import { cwd } from 'node:process';

import { AuthPageObject } from './authentication/auth.po';

const testAuthFile = join(cwd(), '.auth/test@trizel.ai.json');
const ownerAuthFile = join(cwd(), '.auth/owner@trizel.ai.json');
const superAdminAuthFile = join(cwd(), '.auth/super-admin@trizel.ai.json');

test('authenticate as test user', async ({ page }) => {
  const auth = new AuthPageObject(page);

  await auth.loginAsUser({
    email: 'test@trizel.ai',
  });

  await page.context().storageState({ path: testAuthFile });
});

test('authenticate as owner user', async ({ page }) => {
  const auth = new AuthPageObject(page);

  await auth.loginAsUser({
    email: 'owner@trizel.ai',
  });

  await page.context().storageState({ path: ownerAuthFile });
});

test('authenticate as super-admin user', async ({ page }) => {
  const auth = new AuthPageObject(page);

  await auth.loginAsSuperAdmin({});

  await page.context().storageState({ path: superAdminAuthFile });
});
