import {
  classifyCaller,
  decideInvoiceDownload,
  isUserAuthorizedForInvoice,
  UUID_PATTERN,
} from './invoice-ownership.ts';
import type { Caller, InvoiceFileRow, InvoiceRequestBody } from './invoice-ownership.ts';

/**
 * The gate in front of process-invoice: who is calling, may they touch this invoice, and
 * which file may be downloaded. Kept out of index.ts, with its I/O injected, so Vitest can
 * prove the gate is wired and not merely that its pure helpers are correct.
 *
 * Order matters and is part of the contract: anonymous (401), unverifiable token (401),
 * bad invoiceId (400), row lookup (500), user not allowed on the row's account (403, the
 * same answer as for a missing row), then decideInvoiceDownload (row is the only source of
 * the account and the path).
 */

export interface InvoiceGuardDeps {
  /** Every env value that may hold the service role key (unset ones may be undefined). */
  serviceRoleKeys: Array<string | null | undefined>;
  /** auth.getUser(token): the verified user id, or null. */
  getUser(token: string): Promise<string | null>;
  fetchInvoiceRow(
    invoiceId: string,
  ): Promise<{ row: InvoiceFileRow | null; error: unknown }>;
  /** has_permission(user, account, 'invoices.process'). */
  hasProcessPermission(userId: string, accountId: string): Promise<boolean>;
}

export type InvoiceGuardResult =
  | {
      ok: true;
      caller: Caller;
      invoiceId: string;
      accountId: string;
      storagePath: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
      caller: Caller;
      /** Present only when the refusal is a property of the (authorised) row itself. */
      terminalRowId?: string;
    };

export async function guardInvoiceRequest(
  authorizationHeader: string | null | undefined,
  requestData: (InvoiceRequestBody & { invoiceId?: unknown }) | null | undefined,
  deps: InvoiceGuardDeps,
): Promise<InvoiceGuardResult> {
  // 1. Who is calling? Decided before the database is touched. The deploy workflow
  //    ships process-invoice with --no-verify-jwt, so the gateway proves nothing and
  //    the checks here are the only authentication there is.
  const caller = classifyCaller(authorizationHeader, deps.serviceRoleKeys);

  if (caller.kind === 'anonymous') {
    return { ok: false, status: 401, error: 'Authentication required', caller };
  }

  let callerUserId: string | null = null;
  if (caller.kind === 'user') {
    // getUser(token) asks the auth server; it rejects the anon key (no user) and
    // any forged or expired token.
    callerUserId = await deps.getUser(caller.token);
    if (!callerUserId) {
      return { ok: false, status: 401, error: 'Invalid or expired credentials', caller };
    }
  }

  // 2. Which invoice, and which file? Both come from the row.
  const requestedInvoiceId = requestData?.invoiceId;
  if (typeof requestedInvoiceId !== 'string' || !UUID_PATTERN.test(requestedInvoiceId)) {
    return { ok: false, status: 400, error: 'invoiceId must be a uuid', caller };
  }

  const { row: invoiceRow, error: invoiceFetchError } =
    await deps.fetchInvoiceRow(requestedInvoiceId);

  if (invoiceFetchError) {
    console.error('Error fetching invoice row:', invoiceFetchError);
    return { ok: false, status: 500, error: 'Failed to load invoice', caller };
  }

  // A user caller must be allowed to process invoices on this row's account. A missing
  // row and a row the caller may not touch get the SAME response, so this endpoint
  // cannot be used to probe whether an invoice id exists. The platform's own batch job
  // (service role) is exempt: it forwards only the id.
  if (caller.kind === 'user') {
    let userMayProcess = false;

    if (invoiceRow) {
      let hasProcessPermission: boolean | null = null;
      if (callerUserId !== invoiceRow.account_id) {
        hasProcessPermission = await deps.hasProcessPermission(
          callerUserId as string,
          invoiceRow.account_id,
        );
      }

      userMayProcess = isUserAuthorizedForInvoice(
        callerUserId,
        invoiceRow.account_id,
        hasProcessPermission,
      );
    }

    if (!userMayProcess) {
      return {
        ok: false,
        status: 403,
        error: 'Invoice not found or you do not have permission to process it',
        caller,
      };
    }
  }

  const decision = decideInvoiceDownload(invoiceRow, requestData ?? {});
  if (!decision.ok) {
    return {
      ok: false,
      status: decision.status,
      error: decision.error,
      caller,
      // A refusal that is a property of the row (no file, or a path that fails the shape
      // test) can never succeed on retry; the caller takes the row out of the queue. The
      // caller is already authorized here.
      terminalRowId: decision.terminal && invoiceRow ? invoiceRow.id : undefined,
    };
  }

  return {
    ok: true,
    caller,
    invoiceId: requestedInvoiceId,
    accountId: decision.accountId,
    storagePath: decision.storagePath,
  };
}
