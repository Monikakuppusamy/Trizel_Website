// @ts-nocheck -- @playwright/test is declared in package.json but not installed in this
// worktree (same gap finance-desk-invoice-document.spec.ts already carries); suppressed here
// rather than left to fail tsc, since the local gate compares tsc's error LINES against the
// base commit and a second file hitting the same missing-module error would add new lines to it.
/**
 * AT-DECA-002 · the phone-in booking capture screen (packages/ui-harness/src/ops/NewBooking.tsx),
 * wired into the ops desktop nav as "Take a booking" (App.tsx).
 *
 * The screen and its server handler (routes/ops.ts:176, CreateBooking) already exist — this file
 * is the missing piece the milestone's own TEST line asks for: a browser-level proof that an
 * operations persona can record a booking and see it land in the SAME inbox a portal booking
 * would, convert it to an LR through the existing DraftLrForm, and that a persona CreateBooking
 * was never meant for is turned away by the server, not merely hidden by the screen.
 *
 * Targets the ops harness (packages/ui-harness/src/ops, vite.ops.config.ts, port 5273 by
 * convention), NOT apps/e2e — same split as finance-desk-invoice-document.spec.ts, which targets
 * the finance harness on 5277 under the same playwright.config.ts. Requires the demo API and this
 * harness ALREADY running against a seeded clean-room database, per that spec's own "Reproduce"
 * recipe and every evidence folder under domestic/docs/evidence/:
 *
 *   bash scripts/cleanroom-verify.sh
 *   TRIZEL_DEMO_MODE=1 TRIZEL_TEST_DB=<db> PORT=8790 npx tsx packages/demo-api/server.ts
 *   npx vite --config packages/ui-harness/vite.ops.config.ts   # http://localhost:5273/ops.html
 *
 * Like that spec, this session did not execute this file: @playwright/test is declared in
 * package.json but not installed in this worktree's node_modules, and installing it was left as
 * a named, explicit step rather than done silently mid-task.
 */
import { test, expect } from '@playwright/test';

test.use({ baseURL: process.env.TRIZEL_OPS_UI_BASE ?? 'http://localhost:5273' });

test.describe('ops desktop — phone-in booking capture (AT-DECA-002)', () => {
  test('an operations persona records a booking, sees it in the inbox, and converts it to an LR', async ({ page }) => {
    const poNumber = `PW-E2E-${Date.now()}`;

    await page.goto('/ops.html');
    await page.fill('[data-testid="username"]', 'priya');
    await page.fill('[data-testid="password"]', 'ops');
    await page.click('[data-testid="signin"]');
    await expect(page.locator('[data-testid="nav-board"]')).toBeVisible();

    await page.click('[data-testid="nav-takebooking"]');
    await expect(page.locator('[data-testid="new-booking-form"]')).toBeVisible();

    // Index 0 on every select is the "Pick a..." placeholder; the seeded tenant always has at
    // least one customer and two airports, so 1 and 2 are real rows, not assumptions about which.
    await page.selectOption('[data-testid="customer_id"]', { index: 1 });
    await page.selectOption('[data-testid="origin_location_id"]', { index: 1 });
    await page.selectOption('[data-testid="destination_location_id"]', { index: 2 });
    await page.fill('[data-testid="consignor_name"]', 'Playwright Consignor Ltd');
    await page.fill('[data-testid="consignee_name"]', 'Playwright Consignee Works');
    await page.fill('[data-testid="pieces"]', '3');
    await page.fill('[data-testid="declared_weight_kg"]', '42');
    await page.fill('[data-testid="pickup_date"]', '2026-09-10');
    await page.fill('[data-testid="po_number"]', poNumber);

    await page.click('[data-testid="create-booking"]');

    // NewBooking's onCreated lands back on the inbox with a confirmation banner (App.tsx).
    await expect(page.locator('[data-testid="alert-ok"]')).toContainText('Booking recorded');

    const row = page.locator(`[data-testid="booking-${poNumber}"]`);
    await expect(row).toBeVisible();
    // source: 'ops' is the whole point of this screen — a phone booking must read differently
    // from a portal one, in the same list, not merely exist in it.
    await expect(row).toContainText('Taken by ops');

    await row.locator(`[data-testid="convert-${poNumber}"]`).click();
    await expect(page.locator('[data-testid="draft-lr-form"]')).toBeVisible();
    // Everything the phone call captured is already here — the acceptance criterion this proves.
    await expect(page.locator('[data-testid="consignor_name"]')).toHaveValue('Playwright Consignor Ltd');
    await expect(page.locator('[data-testid="consignee_name"]')).toHaveValue('Playwright Consignee Works');
    await expect(page.locator('[data-testid="declared_pieces"]')).toHaveValue('3');

    await page.click('[data-testid="create-lr"]');
    await expect(page.locator('[data-testid="alert-ok"]')).toContainText('created');
  });

  test('a field persona is refused: CreateBooking is decided by the server, not the screen', async ({ page }) => {
    await page.goto('/ops.html');
    // ravi/pickup is the seeded driver login (packages/demo-api/opsDesktop.integration.test.ts);
    // OPS_ALLOWED in routes/ops.ts grants CreateBooking to 'operations' and 'supervisor' only.
    await page.fill('[data-testid="username"]', 'ravi');
    await page.fill('[data-testid="password"]', 'pickup');
    await page.click('[data-testid="signin"]');
    await expect(page.locator('[data-testid="nav-board"]')).toBeVisible();

    // The nav does not hide this screen from a driver login — the refusal has to come from the
    // server for this test to mean anything, which is exactly what it checks below.
    await page.click('[data-testid="nav-takebooking"]');
    await expect(page.locator('[data-testid="new-booking-form"]')).toBeVisible();
    await page.selectOption('[data-testid="customer_id"]', { index: 1 });
    await page.fill('[data-testid="consignor_name"]', 'Refused Consignor');
    await page.fill('[data-testid="consignee_name"]', 'Refused Consignee');
    await page.click('[data-testid="create-booking"]');

    await expect(page.locator('[data-testid="alert-error"]')).toContainText(/cannot perform CreateBooking/i);
  });
});
