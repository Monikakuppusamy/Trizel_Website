import { expect, test } from '@playwright/test';

import {
  PO_ASSIGNMENT_FIXTURE,
  PoAssignmentPageObject,
} from './po-assignment.po';

/**
 * End-to-end: shipper assigns a Purchase Order to an LSP, the LSP accepts.
 *
 * Runs serially because the two tests share DB state (an assignment created in
 * the first test is acted on in the second). Each run starts from a clean,
 * unassigned demo PO.
 *
 * Requires the app running and the local DB seeded (incl.
 * apps/web/supabase/seeds/po-assignment-seed.sql).
 */
test.describe.serial('PO → LSP assignment', () => {
  // Start logged out — drive sign-in explicitly per role.
  test.use({ storageState: { cookies: [], origins: [] } });

  test.beforeAll(async () => {
    await PoAssignmentPageObject.resetAssignmentState();
  });

  test.afterAll(async () => {
    await PoAssignmentPageObject.resetAssignmentState();
  });

  test('shipper assigns the PO to the cheapest LSP', async ({ page }) => {
    const po = new PoAssignmentPageObject(page);

    await po.signIn(PO_ASSIGNMENT_FIXTURE.shipper);

    // The PO detail page must render cleanly when the PO has NO assignment yet
    // (regression guard for the null-assignment deref crash).
    await po.gotoPoDetail();
    // toHaveCount(1) waits for the dev-mode RSC double-render to settle to one node.
    await expect(
      page.locator('[data-test="assign-po-to-lsp-link"]'),
    ).toHaveCount(1, { timeout: 30_000 });
    await expect(page.locator('body')).toContainText('Not yet assigned to an LSP');

    await po.gotoAssignVendor();

    // Both seeded vendors should be offered, cheapest-first (Seko, then DP World).
    await expect(po.vendorGroups()).toHaveCount(2);
    await expect(page.locator('body')).toContainText('Seko Logistics');
    await expect(page.locator('body')).toContainText('DP World');

    // Assign the first (cheapest) option -> Seko Logistics.
    await page.locator('[data-test="assign-lane-option"]').first().click();

    // Redirects to the PO detail page; assignment is now pending ("Awaiting LSP").
    await page.waitForURL(
      new RegExp(`/purchase-orders/${PO_ASSIGNMENT_FIXTURE.demoPoId}$`),
      { timeout: 30_000 },
    );
    await expect(po.statusBadge()).toBeVisible();
    await expect(po.statusBadge()).toContainText('Awaiting LSP');
  });

  test('LSP sees the assigned PO and accepts it', async ({ page }) => {
    const po = new PoAssignmentPageObject(page);

    await po.signIn(PO_ASSIGNMENT_FIXTURE.lsp);
    await po.gotoAssignedPos();

    const card = po.assignedCard(PO_ASSIGNMENT_FIXTURE.poNumber);
    await expect(card).toBeVisible();
    await expect(card).toContainText('Awaiting LSP');

    await card.locator('[data-test="accept-assigned-po"]').click();

    // After accept the card reflects the new status.
    await expect(card).toContainText('Accepted', { timeout: 30_000 });

    // And a draft shipment was created + linked to the PO.
    await PoAssignmentPageObject.expectAcceptedWithShipment();
  });
});
