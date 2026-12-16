/**
 * Ownership and caller checks for the edge functions that read an invoice file
 * with the SERVICE ROLE (process-invoice, process-incoming-emails).
 *
 * Why this exists. The service role bypasses storage RLS, so a function that
 * downloads "whatever path the request body names" and writes the result into
 * "whatever invoice the request body names" is a confused deputy: any caller can
 * point it at another tenant's object and read the extraction back out of a row
 * they own. The rule enforced here is that the object path is never taken from
 * the caller. It comes from the invoices row, and it must sit under that row's
 * own account id.
 *
 * Everything in this file is pure (no Deno, no network, no Supabase client) so it
 * can be unit-tested under Vitest and Node. The functions do the I/O and pass the
 * results in.
 *
 * Keep invoicePathBelongsToAccount in step with the database guard
 * public.guard_invoice_file_path (20261021130000_invoices_file_path_account_guard.sql):
 * same allow-list, same lowercase canonical account id.
 */

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * One path segment after the account id: starts with a letter, digit, '_' or '-', then
 * letters, digits, '.', '_' or '-'. No '%', no backslash, no space, no unicode, no
 * segment starting with '.', no empty segment. This is an ALLOW-LIST on purpose: a
 * deny-list of the literal '..' was bypassed by %2e%2e, .%2E and backslash forms, which
 * a WHATWG URL parser (Deno's fetch) collapses exactly like '..'.
 */
export const PLAIN_SEGMENT_PATTERN = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

/** The first segment of a path may be written in either case; compared lowercase. */
const ACCOUNT_SEGMENT_PATTERN = /^[0-9A-Fa-f-]{36}$/;

/**
 * True when `path` is an object path owned by `accountId`:
 *   - the first path segment equals the account id. Comparison is case-insensitive;
 *     the canonical form is LOWERCASE uuid text, and `accountId` must be in it
 *   - at least one further segment follows, each matching PLAIN_SEGMENT_PATTERN
 *     (so the last, file, segment is never empty and there is no trailing slash)
 */
export function invoicePathBelongsToAccount(
  path: unknown,
  accountId: unknown,
): boolean {
  if (typeof path !== 'string' || typeof accountId !== 'string') return false;
  if (!UUID_PATTERN.test(accountId)) return false;

  const segments = path.split('/');
  if (segments.length < 2) return false;

  const first = segments[0]!;
  if (!ACCOUNT_SEGMENT_PATTERN.test(first)) return false;
  if (first.toLowerCase() !== accountId) return false;

  return segments.slice(1).every((segment) => PLAIN_SEGMENT_PATTERN.test(segment));
}

/**
 * Path check for the email-attachments bucket. The ingest route
 * (apps/web/app/api/email/ingest/route.ts) writes `{account_id}/{email_id}/{file_name}`
 * where file_name is whatever the sender's mail client called the attachment, so the
 * file segment cannot use the strict allow-list above: spaces, unicode, parentheses
 * and the like are normal there.
 *
 * Therefore this check is exact where the route is exact and permissive only where the
 * route is:
 *   - first segment is the email's account id (case-insensitive, canonical lowercase)
 *   - second segment is the email's own id
 *   - one or more file segments. Each must contain no '%', no backslash and no control
 *     character, and must not be a dot segment once a URL parser has had its way with it:
 *     cut the segment at its first '?' or '#' (a URL ends the path there, so `..?x` is the
 *     dot segment `..`), strip trailing spaces, and refuse if what is left is empty, '.'
 *     or '..'.
 * Ordinary names such as `Invoice #12.pdf`, `Rechnung?.pdf`, `Faktura (1).pdf` and CJK
 * names pass. A name made only of a suffix, like `#12.pdf`, is refused.
 */
export function emailAttachmentPathBelongsToEmail(
  path: unknown,
  accountId: unknown,
  emailId: unknown,
): boolean {
  if (
    typeof path !== 'string' ||
    typeof accountId !== 'string' ||
    typeof emailId !== 'string'
  ) {
    return false;
  }
  if (!UUID_PATTERN.test(accountId) || !UUID_PATTERN.test(emailId)) return false;

  const segments = path.split('/');
  if (segments.length < 3) return false;

  const first = segments[0]!;
  const second = segments[1]!;
  if (!ACCOUNT_SEGMENT_PATTERN.test(first) || first.toLowerCase() !== accountId) {
    return false;
  }
  if (second.toLowerCase() !== emailId) return false;

  return segments.slice(2).every((segment) => {
    // eslint-disable-next-line no-control-regex
    if (/[%\\\u0000-\u001f\u007f]/.test(segment)) return false;
    const effective = segment.split(/[?#]/)[0]!.replace(/ +$/, '');
    return effective !== '' && effective !== '.' && effective !== '..';
  });
}

/**
 * Marker written at the start of processing_notes when a row has been taken out of the
 * background queue. invoice_status has no error value, and adding one would be a type
 * migration with UI consequences, so a note prefix is the terminal marker:
 * process-pending-invoices skips rows whose notes start with it. Recovery: a halted row
 * can be put back only by a direct authenticated call to process-invoice (it overwrites
 * processing_notes when it starts) or by service-role SQL that clears the note. The
 * in-app retry action does NOT do this: it was already non-functional and is left so.
 */
export const HALTED_NOTE_PREFIX = 'HALTED:';

/**
 * PostgREST or() filter that keeps rows NOT halted. NULL notes must be listed
 * explicitly: `not.like` on NULL is NULL, which would drop every fresh row. Built from
 * HALTED_NOTE_PREFIX so the filter and isHaltedNote can never disagree. The value is
 * double-quoted because it contains a colon, which PostgREST documents as needing quotes
 * inside filter values. NOT yet confirmed against the deployed PostgREST: it needs a staging
 * run, because a misparsed filter would fail the pending SELECT for every tenant.
 */
export const NOT_HALTED_FILTER = `processing_notes.is.null,processing_notes.not.like."${HALTED_NOTE_PREFIX}*"`;

export function haltedNote(reason: string): string {
  return `${HALTED_NOTE_PREFIX} ${reason}`.slice(0, 500);
}

export function isHaltedNote(notes: unknown): boolean {
  return typeof notes === 'string' && notes.startsWith(HALTED_NOTE_PREFIX);
}

/**
 * Is a storage download failure permanent (retrying cannot help) or transient?
 *
 * Only a client-class error counts as permanent: object not found, or another 4xx other
 * than 401, 408 and 429. A 5xx, a timeout, throttling, a network failure, a 401 (bad
 * credentials, a systemic problem) and anything unrecognised are transient, so the next
 * run retries instead of halting the row for good.
 *
 * THE SHAPE THAT ACTUALLY ARRIVES. storage-js download() calls get(..., { noResolveJson:
 * true }) and its handleError only builds a StorageApiError when resolving JSON, so every
 * HTTP error on a download is a StorageUnknownError { message: '{}', originalError:
 * <the fetch Response> }. The status therefore lives on `originalError.status`, not on the
 * error itself. This was checked against storage-js 2.93.1 on disk. The functions import
 * 2.39.3 from esm.sh, which could not be checked here: its shapes need a staging run.
 * Codes are read from `status`/`statusCode` on the error and on `originalError`; an older
 * storage server answers a missing object with HTTP 400 and statusCode '404', so both
 * fields count. A server-class value anywhere wins over a client one. A network failure has
 * no status anywhere and is transient.
 */
export function classifyStorageDownloadError(
  error: unknown,
): 'permanent' | 'transient' {
  if (!error || typeof error !== 'object') return 'transient';

  type Carrier = { status?: unknown; statusCode?: unknown; message?: unknown };
  const candidate = error as Carrier & { originalError?: unknown };
  const original =
    candidate.originalError && typeof candidate.originalError === 'object'
      ? (candidate.originalError as Carrier)
      : undefined;

  const codes: number[] = [];
  for (const raw of [
    candidate.status,
    candidate.statusCode,
    original?.status,
    original?.statusCode,
  ]) {
    if (typeof raw === 'number' && Number.isInteger(raw)) codes.push(raw);
    else if (typeof raw === 'string' && /^\d{3}$/.test(raw)) codes.push(Number(raw));
  }

  const isTransientCode = (code: number) =>
    code >= 500 || code === 401 || code === 408 || code === 429;
  if (codes.some(isTransientCode)) return 'transient';

  if (codes.some((code) => code >= 400 && code < 500)) return 'permanent';

  if (
    typeof candidate.message === 'string' &&
    /object not found|not[_ ]found/i.test(candidate.message)
  ) {
    return 'permanent';
  }

  return 'transient';
}

/**
 * How process-pending-invoices should read an HTTP status from process-invoice.
 *
 * permanent  403, 413, 422 only: the refusal is a property of the row, retrying cannot help
 * auth       401: the service credentials were rejected. This is systemic, not a property
 *            of any row, so the batch must stop and nothing may be halted
 * transient  everything else (404, 400, 408, 429, 5xx, unknown): retried next run
 */
export function classifyProcessInvoiceStatus(
  status: unknown,
): 'permanent' | 'auth' | 'transient' {
  if (status === 401) return 'auth';
  if (status === 403 || status === 413 || status === 422) return 'permanent';
  return 'transient';
}

export interface InvoiceFileRow {
  id: string;
  account_id: string;
  file_path: string | null;
}

export interface InvoiceRequestBody {
  invoiceId?: unknown;
  accountId?: unknown;
  storagePath?: unknown;
}

export type DownloadDecision =
  | { ok: true; accountId: string; storagePath: string }
  // terminal: the refusal is a property of the ROW (no file, or a path that fails the
  // shape test), so retrying it can never succeed and the background queue must drop it.
  // A refusal caused only by a mismatching request body is not terminal.
  | { ok: false; status: number; error: string; terminal: boolean };

/**
 * Decide whether the service role may download the file of `row`, and which path
 * to download. The path and the account come from the ROW. A body that supplies a
 * different accountId or storagePath is rejected rather than silently overridden,
 * so a caller that is confused or hostile gets a clear refusal and no download.
 */
export function decideInvoiceDownload(
  row: InvoiceFileRow | null,
  body: InvoiceRequestBody,
): DownloadDecision {
  if (!row) {
    return { ok: false, status: 404, error: 'Invoice not found', terminal: false };
  }

  if (!row.file_path) {
    return {
      ok: false,
      status: 422,
      error: 'Invoice has no file to process',
      terminal: true,
    };
  }

  if (!invoicePathBelongsToAccount(row.file_path, row.account_id)) {
    return {
      ok: false,
      status: 403,
      error: 'Invoice file path does not belong to the invoice account',
      terminal: true,
    };
  }

  if (body.accountId !== undefined && body.accountId !== row.account_id) {
    return {
      ok: false,
      status: 403,
      error: 'accountId does not match the invoice',
      terminal: false,
    };
  }

  if (body.storagePath !== undefined && body.storagePath !== row.file_path) {
    return {
      ok: false,
      status: 403,
      error: 'storagePath does not match the invoice file',
      terminal: false,
    };
  }

  return { ok: true, accountId: row.account_id, storagePath: row.file_path };
}

/** Constant-time string comparison (no early exit on the first differing byte). */
export function timingSafeEqualStrings(a: string, b: string): boolean {
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;

  for (let i = 0; i < length; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }

  return diff === 0;
}

export type Caller =
  | { kind: 'service' }
  | { kind: 'user'; token: string }
  | { kind: 'anonymous' };

/**
 * Classify the caller from the Authorization header.
 *
 * `service`   the bearer token IS the service role key. This is the platform
 *             invoking itself (process-pending-invoices). It is allowed because
 *             that job only ever forwards the invoice id and the function derives
 *             the path from the row.
 * `user`      some other bearer token. The caller MUST still verify it with
 *             auth.getUser(token) and check the permission; this function does
 *             not and cannot say the token is genuine. The anon key lands here
 *             and is rejected by getUser, because it names no user.
 * `anonymous` no usable Authorization header.
 *
 * This does not rely on the gateway's JWT check: the repository's deploy workflow
 * ships these functions with --no-verify-jwt, so the gateway verifies nothing.
 */
export function classifyCaller(
  authorizationHeader: string | null | undefined,
  serviceRoleKeys: Array<string | null | undefined>,
): Caller {
  const header = (authorizationHeader ?? '').trim();
  const match = /^Bearer\s+(\S+)$/i.exec(header);

  if (!match) return { kind: 'anonymous' };

  const token = match[1]!;

  for (const key of serviceRoleKeys) {
    if (key && timingSafeEqualStrings(token, key)) {
      return { kind: 'service' };
    }
  }

  return { kind: 'user', token };
}

/**
 * A verified user may process an invoice when they are the owner of a personal
 * account that is the invoice's account (account_id = auth.uid(), the shape the
 * invoices RLS policies already honour), or when has_permission(user, account,
 * 'invoices.process') is true, which is the permission uploadInvoiceFilesAction
 * asserts.
 */
export function isUserAuthorizedForInvoice(
  userId: string | null | undefined,
  invoiceAccountId: string,
  hasProcessPermission: boolean | null | undefined,
): boolean {
  if (!userId) return false;
  if (userId === invoiceAccountId) return true;
  return hasProcessPermission === true;
}

export type PendingScopeDecision =
  | { ok: true; accountId: string | null }
  | { ok: false; status: 400; error: string };

/**
 * Which account may a process-pending-invoices request touch, as far as the REQUEST
 * BODY goes? (Whether the caller may touch it is a separate, I/O backed check.)
 *
 * service   the platform's own scheduled call. accountId is optional: absent means
 *           "every account". If present it must still be a uuid.
 * user      accountId is REQUIRED. A user token must never be able to say "everyone",
 *           which is the cross-tenant read this closes. Missing or malformed is a 400
 *           (the request is wrong, and the caller is already authenticated, so the
 *           answer reveals nothing about any account). A well formed accountId the user
 *           has no permission on is a 403, decided by the caller of this function.
 *
 * The account id is compared lowercase (canonical form), not stored that way.
 */
export function decidePendingScope(
  callerKind: 'service' | 'user',
  requestedAccountId: unknown,
): PendingScopeDecision {
  if (requestedAccountId === undefined || requestedAccountId === null) {
    return callerKind === 'service'
      ? { ok: true, accountId: null }
      : { ok: false, status: 400, error: 'accountId is required' };
  }

  if (
    typeof requestedAccountId !== 'string' ||
    !UUID_PATTERN.test(requestedAccountId.toLowerCase())
  ) {
    return { ok: false, status: 400, error: 'accountId must be a uuid' };
  }

  return { ok: true, accountId: requestedAccountId.toLowerCase() };
}
