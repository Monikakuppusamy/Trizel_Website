/**
 * The receivables switch, in a browser. Broekman keeps receivables in CargoWise One (open question OQ-061, decided: no
 * receipts or ageing in Trizel), so for a tenant whose tenant_config `finance.receivables_in_trizel` is false the desks
 * hide the receipts ledger, the ageing and balance columns, the Outstanding report and the customer's balance, and the AR
 * register becomes "Invoice submission". With the switch true (or no row) nothing changes.
 *
 * This hides screens for a client decision. It is not a security control: the receipts API still exists.
 *
 * Needs the demo API and the harnesses already running, like the other specs (addresses and ports as in
 * desk-shell.spec.ts), and TRIZEL_TEST_DB naming the database the API runs on, because the test writes and removes the
 * one tenant_config row itself.
 */
import { test, expect, type Page } from '@playwright/test';
import pg from 'pg';

const BASE = {
  admin: process.env.TRIZEL_ADMIN_UI_BASE ?? 'http://localhost:5276',
  rpt: process.env.TRIZEL_RPT_UI_BASE ?? 'http://localhost:5275',
  portal: process.env.TRIZEL_PORTAL_UI_BASE ?? 'http://localhost:5274',
  fin: process.env.TRIZEL_FIN_UI_BASE ?? 'http://localhost:5277',
};
const KEY = 'finance.receivables_in_trizel';
const DB = process.env.TRIZEL_TEST_DB;

async function withDb<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  if (!DB) throw new Error('TRIZEL_TEST_DB must name the database the demo API runs on (the test sets one tenant_config row)');
  const c = new pg.Client({ database: DB });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
}
const broekman = () => withDb(async (c) => (await c.query(`select id from public.accounts where slug = 'broekman-demo'`)).rows[0].id as string);

/**
 * THE SWITCH IS STATE THAT BELONGS TO THE DATABASE, NOT TO THIS FILE. In an integrated build the seed sets Broekman's row to false
 * (the client's decision), so a test that "clears the row when done" silently turns receivables back on for the next person.
 * Every change here is therefore made from a recorded starting point, and the starting point is put back exactly (a value, or
 * no row at all) in an afterAll that also runs when a test fails.
 */
type Snapshot = { present: boolean; value?: unknown };
let original: Snapshot | null = null;
async function readSwitch(): Promise<Snapshot> {
  const account = await broekman();
  return withDb(async (c) => {
    const r = (await c.query(`select value from public.tenant_config where account_id = $1 and key = $2`, [account, KEY])).rows[0];
    return r ? { present: true, value: r.value } : { present: false };
  });
}
async function writeSwitch(snapshot: Snapshot | boolean | null) {
  const account = await broekman();
  const want: Snapshot = snapshot === null ? { present: false } : typeof snapshot === 'boolean' ? { present: true, value: snapshot } : snapshot;
  await withDb(async (c) => {
    await c.query(`delete from public.tenant_config where account_id = $1 and key = $2`, [account, KEY]);
    if (want.present) await c.query(`insert into public.tenant_config (account_id, key, value) values ($1, $2, $3::jsonb)`, [account, KEY, JSON.stringify(want.value)]);
  });
}
const setSwitch = (value: boolean | null) => writeSwitch(value);

/** One seeded invoice's submission tracking, so a test that marks it submitted can put it back. */
type Tracking = { id: string; cols: Record<string, unknown> };
const TRACKING_COLS = ['submission_state', 'submission_date', 'submission_reference', 'courier_date', 'courier_vendor', 'courier_reference', 'notes'];
const readTracking = (invoiceNumber: string) => withDb(async (c): Promise<Tracking> => {
  const r = (await c.query(
    `select pe.id, ${TRACKING_COLS.map((k) => `pe.${k}`).join(', ')} from public.provision_entries pe
       join public.customer_invoices ci on ci.id = pe.customer_invoice_id where ci.invoice_number = $1`, [invoiceNumber])).rows[0];
  const { id, ...cols } = r;
  return { id, cols };
});
const writeTracking = (t: Tracking) => withDb((c) => c.query(
  `update public.provision_entries set ${TRACKING_COLS.map((k, i) => `${k} = $${i + 2}`).join(', ')} where id = $1`,
  [t.id, ...TRACKING_COLS.map((k) => t.cols[k])]));
/** The act also emits an INVOICE_SUBMITTED event (and an outbox row for it). Restoring the tracking columns is not enough: take those out too. */
const lastEventId = () => withDb(async (c) => Number((await c.query(`select coalesce(max(id), 0) as n from public.domain_events`)).rows[0].n));
const removeEventsAfter = (eventId: number, invoiceNumber: string) => withDb(async (c) => {
  const inv = (await c.query(`select id from public.customer_invoices where invoice_number = $1`, [invoiceNumber])).rows[0]?.id;
  await c.query('set session_replication_role = replica');
  await c.query(`delete from public.outbox where event_id in (select id from public.domain_events where id > $1 and entity_id = $2)`, [eventId, inv]);
  await c.query(`delete from public.domain_events where id > $1 and entity_id = $2`, [eventId, inv]);
  return (await c.query(`select count(*)::int as n from public.domain_events where id > $1 and entity_id = $2`, [eventId, inv])).rows[0].n as number;
});

// one worker runs this file top to bottom, so the recorded starting point is not read while another test is mid-change
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => { original = await readSwitch(); });
test.afterAll(async () => { if (original) await writeSwitch(original); });

async function signIn(page: Page, surface: 'fin' | 'rpt' | 'portal' | 'admin', u: string, p: string) {
  await page.goto(`${BASE[surface]}/${surface}.html`);
  // an unknown switch reads as "show" (by design), so the first paint after sign-in can still carry the receivables wording: wait for the answer
  const meAnswered = surface === 'portal' ? null : page.waitForResponse((r) => r.url().includes('/auth/me') && r.ok());
  if (surface === 'portal') { await page.fill('[data-testid="username"]', u); await page.fill('[data-testid="password"]', p); await page.click('[data-testid="signin"]'); }
  else if (surface === 'fin') { await page.fill('[data-testid="signin-username"]', u); await page.fill('[data-testid="signin-password"]', p); await page.click('[data-testid="signin-submit"]'); }
  else { await page.locator('form input').nth(0).fill(u); await page.locator('form input').nth(1).fill(p); await page.click('form button[type=submit]'); }
  await expect(page.locator('[data-testid="shell-header"]')).toBeVisible();
  // the switch arrives with /auth/me (finance, reports) or /portal/finance (portal): wait until the shell has it
  await expect(page.locator('[data-testid="user-menu-trigger"]')).toBeVisible();
  if (meAnswered) { await meAnswered; await page.waitForTimeout(150); }
}

/**
 * Open the portal Account page. Every portal read first runs public.refresh_portal_projection for the caller's relationships, and the page
 * fires several reads at once; Postgres occasionally reports a deadlock between two of those refreshes (seen on /portal/shipments, /portal/me
 * and /portal/finance, with one carrier as well as two). That is the portal lane's own behaviour, not the switch's, and the page offers
 * "Try again", so this does what a person would: try again, up to five times.
 */
async function openAccount(page: Page) {
  await page.click('[data-testid="nav-account"]');
  const ready = page.locator('[data-testid="portal-finance"]');
  const failed = page.locator('[data-testid="load-retry"]');
  let retries = 0;
  for (let i = 0; i < 80 && !(await ready.count()); i++) {
    if (retries < 6 && (await failed.count())) { retries++; await failed.click({ timeout: 2000 }).catch(() => {}); }
    await page.waitForTimeout(250);
  }
  await expect(ready).toBeVisible();
}

test.describe('receivables switched OFF (Broekman)', () => {
  test.beforeAll(async () => { await setSwitch(false); });

  test('finance: no receipt entry, the screen is "Invoice submission", no outstanding or ageing columns, submission tracking kept', async ({ page }) => {
    await signIn(page, 'fin', 'meena', 'invoice');
    await expect(page.locator('[data-testid="nav-ar"]')).toHaveText('Invoice submission');
    await expect(page.locator('nav.rail')).not.toContainText('AR register');
    await expect(page.locator('nav.rail')).not.toContainText('Receivables');
    await page.click('[data-testid="nav-ar"]');
    await expect(page.locator('[data-testid="submission-title"]')).toHaveText('Invoice submission');
    await page.waitForSelector('[data-testid="ar-row"]');
    const head = (await page.locator('[data-testid="ar-table"] thead').innerText()).toLowerCase();
    for (const word of ['outstanding', 'ageing', 'received', 'credited', 'paid']) expect(head, `no "${word}" column`).not.toContain(word);
    for (const word of ['submitted', 'couriered']) expect(head, `the tracking columns stay: ${word}`).toContain(word);
    await expect(page.locator('[data-testid="ar-outstanding"]')).toHaveCount(0);        // no summary tile
    await expect(page.locator('[data-testid="ar-ageing-filter"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="ar-outstanding-filter"]')).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText('Outstanding');

    // the submission acts stay, with the reference field; the receipt form does not exist
    const pending = page.locator('[data-testid="ar-row"]', { hasText: 'Pending' }).first();
    const invoiceNumber = (await pending.locator('button.link').innerText()).trim();
    const tracking = await readTracking(invoiceNumber);              // this test marks a seeded invoice submitted; it puts it back below
    const eventMark = await lastEventId();
    try {
    await pending.locator('[data-testid="ar-actions-toggle"]').click();
    await expect(page.locator('[data-testid="ar-receipt-form"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="ar-receipt-amount"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="ar-courier-vendor"]')).toBeVisible();
    await expect(page.locator('[data-testid="ar-courier-reference"]')).toBeVisible();
    const ref = `SUB-${Date.now()}`;
    await page.fill('[data-testid="ar-submit-reference"]', ref);
    await page.click('[data-testid="ar-submit"]');
    await expect(page.locator('[data-testid="confirm-dialog"]')).toContainText(ref);
    await page.click('[data-testid="confirm-yes"]');
    await expect(page.locator('[data-testid="ar-table"]')).toContainText(ref);           // the reference is recorded and shown
    } finally {
      await writeTracking(tracking);
      expect((await readTracking(invoiceNumber)).cols, 'the seeded invoice is back to the state the test found').toEqual(tracking.cols);
      expect(await removeEventsAfter(eventMark, invoiceNumber), 'and the INVOICE_SUBMITTED event the act emitted is gone too').toBe(0);
    }
  });

  test('finance: the wording is true for any company, and a Paid invoice is found under the status it SHOWS', async ({ page }) => {
    await signIn(page, 'fin', 'meena', 'invoice');
    await page.click('[data-testid="nav-ar"]');
    await page.waitForSelector('[data-testid="ar-row"]');
    await expect(page.locator('main .lede')).toContainText('accounting system');
    await expect(page.locator('main')).not.toContainText('CargoWise');
    // the seed's paid invoice (it has a receipt behind it) reads as its recorded step, and the filter matches what the row shows
    const row = page.locator('[data-testid="ar-row"]', { hasText: '09008' });
    const shown = (await row.locator('.pill').first().innerText()).trim();
    expect(['Submitted', 'Couriered', 'Pending'], 'never Paid').toContain(shown);
    await page.selectOption('[data-testid="ar-status-filter"]', { label: shown });
    await expect(page.locator('[data-testid="ar-row"]', { hasText: '09008' }), `found under "${shown}"`).toBeVisible();
    for (const other of ['Submitted', 'Couriered', 'Pending'].filter((x) => x !== shown)) {
      await page.selectOption('[data-testid="ar-status-filter"]', { label: other });
      await expect(page.locator('[data-testid="ar-row"]', { hasText: '09008' }), `not found under "${other}"`).toHaveCount(0);
    }
  });

  test('finance: invoices and credit notes stay fully usable', async ({ page }) => {
    await signIn(page, 'fin', 'meena', 'invoice');
    await page.waitForSelector('[data-testid="invoice-table"] tbody tr');
    await expect(page.locator('[data-testid="raise-invoice-toggle"]')).toBeVisible();
    await page.click('[data-testid="nav-credit-notes"]');
    await expect(page.locator('[data-testid="credit-note-table"]')).toBeVisible();
  });

  /** The column KEYS of the report table on screen (data-col), not header text, so a relabelled or renamed column cannot hide a leak. */
  const columnKeys = (page: Page) => page.locator('table.report thead th[data-col]').evaluateAll((els) => els.map((e) => e.getAttribute('data-col') as string));

  test('reports: no Outstanding report in the index or the rail, the cards are numbered without a gap, and the Financial subtitle drops "owed"', async ({ page }) => {
    await signIn(page, 'rpt', 'ops', 'control');
    await expect(page.locator('nav.rail')).toContainText('Invoice Submission');
    await expect(page.locator('nav.rail')).not.toContainText('Outstanding');
    await expect(page.locator('section.index')).not.toContainText('Outstanding Report');
    const numbers = await page.locator('section.index .card-no').allInnerTexts();
    expect(numbers, 'contiguous 01..N with the Outstanding card gone').toEqual(numbers.map((_, i) => String(i + 1).padStart(2, '0')));
    const subtitle = await page.locator('section.index .index-group-head', { hasText: 'Financial' }).innerText();
    expect(subtitle.toLowerCase()).not.toContain('owed');
  });

  test('reports: Customer Billing shows billed, credited and net billed and no paid, outstanding or credit balance, by column key', async ({ page }) => {
    await signIn(page, 'rpt', 'ops', 'control');
    await page.click('nav.rail >> text=Customer Billing');
    await page.waitForSelector('table.report thead');
    const keys = await columnKeys(page);
    for (const k of ['paid_paise', 'outstanding_paise', 'credit_balance_paise']) expect(keys, `${k} is not a column`).not.toContain(k);
    for (const k of ['customer_name', 'total_billed_paise', 'credited_paise', 'net_billed_paise']) expect(keys, `${k} stays`).toContain(k);
    // the totals row has no cell for a column that is not shown
    const footKeys = await page.locator('table.report tfoot td[data-col]').evaluateAll((els) => els.map((e) => e.getAttribute('data-col') as string));
    expect(footKeys).toEqual(keys);
    await page.click('text=Where this definition comes from');
    const note = (await page.locator('.source-note').innerText()).toLowerCase();
    expect(note).not.toMatch(/\bpaid\b|outstanding|received/);
    await expect(page.locator('[data-testid="report-summary"]')).not.toHaveText(/\bpaid\b|outstanding|owed/i);
  });

  test('reports: Invoice Submission keeps its tracking columns, shows no receivables column, and filters on what each row SHOWS', async ({ page }) => {
    const sent: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/rpt/reports/invoice_submission')) sent.push(r.url()); });
    await signIn(page, 'rpt', 'ops', 'control');
    const card = page.locator('section.index .card', { hasText: 'Invoice Submission' });
    await expect(card).not.toContainText(/outstanding/i);
    await page.click('nav.rail >> text=Invoice Submission');
    await page.waitForSelector('table.report thead');
    await expect(page.locator('[data-testid="report-summary"]')).not.toContainText(/outstanding/i);
    const keys = await columnKeys(page);
    for (const k of ['paid_paise', 'outstanding_paise', 'days_outstanding', 'ageing_bucket', 'due_date', 'payment_date', 'credited_paise', 'credit_balance_paise']) expect(keys, `${k} is not a column`).not.toContain(k);
    for (const k of ['invoice_number', 'customer_name', 'amount_paise', 'submission_status', 'submission_date', 'courier_date']) expect(keys, `${k} stays`).toContain(k);
    await page.click('text=Where this definition comes from');
    await expect(page.locator('.source-note')).not.toContainText(/receipts|PAID/);

    // the status filter offers only what rows can show, and filters here: PAID is never offered or sent
    const options = await page.locator('[data-testid="report-status-filter"] option').allInnerTexts();
    expect(options).not.toContain('Paid');
    const statusCol = keys.indexOf('submission_status');
    const numCol = keys.indexOf('invoice_number');
    const allRows = await page.locator('table.report tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent?.trim() ?? '')));
    expect(allRows.length).toBeGreaterThan(0);
    expect(allRows.map((r) => r[statusCol]), 'no row says Paid').not.toContain('Paid');
    let total = 0;
    for (const label of options.filter((o) => o !== 'Any status')) {
      await page.selectOption('[data-testid="report-status-filter"]', { label });
      const shown = await page.locator('table.report tbody tr').evaluateAll((trs, col) => trs.map((tr) => tr.querySelectorAll('td')[col as number]?.textContent?.trim() ?? ''), statusCol).catch(() => [] as string[]);
      expect(shown.every((x) => x === label), `every row under "${label}" shows "${label}"`).toBe(true);
      total += shown.length;
    }
    expect(total, 'every row is found under exactly one status').toBe(allRows.length);
    expect(sent.filter((u) => /[?&]status=/.test(u)), 'a status is never sent to the server in this mode').toEqual([]);
    void numCol;
  });

  test('finance: the submission screen never says Paid, and the invoice detail shows no receipts, paid or outstanding line', async ({ page }) => {
    await signIn(page, 'fin', 'meena', 'invoice');
    await page.click('[data-testid="nav-ar"]');
    await page.waitForSelector('[data-testid="ar-row"]');
    expect(await page.locator('[data-testid="ar-table"] tbody').innerText()).not.toMatch(/\bPaid\b/);
    await page.click('[data-testid="nav-invoices"]');
    await page.waitForSelector('[data-testid="invoice-table"] tbody tr');
    await page.locator('[data-testid="open-invoice"]', { hasText: '09008' }).click();   // the seed's invoice that has a receipt behind it
    await page.waitForSelector('[data-testid="invoice-line"]');
    const text = await page.locator('main').innerText();
    expect(text).not.toMatch(/\bpaid\b|outstanding|receipt|ageing|overdue/i);
  });

  test('admin: the payment term (it only sets due dates and ageing) is not offered in Settings', async ({ page }) => {
    await signIn(page, 'admin', 'deepa', 'board');
    await page.click('[data-testid="admin-nav-settings"]');
    await page.waitForSelector('[data-testid="group-invoicing-and-gst"]');
    await expect(page.locator('[data-testid="row-invoice.trigger"]'), 'the other invoicing settings stay').toBeVisible();
    await expect(page.locator('[data-testid="row-ar.credit_days"]')).toHaveCount(0);
  });

  test('portal: the customer sees invoices, credit notes and the PO balance, and no balance', async ({ page }) => {
    await signIn(page, 'portal', 'nilgiri', 'nilgiri');
    await openAccount(page);
    await page.waitForSelector('[data-testid="portal-invoices"]');
    await expect(page.locator('[data-testid="portal-outstanding"]')).toHaveCount(0);
    const body = await page.locator('[data-testid="portal-finance"]').innerText();
    for (const word of ['Still open', 'Paid', 'open across', 'Settled']) expect(body, `no "${word}"`).not.toContain(word);
    expect((await page.locator('[data-testid="portal-invoices"] thead').innerText()).toLowerCase()).not.toMatch(/paid|open|due/);
    await expect(page.locator('[data-testid="portal-invoices"] tbody tr').first()).toBeVisible();
    await expect(page.locator('[data-testid="portal-pos"]'), 'the PO balance stays').toBeVisible();
    await expect(page.locator('.finance-note'), 'the footnote speaks of the PO balance, not of a receivable').toContainText('The PO balance above');
  });

  test('portal: with one carrier on and one off, the headline and tiles are scoped to the carrier that keeps receivables here, and nothing claims "settled"', async ({ page }) => {
    const rel = await withDb(async (c) => {
      const other = (await c.query(`select id from public.accounts where slug = 'other-lsp-demo'`)).rows[0].id as string;
      const cust = (await c.query(`select id from public.accounts where slug = 'nilgiri-precision'`)).rows[0].id as string;
      await c.query('set session_replication_role = replica');
      await c.query(`delete from public.customer_relationships where customer_code = 'SHELL-2ND-CARRIER'`);
      return (await c.query(
        `insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
         select $1::uuid, $2::uuid, cr.customer_name, 'SHELL-2ND-CARRIER' from public.customer_relationships cr where cr.customer_account_id = $2 limit 1 returning id`,
        [other, cust])).rows[0].id as string;
    });
    try {
      await signIn(page, 'portal', 'nilgiri', 'nilgiri');
      await openAccount(page);
      await page.waitForSelector('[data-testid="portal-invoices"]');
      const lede = await page.locator('[data-testid="portal-finance-lede"]').innerText();
      expect(lede, 'never claims the other carrier\'s invoices are settled').not.toMatch(/every invoice is settled/i);
      expect(lede).toContain('Other LSP Demo');
      const labels = await page.locator('.finance-stat-label').allInnerTexts();
      for (const l of labels.filter((x) => /^(paid|still open|credited back)/i.test(x))) expect(l.toLowerCase(), 'a balance tile says which carrier it covers').toContain('other lsp demo only');
      const footCells = await page.locator('[data-testid="portal-invoices"] tfoot td').allInnerTexts();
      expect(footCells.slice(-2).map((x) => x.trim()), 'the footer does not total paid or open across carriers').toEqual(['·', '·']);
    } finally {
      await withDb(async (c) => { await c.query('set session_replication_role = replica'); await c.query(`delete from public.customer_relationships where id = $1`, [rel]); });
    }
  });
});

test.describe('receivables switched ON (no row: absent means true), whatever the database held before', () => {
  test.beforeAll(async () => { await setSwitch(null); });

  test('finance: the AR register, with outstanding, ageing and the receipt form, unchanged', async ({ page }) => {
    await signIn(page, 'fin', 'meena', 'invoice');
    await expect(page.locator('[data-testid="nav-ar"]')).toHaveText('AR register');
    await page.click('[data-testid="nav-ar"]');
    await expect(page.locator('main h1')).toHaveText('AR register');
    await expect(page.locator('[data-testid="ar-outstanding"]')).toBeVisible();
    await expect(page.locator('[data-testid="ar-ageing-filter"]')).toBeVisible();
    await page.waitForSelector('[data-testid="ar-row"]');
    expect((await page.locator('[data-testid="ar-table"] thead').innerText()).toLowerCase()).toContain('outstanding');
    await page.locator('[data-testid="ar-actions-toggle"]').first().click();
    await expect(page.locator('[data-testid="ar-receipt-form"]')).toBeVisible();
  });

  test('reports: the Outstanding report and the Customer Billing balance columns are there', async ({ page }) => {
    await signIn(page, 'rpt', 'ops', 'control');
    await expect(page.locator('nav.rail')).toContainText('Outstanding');
    await expect(page.locator('section.index')).toContainText('Outstanding Report');
    await page.click('nav.rail >> text=Customer Billing');
    await page.waitForSelector('table.report thead');
    expect((await page.locator('table.report thead').innerText()).toLowerCase()).toContain('outstanding');
  });

  test('admin: the payment term is offered in Settings', async ({ page }) => {
    await signIn(page, 'admin', 'deepa', 'board');
    await page.click('[data-testid="admin-nav-settings"]');
    await expect(page.locator('[data-testid="row-ar.credit_days"]')).toBeVisible();
  });

  test('reports: Invoice Submission keeps its receivables columns', async ({ page }) => {
    await signIn(page, 'rpt', 'ops', 'control');
    await page.click('nav.rail >> text=Invoice Submission');
    await page.waitForSelector('table.report thead');
    const head = (await page.locator('table.report thead').innerText()).toLowerCase();
    for (const word of ['paid', 'outstanding', 'days']) expect(head).toContain(word);
  });

  test('portal: the balance is shown', async ({ page }) => {
    await signIn(page, 'portal', 'nilgiri', 'nilgiri');
    await openAccount(page);
    await expect(page.locator('[data-testid="portal-outstanding"]')).toBeVisible();
    await expect(page.locator('[data-testid="portal-finance"]')).toContainText('Still open');
  });
});
