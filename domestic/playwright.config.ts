import { defineConfig } from '@playwright/test';

/**
 * Playwright for `domestic`'s own UI (packages/ui-harness) — separate from the root
 * `apps/e2e` project, which targets the platform app (apps/web) with its own auth model and
 * config. This one is new as of the finance-desk-invoice-document spec (see
 * spec/finance-desk-invoice-document.md); it exists to test packages/ui-harness screens, which
 * apps/e2e has never had any awareness of.
 *
 * Deliberately no `webServer` here: like the existing vitest integration suites in
 * packages/domain/tests (docRoutes.integration.test.ts et al.), tests target an
 * ALREADY-RUNNING demo API + harness — the same processes cleanroom-verify.sh's own
 * "Reproduce" recipe starts by hand (see any folder under domestic/docs/evidence/). Auto-starting
 * them here would fork that recipe into two places that can drift.
 */
export default defineConfig({
  testDir: './packages/ui-harness/tests',
  timeout: 30_000,
  use: {
    baseURL: process.env.TRIZEL_FIN_UI_BASE ?? 'http://localhost:5277',
    trace: 'retain-on-failure',
  },
  // The finance-desk-invoice-document spec needs a stored tax-invoice document that a fresh seed does not
  // have. That precondition is its own project, depended on by that spec's project ONLY, so every other spec
  // (npm run test:ops-ui runs just ops-booking-capture) needs neither the finance harness nor its sign-in,
  // and writes nothing. It is not a global setup for exactly that reason.
  projects: [
    { name: 'finance-document-precondition', testMatch: /finance-desk-invoice-document\.setup\.ts$/ },
    {
      name: 'finance-document',
      testMatch: /finance-desk-invoice-document\.spec\.ts$/,
      dependencies: ['finance-document-precondition'],
    },
    // everything else: the default spec/test pattern, minus the two files above
    { name: 'other', testIgnore: [/finance-desk-invoice-document\.(spec|setup)\.ts$/] },
  ],
});
