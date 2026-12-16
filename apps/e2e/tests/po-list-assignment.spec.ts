import { createClient } from '@supabase/supabase-js';

import { expect, test } from '@playwright/test';

import {
  PO_ASSIGNMENT_FIXTURE,
  PoAssignmentPageObject,
} from './po-assignment.po';

/**
 * Assignment from the Purchase Orders LIST page:
 *  - per-row "Vendors" drawer assign
 *  - bulk-assign two same-route POs to one LSP
 *
 * Requires the app running and the local DB seeded (po-assignment-seed.sql,
 * which now includes LOV-AU-DEMO-01 and LOV-AU-DEMO-02 on the China->Australia route).
 */

const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_KEY = 'PLACEHOLDER_SUPABASE_KEY';

const PO2_ID = '0a551611-1111-1111-1111-000000000002';
const UK_PO_ID = '0a551611-1111-1111-1111-000000000003'; // different route (China->UK)
const PO_IDS = [PO_ASSIGNMENT_FIXTURE.demoPoId, PO2_ID];
const ALL_PO_IDS = [...PO_IDS, UK_PO_ID];
const PO_NUMBERS = ['LOV-AU-DEMO-01', 'LOV-AU-DEMO-02'];

async function reset() {
  const admin = createClient(LOCAL_URL, LOCAL_KEY);
  await admin.from('po_shipment_links').delete().in('purchase_order_id', ALL_PO_IDS);
  await admin
    .from('shipments')
    .delete()
    .eq('account_id', PO_ASSIGNMENT_FIXTURE.shipperAccountId)
    .in('po_number', PO_NUMBERS);
  await admin.from('po_lsp_assignments').delete().in('purchase_order_id', ALL_PO_IDS);
}

const LIST_URL = `/home/${PO_ASSIGNMENT_FIXTURE.shipperSlug}/purchase-orders`;

// Row matched by EXACT PO-number text (avoids substring/transient-render flakiness).
function poRow(page: import('@playwright/test').Page, poNumber: string) {
  return page
    .locator('[data-test="po-table-row"]')
    .filter({ has: page.getByText(poNumber, { exact: true }) });
}

test.describe.serial('PO list → LSP assignment', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test.beforeAll(reset);
  test.afterAll(reset);

  test('assign a single PO from the list via the vendors drawer', async ({ page }) => {
    const po = new PoAssignmentPageObject(page);
    await po.signIn(PO_ASSIGNMENT_FIXTURE.shipper);
    await page.goto(LIST_URL);
    await expect(page.locator('[data-test="po-table"]')).toHaveCount(1, { timeout: 30_000 });

    const row = poRow(page, 'LOV-AU-DEMO-01');
    await expect(row).toBeVisible();

    await row.locator('[data-test="po-vendors-cell-trigger"]').click();

    const drawer = page.locator('[data-test="vendor-comparison-drawer"]');
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('[data-test="vendor-compare-row"]')).toHaveCount(2);
    await expect(drawer).toContainText('Seko Logistics');
    await expect(drawer).toContainText('DP World');

    // Default sort is cheapest-first → first action assigns Seko.
    await drawer.locator('[data-test="vendor-compare-action"]').first().click();

    // Row now shows the status AND which LSP it was assigned to.
    await expect(row).toContainText('Awaiting LSP', { timeout: 30_000 });
    await expect(row).toContainText('Seko Logistics');
  });

  test('bulk-assign two same-route POs to one LSP', async ({ page }) => {
    await reset(); // previous test assigned PO #1 — clear so both are selectable

    const po = new PoAssignmentPageObject(page);
    await po.signIn(PO_ASSIGNMENT_FIXTURE.shipper);
    await page.goto(LIST_URL);
    await expect(page.locator('[data-test="po-table"]')).toHaveCount(1, { timeout: 30_000 });

    for (const n of PO_NUMBERS) {
      await poRow(page, n).locator('[data-test="po-row-checkbox"]').click();
    }

    const bar = page.locator('[data-test="po-bulk-assign-bar"]');
    await expect(bar).toBeVisible();
    await expect(bar).toContainText('2 POs selected');

    await bar.locator('[data-test="po-bulk-compare-btn"]').click();

    const drawer = page.locator('[data-test="vendor-comparison-drawer"]');
    await expect(drawer).toBeVisible();
    // Assign to 2 POs → cheapest (Seko) first.
    await drawer.locator('[data-test="vendor-compare-action"]').first().click();

    // Both POs should now hold a pending assignment.
    await expect(async () => {
      const admin = createClient(LOCAL_URL, LOCAL_KEY);
      const { data } = await admin
        .from('po_lsp_assignments')
        .select('purchase_order_id, status')
        .in('purchase_order_id', PO_IDS)
        .eq('status', 'pending');
      expect(data?.length).toBe(2);
    }).toPass({ timeout: 20_000 });
  });

  test('mixed-route selection allows LSP-level bulk assign', async ({ page }) => {
    await reset(); // ensure the AU + UK demo POs are all unassigned/selectable

    const po = new PoAssignmentPageObject(page);
    await po.signIn(PO_ASSIGNMENT_FIXTURE.shipper);
    await page.goto(LIST_URL);
    await expect(page.locator('[data-test="po-table"]')).toHaveCount(1, { timeout: 30_000 });

    // One China->Australia PO and one China->UK PO (different routes).
    await poRow(page, 'LOV-AU-DEMO-01').locator('[data-test="po-row-checkbox"]').click();
    await poRow(page, 'LOV-UK-DEMO-03').locator('[data-test="po-row-checkbox"]').click();

    const bar = page.locator('[data-test="po-bulk-assign-bar"]');
    await expect(bar).toBeVisible();
    await expect(bar).toContainText('2 POs selected');

    // "Assign ANY LSP": mixed routes are now allowed — bulk assign at LSP level
    // (no per-lane comparison since cross-route rates aren't comparable).
    const compareBtn = bar.locator('[data-test="po-bulk-compare-btn"]');
    await expect(compareBtn).toBeEnabled();
    await compareBtn.click();

    const drawer = page.locator('[data-test="vendor-comparison-drawer"]');
    await expect(drawer).toBeVisible();

    // Mixed routes => LSP-level rows only. Assign all selected POs to Yusen.
    const yusenRow = drawer
      .locator('[data-test="unmatched-lsp-row"]')
      .filter({ hasText: 'Yusen Logistics' });
    await expect(yusenRow).toBeVisible();
    await yusenRow.locator('[data-test="unmatched-lsp-assign"]').click();

    // Both POs now hold a pending assignment to Yusen with no specific lane.
    await expect(async () => {
      const admin = createClient(LOCAL_URL, LOCAL_KEY);
      const { data } = await admin
        .from('po_lsp_assignments')
        .select('purchase_order_id, status, lsp_account_id, lane_pair_id')
        .in('purchase_order_id', [PO_ASSIGNMENT_FIXTURE.demoPoId, UK_PO_ID])
        .eq('status', 'pending');
      expect(data?.length).toBe(2);
      expect(
        data?.every(
          (d) => d.lsp_account_id === 'b8000000-0000-0000-0000-000000000008',
        ),
      ).toBe(true);
      expect(data?.every((d) => d.lane_pair_id === null)).toBe(true);
    }).toPass({ timeout: 20_000 });
  });
});
