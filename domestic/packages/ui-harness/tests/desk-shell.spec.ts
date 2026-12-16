/**
 * The desk shell, in a browser: sign out is real, an irreversible act asks first, the raise-invoice form asks for
 * no database id, and a failed /auth/me says so with a retry.
 *
 * Like the two specs beside it this needs the demo API and the harnesses ALREADY running against a seeded database
 * (see finance-desk-invoice-document.spec.ts for the recipe). Each surface has its own address; the defaults are the
 * conventional ports and every one can be overridden:
 *
 *   TRIZEL_OPS_UI_BASE (5273)  TRIZEL_PORTAL_UI_BASE (5274)  TRIZEL_RPT_UI_BASE (5275)
 *   TRIZEL_ADMIN_UI_BASE (5276)  TRIZEL_FIN_UI_BASE (5277)
 *
 * The one test that writes (the Issue confirmation) raises ONE draft invoice through the API, proves that going
 * back leaves it a draft, and discards it again. It needs one billable LR in the seed.
 */
import { test, expect, type Page } from '@playwright/test';

const BASE = {
  ops: process.env.TRIZEL_OPS_UI_BASE ?? 'http://localhost:5273',
  portal: process.env.TRIZEL_PORTAL_UI_BASE ?? 'http://localhost:5274',
  rpt: process.env.TRIZEL_RPT_UI_BASE ?? 'http://localhost:5275',
  admin: process.env.TRIZEL_ADMIN_UI_BASE ?? 'http://localhost:5276',
  fin: process.env.TRIZEL_FIN_UI_BASE ?? 'http://localhost:5277',
};
type Surface = keyof typeof BASE;
const SEAT: Record<Surface, [string, string]> = {
  ops: ['priya', 'ops'], portal: ['coastal', 'portal'], rpt: ['ops', 'control'], admin: ['deepa', 'board'], fin: ['meena', 'invoice'],
};
const V = { 'x-contract-version': '2', 'content-type': 'application/json' };

/**
 * Signs in and returns the refresh token the server handed the tab. The login response is awaited explicitly (the
 * wait is registered BEFORE the click, so it cannot be missed), so a caller never races a listener that is still
 * parsing the body: an earlier version captured it in an un-awaited `page.on('response')` handler and about one run
 * in five asserted a millisecond before the token was set.
 */
async function signIn(page: Page, surface: Surface): Promise<string> {
  const [u, p] = SEAT[surface];
  await page.goto(`${BASE[surface]}/${surface}.html`);
  const login = page.waitForResponse((r) => new URL(r.url()).pathname === '/auth/login' && r.request().method() === 'POST');
  if (surface === 'ops' || surface === 'portal') {
    await page.fill('[data-testid="username"]', u); await page.fill('[data-testid="password"]', p); await page.click('[data-testid="signin"]');
  } else if (surface === 'fin') {
    await page.fill('[data-testid="signin-username"]', u); await page.fill('[data-testid="signin-password"]', p); await page.click('[data-testid="signin-submit"]');
  } else {
    await page.locator('form input').nth(0).fill(u); await page.locator('form input').nth(1).fill(p); await page.click('form button[type=submit]');
  }
  const res = await login;
  expect(res.status(), 'the sign-in was accepted').toBe(200);
  const refreshToken = (await res.json()).refresh_token as string;
  await expect(page.locator('[data-testid="shell-header"]')).toBeVisible();
  await expect(page.locator('[data-testid="user-menu-trigger"]')).toBeVisible();   // signed in and the menu is ready to click
  return refreshToken;
}

test.describe('sign out ends the session on the server, on every surface', () => {
  for (const surface of Object.keys(BASE) as Surface[]) {
    test(`${surface}: after Sign out the refresh token no longer works`, async ({ page }) => {
      const refreshToken = await signIn(page, surface);
      expect(refreshToken, 'the sign-in handed the tab a refresh token').toBeTruthy();
      // before: the token is good
      const before = await page.request.post(`${BASE[surface]}/auth/refresh`, { headers: { 'content-type': 'application/json' }, data: { refresh_token: refreshToken } });
      expect(before.status(), 'a refresh works while signed in').toBe(200);

      const logout = page.waitForResponse((r) => new URL(r.url()).pathname === '/auth/logout');
      await page.click('[data-testid="user-menu-trigger"]');
      await page.click('[data-testid="sign-out"]');
      expect((await logout).status()).toBe(200);
      await expect(page.locator('[data-testid="shell-header"]')).toHaveCount(0);   // back on the sign-in screen

      const after = await page.request.post(`${BASE[surface]}/auth/refresh`, { headers: { 'content-type': 'application/json' }, data: { refresh_token: refreshToken } });
      expect(after.status(), 'the refresh token is dead on the server after Sign out').toBe(401);
    });
  }
});

test.describe('finance: Issue invoice asks first', () => {
  test('Go back and Escape issue nothing; the invoice stays a draft', async ({ page }) => {
    // Raise one draft through the API (the same routes the screen calls), as the finance seat.
    const login = await page.request.post(`${BASE.fin}/auth/login`, { headers: { 'content-type': 'application/json' }, data: { username: SEAT.fin[0], password: SEAT.fin[1] } });
    const tok = (await login.json()).access_token as string;
    const H = { ...V, authorization: `Bearer ${tok}` };
    const pick = (await (await page.request.get(`${BASE.fin}/fin/billable-lrs`, { headers: H })).json()).lrs?.[0];
    expect(pick, 'the seed holds at least one billable LR for this test to raise a draft from').toBeTruthy();
    const draft = (await (await page.request.post(`${BASE.fin}/fin/invoices`, { headers: H, data: { kind: 'individual', lr_id: pick.id } })).json()).invoice;
    const state = async () => (await (await page.request.get(`${BASE.fin}/fin/invoices/${draft.id}/print-model`, { headers: H })).json()).invoice;
    try {
      await signIn(page, 'fin');
      await page.waitForSelector('[data-testid="invoice-table"] tbody tr');
      await page.locator('[data-testid="open-invoice"]', { hasText: 'draft' }).first().click();
      await page.click('[data-testid="issue-invoice"]');
      const dialog = page.locator('[data-testid="confirm-dialog"]');
      await expect(dialog, 'one click on Issue must NOT issue: it asks').toBeVisible();
      await expect(dialog).toContainText('cannot be edited or cancelled');
      await expect(dialog).toContainText(pick.customer_name);

      await page.click('[data-testid="confirm-no"]');                          // Go back
      await expect(dialog).toHaveCount(0);
      expect((await state()).status, 'going back issued nothing').toBe('draft');
      expect((await state()).number, 'and consumed no invoice number').toBeNull();

      await page.click('[data-testid="issue-invoice"]');                       // and Escape means the same
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      expect((await state()).status).toBe('draft');
      await expect(page.locator('[data-testid="issue-invoice"]'), 'the draft is still there to issue').toBeVisible();
    } finally {
      // discard the draft again; if the test failed because it WAS issued, this refuses (409) and that is the failure that matters
      await page.request.post(`${BASE.fin}/fin/invoices/${draft.id}/cancel`, { headers: H, data: { reason: 'desk-shell spec cleanup' } });
    }
  });
});

test.describe('finance: a refused Issue is explained in the dialog', () => {
  test('the server\'s refusal sentence (a document number over the GST limit) shows in the confirmation dialog, and nothing is issued', async ({ page }) => {
    const sentence = 'Invoice number BLIS/INV/2026-27/000123456789 is 24 characters; GST allows at most 16. Nothing was issued.';
    const login = await page.request.post(`${BASE.fin}/auth/login`, { headers: { 'content-type': 'application/json' }, data: { username: SEAT.fin[0], password: SEAT.fin[1] } });
    const H = { ...V, authorization: `Bearer ${(await login.json()).access_token}` };
    const pick = (await (await page.request.get(`${BASE.fin}/fin/billable-lrs`, { headers: H })).json()).lrs?.[0];
    expect(pick, 'the seed holds at least one billable LR').toBeTruthy();
    const draft = (await (await page.request.post(`${BASE.fin}/fin/invoices`, { headers: H, data: { kind: 'individual', lr_id: pick.id } })).json()).invoice;
    try {
      // the issue route answers what routes/fin.ts answers for NonCompliantDocumentNumberError: 409 with the error's own message
      await page.route('**/fin/invoices/*/issue', (route) => route.fulfill({
        status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'NonCompliantDocumentNumberError', message: sentence }),
      }));
      await signIn(page, 'fin');
      await page.waitForSelector('[data-testid="invoice-table"] tbody tr');
      await page.locator('[data-testid="open-invoice"]', { hasText: 'draft' }).first().click();
      await page.click('[data-testid="issue-invoice"]');
      await page.click('[data-testid="confirm-yes"]');
      const dialog = page.locator('[data-testid="confirm-dialog"]');
      await expect(page.locator('[data-testid="confirm-error"]'), 'the refusal is read where the decision was made').toContainText(sentence);
      await expect(dialog, 'the dialog stays open').toBeVisible();
      await expect(dialog).not.toContainText('Something went wrong');
      await page.click('[data-testid="confirm-no"]');                       // Close
      await expect(dialog).toHaveCount(0);
      const state = (await (await page.request.get(`${BASE.fin}/fin/invoices/${draft.id}/print-model`, { headers: H })).json()).invoice;
      expect(state.status, 'a refused issue leaves the draft a draft').toBe('draft');
    } finally {
      await page.request.post(`${BASE.fin}/fin/invoices/${draft.id}/cancel`, { headers: H, data: { reason: 'desk-shell spec cleanup' } });
    }
  });
});

test.describe('finance: once the server has issued, a later failure is a message, never a retry', () => {
  test('the dialog closes on success and a failed refresh is reported as a message (no "Try again" on an issued invoice)', async ({ page }) => {
    // the SERVER ACT is faked as a success so nothing real is issued; the screen's refresh after it is made to fail
    const login = await page.request.post(`${BASE.fin}/auth/login`, { headers: { 'content-type': 'application/json' }, data: { username: SEAT.fin[0], password: SEAT.fin[1] } });
    const H = { ...V, authorization: `Bearer ${(await login.json()).access_token}` };
    const pick = (await (await page.request.get(`${BASE.fin}/fin/billable-lrs`, { headers: H })).json()).lrs?.[0];
    expect(pick, 'the seed holds at least one billable LR').toBeTruthy();
    const draft = (await (await page.request.post(`${BASE.fin}/fin/invoices`, { headers: H, data: { kind: 'individual', lr_id: pick.id } })).json()).invoice;
    try {
      await signIn(page, 'fin');
      await page.waitForSelector('[data-testid="invoice-table"] tbody tr');
      await page.locator('[data-testid="open-invoice"]', { hasText: 'draft' }).first().click();
      await page.waitForSelector('[data-testid="issue-invoice"]');
      await page.route('**/fin/invoices/*/issue', (route) => route.fulfill({
        status: 200, contentType: 'application/json', body: JSON.stringify({ invoice: { invoice_number: 'BLIS/INV/TEST/0001' }, drawdown: null }),
      }));
      await page.route('**/fin/invoices/*/print-model', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'internal', message: 'refresh failed' }) }));
      await page.click('[data-testid="issue-invoice"]');
      await page.click('[data-testid="confirm-yes"]');
      await expect(page.locator('[data-testid="confirm-dialog"]'), 'the act succeeded, so the dialog is gone').toHaveCount(0);
      await expect(page.locator('main')).toContainText('Issued as BLIS/INV/TEST/0001');        // the success is reported
      await expect(page.locator('main')).toContainText('refresh failed');                         // and the follow-on failure is a visible message
      await expect(page.locator('[data-testid="confirm-yes"]')).toHaveCount(0);
    } finally {
      await page.unroute('**/fin/invoices/*/issue'); await page.unroute('**/fin/invoices/*/print-model');
      await page.request.post(`${BASE.fin}/fin/invoices/${draft.id}/cancel`, { headers: H, data: { reason: 'desk-shell spec cleanup' } });
    }
  });
});

test.describe('finance: the raise-invoice form', () => {
  test('offers a picker and a customer select, and asks for no database id', async ({ page }) => {
    await signIn(page, 'fin');
    await page.waitForSelector('[data-testid="invoice-table"] tbody tr');
    await page.click('[data-testid="raise-invoice-toggle"]');
    const form = page.locator('[data-testid="raise-invoice-form"]');
    await expect(form.locator('[data-testid="raise-lr-search"]')).toBeVisible();
    await expect(form.locator('[data-testid="raise-lr-option"]').first()).toBeVisible();
    // no text box that wants a uuid, in either kind
    expect(await form.locator('input[placeholder*="record id" i], input[placeholder*="relationship id" i], [data-testid="raise-lr-id"], [data-testid="raise-customer-id"]').count()).toBe(0);
    await page.selectOption('[data-testid="raise-kind"]', 'consolidated');
    await expect(form.locator('select[data-testid="raise-customer"]')).toBeVisible();
    await expect(form.locator('[data-testid="raise-customer"] option').nth(1), 'customers are chosen by name from a list').toBeAttached();
    expect(await form.locator('input[placeholder*="id" i]').count(), 'no input whose placeholder asks for an id').toBe(0);
  });
});

test.describe('a failed /auth/me is visible and retryable, never silent', () => {
  test('reports: the notice shows, the data tools stay available (the server still decides), and Try again recovers', async ({ page }) => {
    let down = true;
    await page.route('**/auth/me', (route) => (down
      ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'authority_unavailable', message: 'Your permissions could not be read just now.' }) })
      : route.continue()));
    await signIn(page, 'rpt');
    await expect(page.locator('[data-testid="me-unavailable"]')).toBeVisible();
    await expect(page.locator('[data-testid="me-unavailable"]')).toContainText('could not load your permissions');
    await page.click('[data-testid="user-menu-trigger"]');
    await expect(page.locator('[data-testid="menu-catch-up"]'), 'an unknown answer is not a refusal: the tools are offered').toBeVisible();
    await page.keyboard.press('Escape');

    down = false;
    await page.click('[data-testid="me-retry"]');
    await expect(page.locator('[data-testid="me-unavailable"]')).toHaveCount(0);
    await page.click('[data-testid="user-menu-trigger"]');
    await expect(page.locator('[data-testid="user-role"]')).toBeVisible();
  });
});
