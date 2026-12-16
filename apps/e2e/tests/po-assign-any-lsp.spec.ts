import { createClient } from '@supabase/supabase-js';

import { expect, test } from '@playwright/test';

import {
  PO_ASSIGNMENT_FIXTURE,
  PoAssignmentPageObject,
} from './po-assignment.po';

/**
 * "Assign ANY LSP" amendments — a shipper can assign a PO to any LSP they have a
 * relationship with, whether or not that LSP has a rate-card lane matching the
 * PO's route. Matched lanes carry a MATCHED badge; LSPs with no matching lane are
 * still assignable (the assignment is recorded with rate_card_id / lane_pair_id
 * = null).
 *
 * Uses the seeded demo PO LOV-AU-DEMO-01 (China → Australia). Seko / DP World /
 * CIMC have AU lanes (matched); Yusen Logistics has only FR/GB/US lanes, so it is
 * the reliable UNMATCHED LSP for this route regardless of which showcase seeds are
 * applied.
 *
 * Requires the app running and the local DB seeded.
 */

const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_KEY = 'PLACEHOLDER_SUPABASE_KEY';

// Yusen Logistics LSP account (no Australia lane → always unmatched for this PO).
const YUSEN_ACCOUNT_ID = 'b8000000-0000-0000-0000-000000000008';
const YUSEN_NAME = 'Yusen Logistics';

const LIST_URL = `/home/${PO_ASSIGNMENT_FIXTURE.shipperSlug}/purchase-orders`;

function poRow(page: import('@playwright/test').Page, poNumber: string) {
  return page
    .locator('[data-test="po-table-row"]')
    .filter({ has: page.getByText(poNumber, { exact: true }) });
}

/** Assert the latest assignment for the demo PO went to Yusen with NO lane/rate. */
async function expectUnmatchedAssignment() {
  const admin = createClient(LOCAL_URL, LOCAL_KEY);
  await expect(async () => {
    const { data } = await admin
      .from('po_lsp_assignments')
      .select('lsp_account_id, rate_card_id, lane_pair_id, status')
      .eq('purchase_order_id', PO_ASSIGNMENT_FIXTURE.demoPoId)
      .maybeSingle();

    expect(data?.status).toBe('pending');
    expect(data?.lsp_account_id).toBe(YUSEN_ACCOUNT_ID);
    expect(data?.rate_card_id).toBeNull();
    expect(data?.lane_pair_id).toBeNull();
  }).toPass({ timeout: 20_000 });
}

test.describe.serial('Assign ANY LSP (matched + unmatched)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test.beforeEach(async () => {
    await PoAssignmentPageObject.resetAssignmentState();
  });
  test.afterAll(async () => {
    await PoAssignmentPageObject.resetAssignmentState();
  });

  test('single-PO page lists matched + unmatched LSPs and assigns an unmatched one', async ({
    page,
  }) => {
    const po = new PoAssignmentPageObject(page);
    await po.signIn(PO_ASSIGNMENT_FIXTURE.shipper);
    await po.gotoAssignVendor();

    // Matched vendors render with the MATCHED badge.
    const firstGroup = po.vendorGroups().first();
    await expect(firstGroup).toBeVisible({ timeout: 30_000 });
    await expect(firstGroup).toContainText('Matched');

    // Yusen has no AU lane → it appears in the "Other LSPs" (assignable) section.
    const otherLsps = page.locator('[data-test="other-lsps-card"]');
    await expect(otherLsps).toBeVisible();
    const yusenRow = otherLsps
      .locator('[data-test="unmatched-lsp-row"]')
      .filter({ hasText: YUSEN_NAME });
    await expect(yusenRow).toBeVisible();
    await expect(yusenRow).toContainText('No rate for this route');

    // Assign the unmatched LSP — no lane is chosen.
    await yusenRow.locator('[data-test="unmatched-lsp-assign"]').click();

    await page.waitForURL(
      new RegExp(`/purchase-orders/${PO_ASSIGNMENT_FIXTURE.demoPoId}$`),
      { timeout: 30_000 },
    );
    await expect(po.statusBadge()).toContainText('Awaiting LSP');

    await expectUnmatchedAssignment();
  });

  test('list vendors cell lists all LSPs and assigns an unmatched one', async ({
    page,
  }) => {
    const po = new PoAssignmentPageObject(page);
    await po.signIn(PO_ASSIGNMENT_FIXTURE.shipper);
    await page.goto(LIST_URL);
    await expect(page.locator('[data-test="po-table"]')).toHaveCount(1, {
      timeout: 30_000,
    });

    const row = poRow(page, PO_ASSIGNMENT_FIXTURE.poNumber);
    const trigger = row.locator('[data-test="po-vendors-cell-trigger"]');
    // Cell summarises every LSP, with a matched count.
    await expect(trigger).toContainText('LSP');
    await expect(trigger).toContainText('matched');

    await trigger.click();

    const drawer = page.locator('[data-test="vendor-comparison-drawer"]');
    await expect(drawer).toBeVisible();

    const yusenRow = drawer
      .locator('[data-test="unmatched-lsp-row"]')
      .filter({ hasText: YUSEN_NAME });
    await expect(yusenRow).toBeVisible();
    await yusenRow.locator('[data-test="unmatched-lsp-assign"]').click();

    // The row reflects the new pending assignment to Yusen.
    await expect(row).toContainText('Awaiting LSP', { timeout: 30_000 });
    await expect(row).toContainText(YUSEN_NAME);

    await expectUnmatchedAssignment();
  });
});
