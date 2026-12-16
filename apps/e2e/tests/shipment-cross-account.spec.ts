import { createClient } from '@supabase/supabase-js';

import { expect, test } from '@playwright/test';

import { PoAssignmentPageObject } from './po-assignment.po';

/**
 * Model 2 — a shipment is shared between its owner (shipper) and the LSP named
 * by its vendor_relationship_id. Verifies the LSP sees the shipper-owned
 * shipment in its OWN Shipments module, the shipper still sees it, and an
 * unrelated LSP does NOT (strict RLS party access).
 *
 * Requires the app running + local DB seeded (Lovisa b4 ↔ Seko relationship).
 */

const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_KEY = 'PLACEHOLDER_SUPABASE_KEY';

const SHIP_ID = 'cccccccc-0000-0000-0000-000000000001';
const SHIP_NUMBER = 'XACCT-DEMO-01';
const LOVISA_ACCOUNT = 'b4000000-0000-0000-0000-000000000004';
const SEKO_RELATIONSHIP = 'fa14992d-8e02-4bf7-a048-21375e0c9366';

const SHIPPER = { email: 'lovisa@trizel.ai', password: 'testingpassword' };
const SEKO = { email: 'sekologistics@trizel.ai', password: 'testingpassword' };
const DPWORLD = { email: 'dpworld@trizel.ai', password: 'testingpassword' };

const SHIPPER_SLUG = 'lovisa-corp';
const SEKO_SLUG = 'seko-logistics';
const DPWORLD_SLUG = 'dp-world';

async function admin() {
  return createClient(LOCAL_URL, LOCAL_KEY);
}

async function reset() {
  const a = await admin();
  await a.from('po_shipment_links').delete().eq('shipment_id', SHIP_ID);
  await a.from('shipments').delete().eq('id', SHIP_ID);
}

async function seedSharedShipment() {
  const a = await admin();
  await a.from('shipments').insert({
    id: SHIP_ID,
    account_id: LOVISA_ACCOUNT, // owned by the shipper
    vendor_relationship_id: SEKO_RELATIONSHIP, // shared with Seko (LSP)
    po_number: 'XACCT-PO-01',
    shipment_number: SHIP_NUMBER,
    status: 'created',
    phase: 'origin',
    is_at_risk: false,
  });
}

test.describe.serial('Shipment cross-account party access', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test.beforeAll(async () => {
    await reset();
    await seedSharedShipment();
  });
  test.afterAll(reset);

  test('linked LSP sees the shipper-owned shipment in its own Shipments module', async ({ page }) => {
    const po = new PoAssignmentPageObject(page);
    await po.signIn(SEKO);
    await page.goto(`/home/${SEKO_SLUG}/shipments`);
    await expect(page.locator('body')).toContainText(SHIP_NUMBER, { timeout: 30_000 });

    // And can open its detail (RLS party policy allows the read).
    await page.goto(`/home/${SEKO_SLUG}/shipments/${SHIP_ID}`);
    await expect(page.locator('body')).toContainText('XACCT-PO-01', { timeout: 30_000 });
  });

  test('owning shipper still sees the shipment', async ({ page }) => {
    const po = new PoAssignmentPageObject(page);
    await po.signIn(SHIPPER);
    await page.goto(`/home/${SHIPPER_SLUG}/shipments`);
    await expect(page.locator('body')).toContainText(SHIP_NUMBER, { timeout: 30_000 });
  });

  test('unrelated LSP does NOT see the shipment', async ({ page }) => {
    const po = new PoAssignmentPageObject(page);
    await po.signIn(DPWORLD);
    await page.goto(`/home/${DPWORLD_SLUG}/shipments`);
    // Wait for the shipments page to settle, then assert the shipment is absent.
    await page.waitForLoadState('networkidle');
    await expect(page.locator('body')).not.toContainText(SHIP_NUMBER);
  });
});
