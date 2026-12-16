/**
 * TRZ-314 · process-incoming-emails decides who is calling before it reads any mail.
 *
 * The function is one serve() handler, so this reads its source: the caller is classified, a user is verified with
 * auth.getUser and needs invoices.process on the account it names, and the batch is limited to that account, all before
 * the first read of incoming_emails. The decisions themselves (classifyCaller, decidePendingScope,
 * isUserAuthorizedForInvoice) are tested in invoice-ownership.test.ts.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(resolve(__dirname, '..', '..', 'process-incoming-emails', 'index.ts'), 'utf8');
const handler = source.slice(source.indexOf('serve(async (req)'));

describe('process-incoming-emails: the caller check', () => {
  const firstRead = handler.indexOf(".from('incoming_emails')");

  it('reads mail at all', () => {
    expect(firstRead).toBeGreaterThan(0);
  });

  it.each([
    ["classifyCaller(req.headers.get('Authorization')", 'classifies the caller'],
    ["caller.kind === 'anonymous'", 'refuses an anonymous caller'],
    ['auth.getUser(caller.token)', 'verifies a user token'],
    ["decidePendingScope('user'", 'requires a user to name its account'],
    ["permission_name: 'invoices.process'", 'asks for invoices.process on that account'],
    ['isUserAuthorizedForInvoice(', 'refuses a user without it'],
  ])('%s: %s, before the first read of incoming_emails', (needle) => {
    const at = handler.indexOf(needle);
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(firstRead);
  });

  it('limits the candidate query and the fetched rows to the user\'s account', () => {
    expect(handler).toContain("scopedAccountId ? query.eq('account_id', scopedAccountId) : query");
    expect(handler).toMatch(/emails = scopedAccountId\s*\?\s*\(data \?\? \[\]\)\.filter/);
  });
});
