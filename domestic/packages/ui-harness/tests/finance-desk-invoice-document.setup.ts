/**
 * Precondition for finance-desk-invoice-document.spec.ts (a Playwright "setup" project that ONLY that
 * spec's project depends on, see playwright.config.ts), so any other spec runs without the finance
 * harness, without a meena sign-in and without this side effect.
 *
 * The frozen spec (AC1, AC2) needs an issued individual invoice WITH a stored tax_invoice document, and
 * (AC3) one WITHOUT. Nothing in a freshly seeded database stores a document: the seeds write invoice rows,
 * and a stored document only exists once someone calls POST /doc/invoices/:id. The Monday launch script
 * (monday-up.sh) makes that same call as the finance seat for its walkthrough invoice, so this makes it for
 * the invoice the spec opens first, as the same seat (meena / invoice) and through the same harness proxy
 * the spec itself uses. The call is idempotent (documentService returns the row it already stored).
 *
 * The invoice must have a customer with a GSTIN on file (the generator refuses a tax invoice without one):
 * the seeded rpt invoices 009001 to 009005 do not, 009006 to 009010 do. It deliberately does NOT store a
 * document for BLI/26-27/009008, the invoice AC3 opens.
 */
import { test as setup, expect } from '@playwright/test';

const WITH_DOCUMENT = 'BLI/26-27/009009';
const H = { 'x-contract-version': '2' };

setup('the invoice AC1 and AC2 open has a stored tax-invoice document', async ({ request }) => {
  const login = await request.post('/auth/login', { headers: H, data: { username: 'meena', password: 'invoice' } });
  expect(login.ok(), `sign-in as meena failed (HTTP ${login.status()})`).toBe(true);
  const auth = { authorization: `Bearer ${((await login.json()) as { access_token: string }).access_token}`, ...H };

  const list = await request.get('/fin/invoices', { headers: auth });
  expect(list.ok(), `invoice list failed (HTTP ${list.status()})`).toBe(true);
  const rows = ((await list.json()) as { invoices: Array<{ id: string; invoice_number: string | null }> }).invoices;
  const inv = rows.find((r) => r.invoice_number === WITH_DOCUMENT);
  expect(inv, `${WITH_DOCUMENT} is not in the invoice list; was the database seeded?`).toBeTruthy();

  const gen = await request.post(`/doc/invoices/${inv!.id}`, { headers: auth });
  expect(gen.ok(), `storing the tax invoice for ${WITH_DOCUMENT} failed (HTTP ${gen.status()})`).toBe(true);
});
