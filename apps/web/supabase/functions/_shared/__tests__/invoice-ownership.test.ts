/**
 * Tests for the pure ownership and caller checks that guard the edge functions
 * which read an invoice file with the service role (process-invoice,
 * process-incoming-emails).
 *
 * The attack these pin down: a caller names an invoice they own and a storage
 * path they do not, the function downloads that object with the service role and
 * writes the extraction into the readable row. The path and account must come
 * from the invoices row, and the path must sit under that row's own account.
 */

import { describe, it, expect } from 'vitest';

import {
  classifyCaller,
  classifyProcessInvoiceStatus,
  classifyStorageDownloadError,
  decidePendingScope,
  decideInvoiceDownload,
  emailAttachmentPathBelongsToEmail,
  haltedNote,
  invoicePathBelongsToAccount,
  isHaltedNote,
  NOT_HALTED_FILTER,
  isUserAuthorizedForInvoice,
  timingSafeEqualStrings,
  UUID_PATTERN,
} from '../invoice-ownership';

const ACCOUNT_A = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const ACCOUNT_B = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb';
const INVOICE = 'cccccccc-3333-4333-8333-cccccccccccc';
const A_PATH = `${ACCOUNT_A}/2026-10-21/1700000000000-abc123.pdf`;
const B_PATH = `${ACCOUNT_B}/2026-10-21/1700000000000-zzz999.pdf`;
const SERVICE_KEY = 'service-role-key-value';

describe('invoicePathBelongsToAccount', () => {
  it('accepts the exact shape the upload action writes', () => {
    expect(invoicePathBelongsToAccount(A_PATH, ACCOUNT_A)).toBe(true);
  });

  it('accepts the email-ingestion shape {account}/{email}/{file}', () => {
    expect(
      invoicePathBelongsToAccount(`${ACCOUNT_A}/${INVOICE}/invoice.pdf`, ACCOUNT_A),
    ).toBe(true);
  });

  it('refuses another tenant\'s object path', () => {
    expect(invoicePathBelongsToAccount(B_PATH, ACCOUNT_A)).toBe(false);
  });

  it('refuses a legacy shape whose first segment is not an account id', () => {
    expect(invoicePathBelongsToAccount('uploads/2025/old.pdf', ACCOUNT_A)).toBe(false);
  });

  it('refuses a path that starts with the account id but climbs out with ..', () => {
    expect(
      invoicePathBelongsToAccount(`${ACCOUNT_A}/../${ACCOUNT_B}/x.pdf`, ACCOUNT_A),
    ).toBe(false);
  });

  it('refuses a path with nothing after the account id', () => {
    expect(invoicePathBelongsToAccount(ACCOUNT_A, ACCOUNT_A)).toBe(false);
    expect(invoicePathBelongsToAccount(`${ACCOUNT_A}/`, ACCOUNT_A)).toBe(false);
  });

  it('refuses a leading slash, a prefix match and a case difference', () => {
    expect(invoicePathBelongsToAccount(`/${A_PATH}`, ACCOUNT_A)).toBe(false);
    expect(
      invoicePathBelongsToAccount(`${ACCOUNT_A}extra/2026/x.pdf`, ACCOUNT_A),
    ).toBe(false);
    expect(
      invoicePathBelongsToAccount(A_PATH.toUpperCase(), ACCOUNT_A.toUpperCase()),
    ).toBe(false);
  });

  it('refuses anything that is not a string or a uuid account', () => {
    expect(invoicePathBelongsToAccount(null, ACCOUNT_A)).toBe(false);
    expect(invoicePathBelongsToAccount(undefined, ACCOUNT_A)).toBe(false);
    expect(invoicePathBelongsToAccount(A_PATH, null)).toBe(false);
    expect(invoicePathBelongsToAccount('/x', '')).toBe(false);
    expect(invoicePathBelongsToAccount('a/b', 'a')).toBe(false);
  });
});

describe('invoicePathBelongsToAccount: the allow-list refuses every URL-collapsing form', () => {
  const bypasses: Array<[string, string]> = [
    ['percent-encoded dot dot', `${ACCOUNT_A}/x/%2e%2e/y.pdf`],
    ['dot plus percent-encoded dot', `${ACCOUNT_A}/x/.%2E/y.pdf`],
    ['upper-case percent-encoded dot dot', `${ACCOUNT_A}/x/%2E%2E/y.pdf`],
    ['backslash dot dot', `${ACCOUNT_A}/x\\..\\y.pdf`],
    ['trailing dot segment', `${ACCOUNT_A}/x/y.pdf/.`],
    ['trailing dot dot segment', `${ACCOUNT_A}/x/y.pdf/..`],
    ['single dot segment', `${ACCOUNT_A}/x/./y.pdf`],
    ['leading dot segment', `${ACCOUNT_A}/.hidden/y.pdf`],
    ['empty segment', `${ACCOUNT_A}//y.pdf`],
    ['trailing slash', `${ACCOUNT_A}/x/y.pdf/`],
    ['space in a segment', `${ACCOUNT_A}/my invoice.pdf`],
    ['unicode in a segment', `${ACCOUNT_A}/x/\u00fcn\u00ef.pdf`],
    ['percent sign', `${ACCOUNT_A}/x/y%20z.pdf`],
    ['trailing newline', `${ACCOUNT_A}/x/y.pdf\n`],
    ['nul byte', `${ACCOUNT_A}/x/y\u0000.pdf`],
    ['only the account id', ACCOUNT_A],
  ];

  for (const [label, path] of bypasses) {
    it(`refuses: ${label}`, () => {
      expect(invoicePathBelongsToAccount(path, ACCOUNT_A)).toBe(false);
    });
  }

  it('accepts dots, dashes and underscores inside a segment', () => {
    expect(
      invoicePathBelongsToAccount(`${ACCOUNT_A}/2026-10-21/a.b-c_d.tar.gz`, ACCOUNT_A),
    ).toBe(true);
  });

  it('compares the first segment case-insensitively, canonical form lowercase', () => {
    expect(
      invoicePathBelongsToAccount(`${ACCOUNT_A.toUpperCase()}/2026-10-21/x.pdf`, ACCOUNT_A),
    ).toBe(true);
    expect(
      invoicePathBelongsToAccount(`${ACCOUNT_A}/2026-10-21/x.pdf`, ACCOUNT_A.toUpperCase()),
    ).toBe(false);
  });
});

describe('emailAttachmentPathBelongsToEmail', () => {
  const EMAIL = 'dddddddd-4444-4444-8444-dddddddddddd';
  const ok = (file: string) => `${ACCOUNT_A}/${EMAIL}/${file}`;

  it('accepts exactly what the ingest route writes, including ordinary file names', () => {
    expect(emailAttachmentPathBelongsToEmail(ok('invoice.pdf'), ACCOUNT_A, EMAIL)).toBe(true);
    expect(emailAttachmentPathBelongsToEmail(ok('Rechnung Nr 12 (final).pdf'), ACCOUNT_A, EMAIL)).toBe(true);
    expect(emailAttachmentPathBelongsToEmail(ok('Fa\u00e7ade \u2013 copy.PDF'), ACCOUNT_A, EMAIL)).toBe(true);
    expect(emailAttachmentPathBelongsToEmail(ok('...pdf'), ACCOUNT_A, EMAIL)).toBe(true);
  });

  it('refuses another account, another email, and a path missing the file segment', () => {
    expect(emailAttachmentPathBelongsToEmail(`${ACCOUNT_B}/${EMAIL}/x.pdf`, ACCOUNT_A, EMAIL)).toBe(false);
    expect(emailAttachmentPathBelongsToEmail(`${ACCOUNT_A}/${INVOICE}/x.pdf`, ACCOUNT_A, EMAIL)).toBe(false);
    expect(emailAttachmentPathBelongsToEmail(`${ACCOUNT_A}/${EMAIL}`, ACCOUNT_A, EMAIL)).toBe(false);
    expect(emailAttachmentPathBelongsToEmail(`${ACCOUNT_A}/${EMAIL}/`, ACCOUNT_A, EMAIL)).toBe(false);
  });

  const bypasses: Array<[string, string]> = [
    ['percent-encoded dot dot', ok('%2e%2e/y.pdf')],
    ['dot plus percent-encoded dot', ok('.%2E/y.pdf')],
    ['percent sign in a name', ok('100%.pdf')],
    ['backslash', ok('x\\..\\y.pdf')],
    ['dot dot segment', ok('../y.pdf')],
    ['trailing dot segment', ok('y.pdf/.')],
    ['single dot segment', ok('./y.pdf')],
    ['empty segment', ok('x//y.pdf')],
    ['dot dot with a query suffix', ok('..?/y.pdf')],
    ['dot dot with a fragment suffix', ok('..#/y.pdf')],
    ['single dot with a query suffix', ok('.?x=1')],
    ['dot dot with a query and more text', ok('..?a=b')],
    ['dot dot with trailing space', ok('.. ')],
    ['dot dot with several trailing spaces', ok('..   ')],
    ['single dot with trailing space', ok('. ')],
    ['dot dot with trailing space in a later segment', ok('x/.. ')],
    ['dot dot with trailing space then a query', ok('.. ?x')],
    ['name that is only a hash suffix', ok('#12.pdf')],
    ['name that is only a query suffix', ok('?x.pdf')],
    ['spaces only', ok('   ')],
    ['control character', ok('y\u0007.pdf')],
    ['newline', ok('y.pdf\n')],
  ];

  for (const [label, path] of bypasses) {
    it(`refuses: ${label}`, () => {
      expect(emailAttachmentPathBelongsToEmail(path, ACCOUNT_A, EMAIL)).toBe(false);
    });
  }

  it('accepts real customer file names, including ones with # ? parentheses and CJK', () => {
    for (const name of [
      'Invoice #12.pdf',
      'Rechnung?.pdf',
      'Faktura (1).pdf',
      'Rechnung Nr. 5 & 6.pdf',
      '\u8acb\u6c42\u66f8_2026.pdf',
      '\u0420\u0430\u0445\u0443\u043d\u043e\u043a.pdf',
      'a.b..c.pdf',
      'name.',
      '...pdf',
      '..x',
      'x..',
    ]) {
      expect(emailAttachmentPathBelongsToEmail(ok(name), ACCOUNT_A, EMAIL)).toBe(true);
    }
  });

  it('refuses non-strings and non-uuid ids', () => {
    expect(emailAttachmentPathBelongsToEmail(null, ACCOUNT_A, EMAIL)).toBe(false);
    expect(emailAttachmentPathBelongsToEmail(ok('x.pdf'), 'a', EMAIL)).toBe(false);
    expect(emailAttachmentPathBelongsToEmail(ok('x.pdf'), ACCOUNT_A, 'e')).toBe(false);
  });
});

describe('halted note marker', () => {
  it('marks, recognises and bounds the note', () => {
    const note = haltedNote('Invoice file path does not belong to the invoice account');
    expect(note.startsWith('HALTED:')).toBe(true);
    expect(isHaltedNote(note)).toBe(true);
    expect(isHaltedNote('Processing error: x')).toBe(false);
    expect(isHaltedNote(null)).toBe(false);
    expect(haltedNote('x'.repeat(2000)).length).toBe(500);
  });

  it('keeps the queue filter and isHaltedNote on the exact same prefix', () => {
    // The filter keeps rows whose notes are NULL or do not start with the prefix.
    // The value is double-quoted because it contains a colon, which PostgREST documents as
    // needing quotes inside filter values.
    expect(NOT_HALTED_FILTER).toBe(
      'processing_notes.is.null,processing_notes.not.like."HALTED:*"',
    );
    const prefix = NOT_HALTED_FILTER.split('not.like."')[1]!.replace(/\*"$/, '');
    expect(haltedNote('x').startsWith(prefix)).toBe(true);
    expect(isHaltedNote(`${prefix} anything`)).toBe(true);
    // A note that only resembles the marker is neither halted by the filter nor by isHaltedNote.
    expect(isHaltedNote('HALTED without colon')).toBe(false);
    expect(isHaltedNote('Not HALTED: inside')).toBe(false);
  });
});

describe('classifyStorageDownloadError', () => {
  // The REAL shape (storage-js download() uses noResolveJson, so handleError never builds a
  // StorageApiError): a StorageUnknownError whose message is '{}' and whose originalError is
  // the fetch Response. Every HTTP error on a download arrives like this.
  const real = (status: number | null) => ({
    name: 'StorageUnknownError',
    message: '{}',
    originalError: status === null ? new TypeError('fetch failed') : { status },
  });

  it('classifies the REAL storage-js download error shape from originalError.status', () => {
    expect(classifyStorageDownloadError(real(404))).toBe('permanent');
    expect(classifyStorageDownloadError(real(400))).toBe('permanent');
    expect(classifyStorageDownloadError(real(403))).toBe('permanent');
    expect(classifyStorageDownloadError(real(500))).toBe('transient');
    expect(classifyStorageDownloadError(real(502))).toBe('transient');
    expect(classifyStorageDownloadError(real(503))).toBe('transient');
    expect(classifyStorageDownloadError(real(401))).toBe('transient');
    expect(classifyStorageDownloadError(real(408))).toBe('transient');
    expect(classifyStorageDownloadError(real(429))).toBe('transient');
  });

  it('keeps a network failure (originalError without a status) transient', () => {
    expect(classifyStorageDownloadError(real(null))).toBe('transient');
    expect(classifyStorageDownloadError({ name: 'StorageUnknownError', message: '{}' })).toBe('transient');
    expect(classifyStorageDownloadError({ name: 'StorageUnknownError', message: '{}', originalError: null })).toBe('transient');
  });

  it('reads the legacy 400 + statusCode 404 shape on originalError too', () => {
    expect(
      classifyStorageDownloadError({
        name: 'StorageUnknownError',
        message: '{}',
        originalError: { status: 400, statusCode: '404' },
      }),
    ).toBe('permanent');
    expect(
      classifyStorageDownloadError({
        name: 'StorageUnknownError',
        message: '{}',
        originalError: { status: 400, statusCode: '503' },
      }),
    ).toBe('transient');
  });

  it('lets a server-class status on originalError win over a client status on the wrapper', () => {
    expect(
      classifyStorageDownloadError({ status: 400, message: 'x', originalError: { status: 503 } }),
    ).toBe('transient');
  });

  it('treats object-not-found and other client errors as permanent', () => {
    expect(classifyStorageDownloadError({ message: 'Object not found', status: 400, statusCode: '404' })).toBe('permanent');
    expect(classifyStorageDownloadError({ message: 'not_found', status: 404 })).toBe('permanent');
    expect(classifyStorageDownloadError({ message: 'Object not found' })).toBe('permanent');
    expect(classifyStorageDownloadError({ message: 'Bad Request', status: 400 })).toBe('permanent');
    expect(classifyStorageDownloadError({ message: 'Forbidden', status: 403 })).toBe('permanent');
  });

  it('treats server errors, timeouts, throttling and network failures as transient', () => {
    expect(classifyStorageDownloadError({ message: 'Internal', status: 500 })).toBe('transient');
    expect(classifyStorageDownloadError({ message: 'Bad Gateway', status: 502 })).toBe('transient');
    expect(classifyStorageDownloadError({ message: 'Unavailable', status: 503 })).toBe('transient');
    expect(classifyStorageDownloadError({ message: 'Timeout', status: 504 })).toBe('transient');
    expect(classifyStorageDownloadError({ message: 'Request Timeout', status: 408 })).toBe('transient');
    expect(classifyStorageDownloadError({ message: 'Too Many Requests', status: 429 })).toBe('transient');
    expect(classifyStorageDownloadError({ message: 'fetch failed', name: 'StorageUnknownError' })).toBe('transient');
    expect(classifyStorageDownloadError(new Error('network down'))).toBe('transient');
  });

  it('treats a 401 (credentials) and anything unrecognised as transient, never permanent', () => {
    expect(classifyStorageDownloadError({ message: 'Unauthorized', status: 401 })).toBe('transient');
    expect(classifyStorageDownloadError(null)).toBe('transient');
    expect(classifyStorageDownloadError(undefined)).toBe('transient');
    expect(classifyStorageDownloadError('boom')).toBe('transient');
    expect(classifyStorageDownloadError({})).toBe('transient');
  });

  it('lets a server-class status win over a not-found looking message', () => {
    expect(classifyStorageDownloadError({ message: 'Object not found upstream', status: 503 })).toBe('transient');
    expect(classifyStorageDownloadError({ message: 'x', status: 400, statusCode: '503' })).toBe('transient');
  });
});

describe('classifyProcessInvoiceStatus', () => {
  it('counts only 403, 413 and 422 as permanent', () => {
    expect(classifyProcessInvoiceStatus(403)).toBe('permanent');
    expect(classifyProcessInvoiceStatus(413)).toBe('permanent');
    expect(classifyProcessInvoiceStatus(422)).toBe('permanent');
  });

  it('treats 401 as an authentication failure that must abort the batch', () => {
    expect(classifyProcessInvoiceStatus(401)).toBe('auth');
  });

  it('treats 404, other 4xx, 5xx and unknown as transient', () => {
    for (const status of [400, 404, 408, 409, 429, 500, 502, 503, 504]) {
      expect(classifyProcessInvoiceStatus(status)).toBe('transient');
    }
    expect(classifyProcessInvoiceStatus(undefined)).toBe('transient');
    expect(classifyProcessInvoiceStatus(null)).toBe('transient');
    expect(classifyProcessInvoiceStatus('403')).toBe('transient');
  });
});

describe('decideInvoiceDownload', () => {
  const row = { id: INVOICE, account_id: ACCOUNT_A, file_path: A_PATH };

  it('derives the path and the account from the row when the body sends neither', () => {
    expect(decideInvoiceDownload(row, { invoiceId: INVOICE })).toEqual({
      ok: true,
      accountId: ACCOUNT_A,
      storagePath: A_PATH,
    });
  });

  it('accepts a legacy caller whose body repeats exactly what the row holds', () => {
    expect(
      decideInvoiceDownload(row, {
        invoiceId: INVOICE,
        accountId: ACCOUNT_A,
        storagePath: A_PATH,
      }),
    ).toEqual({ ok: true, accountId: ACCOUNT_A, storagePath: A_PATH });
  });

  it('refuses a body storagePath that differs from the row, with a 403 and no path to download', () => {
    const decision = decideInvoiceDownload(row, {
      invoiceId: INVOICE,
      storagePath: B_PATH,
    });
    expect(decision.ok).toBe(false);
    expect(decision).toMatchObject({ ok: false, status: 403, terminal: false });
    expect(decision).not.toHaveProperty('storagePath');
  });

  it('refuses a body accountId that differs from the row', () => {
    expect(
      decideInvoiceDownload(row, { invoiceId: INVOICE, accountId: ACCOUNT_B }),
    ).toMatchObject({ ok: false, status: 403 });
  });

  it('refuses a row whose file_path uses a URL-collapsing form, and marks it terminal', () => {
    expect(
      decideInvoiceDownload(
        { ...row, file_path: `${ACCOUNT_A}/x/%2e%2e/${ACCOUNT_B}/y.pdf` },
        { invoiceId: INVOICE },
      ),
    ).toMatchObject({ ok: false, status: 403, terminal: true });
  });

  it('refuses a row whose own file_path belongs to another account (the poisoned-row case)', () => {
    expect(
      decideInvoiceDownload(
        { id: INVOICE, account_id: ACCOUNT_B, file_path: A_PATH },
        { invoiceId: INVOICE },
      ),
    ).toMatchObject({ ok: false, status: 403 });
  });

  it('refuses a legacy-shape row rather than downloading it', () => {
    expect(
      decideInvoiceDownload(
        { id: INVOICE, account_id: ACCOUNT_A, file_path: 'uploads/2025/old.pdf' },
        { invoiceId: INVOICE },
      ),
    ).toMatchObject({ ok: false, status: 403, terminal: true });
  });

  it('answers 404 for a missing row and 422 for a row with no file', () => {
    expect(decideInvoiceDownload(null, { invoiceId: INVOICE })).toMatchObject({
      ok: false,
      status: 404,
    });
    expect(
      decideInvoiceDownload({ ...row, file_path: null }, { invoiceId: INVOICE }),
    ).toMatchObject({ ok: false, status: 422, terminal: true });
  });
});

describe('classifyCaller', () => {
  it('treats the service role key as the platform itself', () => {
    expect(classifyCaller(`Bearer ${SERVICE_KEY}`, [SERVICE_KEY])).toEqual({
      kind: 'service',
    });
  });

  it('matches either configured env name and ignores unset ones', () => {
    expect(classifyCaller(`bearer ${SERVICE_KEY}`, [undefined, '', SERVICE_KEY])).toEqual({
      kind: 'service',
    });
  });

  it('sends any other bearer token to verification as a user, never as the platform', () => {
    expect(classifyCaller('Bearer some.jwt.token', [SERVICE_KEY])).toEqual({
      kind: 'user',
      token: 'some.jwt.token',
    });
    expect(classifyCaller(`Bearer ${SERVICE_KEY}x`, [SERVICE_KEY])).toEqual({
      kind: 'user',
      token: `${SERVICE_KEY}x`,
    });
  });

  it('refuses a missing, empty or malformed header', () => {
    expect(classifyCaller(null, [SERVICE_KEY])).toEqual({ kind: 'anonymous' });
    expect(classifyCaller(undefined, [SERVICE_KEY])).toEqual({ kind: 'anonymous' });
    expect(classifyCaller('', [SERVICE_KEY])).toEqual({ kind: 'anonymous' });
    expect(classifyCaller('Bearer', [SERVICE_KEY])).toEqual({ kind: 'anonymous' });
    expect(classifyCaller(SERVICE_KEY, [SERVICE_KEY])).toEqual({ kind: 'anonymous' });
  });

  it('never treats an empty configured key as matching an empty token', () => {
    expect(classifyCaller('Bearer x', ['', undefined, null]).kind).toBe('user');
  });
});

describe('isUserAuthorizedForInvoice', () => {
  it('allows a holder of invoices.process on the account', () => {
    expect(isUserAuthorizedForInvoice('u1', ACCOUNT_A, true)).toBe(true);
  });

  it('allows the owner of a personal account for its own invoices', () => {
    expect(isUserAuthorizedForInvoice(ACCOUNT_A, ACCOUNT_A, null)).toBe(true);
  });

  it('refuses a user without the permission, an unknown permission result, and no user', () => {
    expect(isUserAuthorizedForInvoice('u1', ACCOUNT_A, false)).toBe(false);
    expect(isUserAuthorizedForInvoice('u1', ACCOUNT_A, null)).toBe(false);
    expect(isUserAuthorizedForInvoice(null, ACCOUNT_A, true)).toBe(false);
    expect(isUserAuthorizedForInvoice(undefined, ACCOUNT_A, true)).toBe(false);
  });
});

describe('timingSafeEqualStrings and UUID_PATTERN', () => {
  it('compares by value including length', () => {
    expect(timingSafeEqualStrings('abc', 'abc')).toBe(true);
    expect(timingSafeEqualStrings('abc', 'abd')).toBe(false);
    expect(timingSafeEqualStrings('abc', 'abcd')).toBe(false);
    expect(timingSafeEqualStrings('', '')).toBe(true);
  });

  it('accepts lowercase uuids only', () => {
    expect(UUID_PATTERN.test(INVOICE)).toBe(true);
    expect(UUID_PATTERN.test(INVOICE.toUpperCase())).toBe(false);
    expect(UUID_PATTERN.test('not-a-uuid')).toBe(false);
  });
});

describe('decidePendingScope', () => {
  const ACCOUNT = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';

  it('lets the service caller omit accountId (all accounts)', () => {
    expect(decidePendingScope('service', undefined)).toEqual({ ok: true, accountId: null });
    expect(decidePendingScope('service', null)).toEqual({ ok: true, accountId: null });
  });

  it('never lets a user caller omit accountId', () => {
    expect(decidePendingScope('user', undefined)).toMatchObject({ ok: false, status: 400 });
    expect(decidePendingScope('user', null)).toMatchObject({ ok: false, status: 400 });
  });

  it('refuses a malformed accountId for either caller', () => {
    for (const kind of ['service', 'user'] as const) {
      for (const bad of ['', 'x', 7, {}, ['a'], `${ACCOUNT}x`]) {
        expect(decidePendingScope(kind, bad)).toMatchObject({ ok: false, status: 400 });
      }
    }
  });

  it('returns the account id in canonical lowercase form', () => {
    expect(decidePendingScope('user', ACCOUNT.toUpperCase())).toEqual({ ok: true, accountId: ACCOUNT });
  });
});
