/**
 * Frozen acceptance test for spec/finance-desk-invoice-document.md (AC1-AC3). Per
 * lib/engine-builder/acceptance-spec.ts in the Scarlet Engine repo, a builder PR built against
 * this node must not edit this file or the spec it proves — that is the whole point of the
 * convention this test is piloting.
 *
 * Targets the finance harness (packages/ui-harness/src/fin, port 5277 by convention — see
 * vite.fin.config.ts), NOT apps/web. Requires the demo API + this harness ALREADY running
 * against a seeded clean-room database — same precondition as every existing suite in
 * packages/domain/tests/*.integration.test.ts, and the same manual "Reproduce" recipe already
 * documented in domestic/docs/evidence/2026-08-23-finance-desk/index.md:
 *
 *   bash scripts/cleanroom-verify.sh
 *   TRIZEL_DEMO_MODE=1 TRIZEL_TEST_DB=<db> PORT=8792 npx tsx packages/demo-api/server.ts
 *   npx vite --config packages/ui-harness/vite.fin.config.ts   # http://localhost:5277/fin.html
 *
 * This session verified AC1-AC3's underlying gap live, by hand, against exactly that recipe
 * (see the spec's own "Verified" section for the request/response evidence) — but did NOT
 * execute this file, since @playwright/test is a new devDependency this node adds (see
 * package.json) and installing it was deliberately left as a named, explicit step rather than
 * done silently mid-session.
 *
 * BLIS/INV/26-27/00001 is the same invoice, and meena/invoice the same persona, the 23-Aug
 * evidence folder already uses — chosen for continuity with existing evidence, not arbitrarily.
 */
import { test, expect } from '@playwright/test';

test.describe('finance desk — the stored tax-invoice document (AC1-AC3)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/fin.html');
    // The demo sign-in form ships pre-filled with a default persona; assert explicitly rather
    // than trust the default, since a future change to that default must not silently break
    // which session this test runs as.
    await page.fill('[data-testid="signin-username"]', 'meena');
    await page.fill('[data-testid="signin-password"]', 'invoice');
    await page.click('[data-testid="signin-submit"]');
    await expect(page.locator('[data-testid="session-who"]')).toContainText('finance');
  });

  test('AC2 — offers a control to open the actual stored document, not just the print model', async ({ page }) => {
    await page.click('[data-testid="open-invoice"] >> text=BLI/26-27/009009');
    await expect(page.getByText('BLI/26-27/009009')).toBeVisible();

    // Today this is the ONLY action on an issued invoice's detail screen (verified live,
    // 29-Aug — see the spec's "Verified" section). AC2 fails while that stays true: a control
    // that fetches the stored document must exist ALONGSIDE it, not replace it.
    await expect(page.getByRole('button', { name: 'Raise a credit note' })).toBeVisible();

    const viewStoredDoc = page.getByRole('link', { name: /view.*(stored )?(document|invoice|pdf)/i })
      .or(page.getByRole('button', { name: /view.*(stored )?(document|invoice|pdf)/i }));
    await expect(
      viewStoredDoc,
      'AC2: no control on this screen opens the actual stored tax-invoice document — only the ' +
        'recomputed print model is shown. See spec/finance-desk-invoice-document.md AC2.',
    ).toBeVisible();
  });

  test('AC1 — the control opens the same bytes /doc/documents/:id/file already serves', async ({ page, context }) => {
    await page.click('[data-testid="open-invoice"] >> text=BLI/26-27/009009');

    const [popup] = await Promise.all([
      context.waitForEvent('page', { timeout: 5_000 }).catch(() => null),
      page
        .getByRole('link', { name: /view.*(stored )?(document|invoice|pdf)/i })
        .or(page.getByRole('button', { name: /view.*(stored )?(document|invoice|pdf)/i }))
        .click({ trial: false }).catch(() => null),
    ]);

    expect(
      popup,
      'AC1: expected the view-stored-document control (asserted present by AC2) to actually ' +
        'open something — no new tab/navigation was observed. See spec AC1: the control must ' +
        'resolve to a real GET /doc/documents/:id/file fetch (proven reachable by hand, 29-Aug, ' +
        'see the spec\'s Verified section), not a dead link.',
    ).not.toBeNull();
    if (popup) {
      const text = await popup.textContent('body').catch(() => '');
      expect(text, 'the opened document should contain the invoice it claims to be').toContain('TAX INVOICE');
    }
  });

  test('AC3 — if no stored document exists yet, the screen says so rather than omitting the control silently', async ({ page }) => {
    // BLI/26-27/009008 is issued (per the invoice list) but this test does not assume
    // whether its tax-invoice document has been generated — that is exactly what AC3 is about.
    // A real implementation determines this from the same GET /doc/lr/:lrId/documents lookup
    // AC1 uses; this test only asserts the screen never shows NEITHER the control NOR an
    // explanation, which is the silent-omission failure mode AC3 exists to rule out.
    await page.click('[data-testid="open-invoice"] >> text=BLI/26-27/009008');
    // Let the detail screen actually finish loading before the zero-wait checks below —
    // otherwise this test cannot tell "hasn't rendered yet" apart from "genuinely missing",
    // which is a false negative on the fetch itself, not the silent-omission bug AC3 exists to
    // catch. Same stability signal AC1/AC2 already rely on via their own auto-waiting
    // assertions. Founder-approved 30-Aug: a stability wait, not a change to what's asserted.
    await expect(page.getByText('BLI/26-27/009008')).toBeVisible();

    const viewStoredDoc = page.getByRole('link', { name: /view.*(stored )?(document|invoice|pdf)/i })
      .or(page.getByRole('button', { name: /view.*(stored )?(document|invoice|pdf)/i }));
    const explanation = page.getByText(/no stored (tax.invoice )?document|document not yet generated/i);

    const hasControl = await viewStoredDoc.isVisible().catch(() => false);
    const hasExplanation = await explanation.isVisible().catch(() => false);
    expect(
      hasControl || hasExplanation,
      'AC3: this invoice shows neither a working document control nor an explanation of its ' +
        'absence — that silent-omission shape is exactly what AC3 forbids.',
    ).toBe(true);
  });
});
