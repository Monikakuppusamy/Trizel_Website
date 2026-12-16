import { createClient } from '@supabase/supabase-js';

import { Page, expect } from '@playwright/test';

/**
 * Page object + helpers for the Purchase Order -> LSP assignment flow.
 *
 * Relies on the demo data seeded by
 * apps/web/supabase/seeds/po-assignment-seed.sql:
 *   - Shipper "Lovisa Corp"   (slug lovisa-corp)   owner lovisa@trizel.ai
 *   - LSP "Seko Logistics"    (slug seko-logistics) owner sekologistics@trizel.ai
 *   - PO LOV-AU-DEMO-01 (ex_china -> Australia) with two approved vendor lanes
 *     (Seko = cheapest/fastest, DP World = pricier/slower).
 *
 * These seeded users have no MFA enrolled, so sign-in is plain email+password.
 */

const LOCAL_SUPABASE_URL = 'http://127.0.0.1:54321';
// Local-only service key (same one the auth page object uses for admin ops).
const LOCAL_SERVICE_KEY = 'PLACEHOLDER_SUPABASE_KEY';

export const PO_ASSIGNMENT_FIXTURE = {
  shipperSlug: 'lovisa-corp',
  shipperAccountId: 'b4000000-0000-0000-0000-000000000004',
  lspSlug: 'seko-logistics',
  demoPoId: '0a551611-1111-1111-1111-000000000001',
  poNumber: 'LOV-AU-DEMO-01',
  shipper: { email: 'lovisa@trizel.ai', password: 'testingpassword' },
  lsp: { email: 'sekologistics@trizel.ai', password: 'testingpassword' },
};

export class PoAssignmentPageObject {
  constructor(private readonly page: Page) {}

  async signIn(params: { email: string; password: string }) {
    await this.page.goto('/auth/sign-in');
    await this.page.waitForSelector('input[name="email"]');
    await this.page.fill('input[name="email"]', params.email);
    await this.page.fill('input[name="password"]', params.password);
    await this.page.click('button[type="submit"]');
    // Seeded users have no MFA -> straight to an authenticated /home route.
    await this.page.waitForURL(/\/home/, { timeout: 30_000 });
  }

  gotoAssignVendor() {
    return this.page.goto(
      `/home/${PO_ASSIGNMENT_FIXTURE.shipperSlug}/purchase-orders/${PO_ASSIGNMENT_FIXTURE.demoPoId}/assign-vendor`,
    );
  }

  gotoPoDetail() {
    return this.page.goto(
      `/home/${PO_ASSIGNMENT_FIXTURE.shipperSlug}/purchase-orders/${PO_ASSIGNMENT_FIXTURE.demoPoId}`,
    );
  }

  gotoAssignedPos() {
    return this.page.goto(`/home/${PO_ASSIGNMENT_FIXTURE.lspSlug}/assigned-pos`);
  }

  vendorGroups() {
    return this.page.locator('[data-test="vendor-match-group"]');
  }

  statusBadge() {
    return this.page.locator('[data-test="po-assignment-status-badge"]');
  }

  assignedCard(poNumber: string) {
    return this.page
      .locator('[data-test="assigned-po-card"]')
      .filter({ hasText: poNumber });
  }

  /**
   * Reset the demo PO back to "unassigned" so the flow can be re-run.
   * Deletes any assignment plus the draft shipment + link an accept may have created.
   */
  static async resetAssignmentState() {
    const admin = createClient(LOCAL_SUPABASE_URL, LOCAL_SERVICE_KEY);

    await admin
      .from('po_shipment_links')
      .delete()
      .eq('purchase_order_id', PO_ASSIGNMENT_FIXTURE.demoPoId);

    await admin
      .from('shipments')
      .delete()
      .eq('account_id', PO_ASSIGNMENT_FIXTURE.shipperAccountId)
      .eq('po_number', PO_ASSIGNMENT_FIXTURE.poNumber);

    await admin
      .from('po_lsp_assignments')
      .delete()
      .eq('purchase_order_id', PO_ASSIGNMENT_FIXTURE.demoPoId);
  }

  /** Confirms an accepted assignment + a linked draft shipment exist in the DB. */
  static async expectAcceptedWithShipment() {
    const admin = createClient(LOCAL_SUPABASE_URL, LOCAL_SERVICE_KEY);

    const { data: assignment } = await admin
      .from('po_lsp_assignments')
      .select('status')
      .eq('purchase_order_id', PO_ASSIGNMENT_FIXTURE.demoPoId)
      .maybeSingle();

    expect(assignment?.status).toBe('accepted');

    const { data: link } = await admin
      .from('po_shipment_links')
      .select('shipment_id')
      .eq('purchase_order_id', PO_ASSIGNMENT_FIXTURE.demoPoId)
      .maybeSingle();

    expect(link?.shipment_id).toBeTruthy();
  }
}
