import {
  classifyCaller,
  classifyProcessInvoiceStatus,
  decidePendingScope,
  haltedNote,
  invoicePathBelongsToAccount,
  isUserAuthorizedForInvoice,
  NOT_HALTED_FILTER,
} from '../_shared/invoice-ownership.ts';

/**
 * Request handling for process-pending-invoices, kept apart from index.ts so it can be
 * run under Vitest with injected dependencies (no Deno, no network). index.ts only
 * wires the real Supabase client in.
 *
 * Who may call. The deploy workflow ships this function with --no-verify-jwt, and an
 * anon-key bearer is a valid JWT anyway, so the gateway proves nothing and this handler
 * is the only authentication there is:
 *   - the service role key as bearer: the platform's own scheduled call, any account
 *   - a user token that auth.getUser() accepts AND that holds invoices.process on the
 *     account named in the body (accountId is required for a user); only that
 *     account's rows are selected, processed and returned
 *   - anything else: 401 with no detail, or 403 for a valid user who is not allowed
 */

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
};

const DEFAULT_BATCH_SIZE = 5;
const MAX_BATCH_SIZE = 20; // same bound the web action validates

interface ProcessBatchRequest {
  batchSize?: unknown; // Number of invoices to process in this run
  accountId?: unknown; // Process only this account (required for a user caller)
}

// The surface of the Supabase client this handler uses. Loose on purpose: the query
// builder is a long chain, and the tests supply a fake.
export interface PendingInvoicesClient {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from(table: string): any;
  functions: {
    invoke(
      name: string,
      options: { body: unknown },
    ): Promise<{ data: unknown; error: { message: string } | null }>;
  };
}

export interface PendingInvoicesDeps {
  /** Every env value that may hold the service role key (unset ones may be undefined). */
  serviceRoleKeys: Array<string | null | undefined>;
  createClient(): PendingInvoicesClient;
  /** auth.getUser(token): the verified user id, or null for a forged, expired or anon token. */
  getUser(client: PendingInvoicesClient, token: string): Promise<string | null>;
  /** has_permission(user, account, 'invoices.process'). */
  hasProcessPermission(
    client: PendingInvoicesClient,
    userId: string,
    accountId: string,
  ): Promise<boolean>;
  /** Pause between invoices. Injected so tests do not wait. */
  sleep?(ms: number): Promise<void>;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function resolveBatchSize(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return DEFAULT_BATCH_SIZE;
  return Math.min(Math.max(raw, 1), MAX_BATCH_SIZE);
}

export async function handleProcessPendingInvoices(
  req: Request,
  deps: PendingInvoicesDeps,
): Promise<Response> {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // 1. Who is calling? Decided before the database is touched and before the body is
    //    read, so an unauthenticated caller learns nothing, not even a validation error.
    const caller = classifyCaller(
      req.headers.get('Authorization'),
      deps.serviceRoleKeys,
    );

    if (caller.kind === 'anonymous') {
      return json({ error: 'Unauthorized' }, 401);
    }

    const supabaseClient = deps.createClient();

    let callerUserId: string | null = null;
    if (caller.kind === 'user') {
      callerUserId = await deps.getUser(supabaseClient, caller.token);
      if (!callerUserId) {
        return json({ error: 'Unauthorized' }, 401);
      }
    }

    const body = (await req.json().catch(() => ({}))) as ProcessBatchRequest | null;
    const requested = body && typeof body === 'object' ? body : {};
    const batchSize = resolveBatchSize(requested.batchSize);

    // 2. Which account? A user must name one and must hold invoices.process on it.
    const scope = decidePendingScope(
      caller.kind === 'service' ? 'service' : 'user',
      requested.accountId,
    );
    if (!scope.ok) {
      return json({ error: scope.error }, scope.status);
    }
    const accountId = scope.accountId;

    if (caller.kind === 'user') {
      // decidePendingScope guarantees accountId is set for a user.
      const scopedAccountId = accountId as string;
      let hasProcessPermission: boolean | null = null;
      if (callerUserId !== scopedAccountId) {
        hasProcessPermission = await deps.hasProcessPermission(
          supabaseClient,
          callerUserId as string,
          scopedAccountId,
        );
      }

      if (!isUserAuthorizedForInvoice(callerUserId, scopedAccountId, hasProcessPermission)) {
        return json({ error: 'Forbidden' }, 403);
      }
    }

    console.log('Processing pending invoices batch:', { batchSize, accountId });

    // Find invoices that need processing:
    // - status = 'received' (newly uploaded)
    // - file_path is set (file has been uploaded to storage)
    // - not HALTED: a row that was refused or failed for a reason retrying cannot fix is
    //   marked in processing_notes (invoice_status has no error value) and must not be
    //   re-selected, or the five oldest such rows would starve every other tenant.
    let query = supabaseClient
      .from('invoices')
      .select('id, account_id, file_path, file_name')
      .eq('status', 'received')
      .not('file_path', 'is', null)
      .or(NOT_HALTED_FILTER)
      .order('created_at', { ascending: true })
      .limit(batchSize);

    if (accountId) {
      query = query.eq('account_id', accountId);
    }

    const { data: fetchedInvoices, error: fetchError } = await query;

    if (fetchError) {
      console.error('Error fetching pending invoices:', fetchError);
      return json({ error: 'Failed to fetch pending invoices' }, 500);
    }

    // Belt and braces: a scoped request only ever works on rows of its own account,
    // whatever the query returned.
    const pendingInvoices = (fetchedInvoices ?? []).filter(
      (invoice: { account_id: string }) =>
        !accountId || String(invoice.account_id).toLowerCase() === accountId,
    );

    if (pendingInvoices.length === 0) {
      console.log('No pending invoices to process');
      return json({
        success: true,
        processed: 0,
        message: 'No pending invoices',
      });
    }

    console.log(`Found ${pendingInvoices.length} invoices to process`);

    const sleep =
      deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

    // Process each invoice sequentially to avoid overwhelming the system
    const results = [];
    let abortedForAuth = false;
    for (const invoice of pendingInvoices) {
      try {
        // A path that fails the allow-list is never forwarded. Take the row out of the
        // queue instead of asking process-invoice to refuse it again on every run.
        if (!invoicePathBelongsToAccount(invoice.file_path, invoice.account_id)) {
          console.error(`Skipping invoice ${invoice.id}: file_path is not under its account`);
          await supabaseClient
            .from('invoices')
            .update({
              status: 'received',
              processing_notes: haltedNote('Invoice file path does not belong to the invoice account'),
              last_modified: new Date().toISOString(),
            })
            .eq('id', invoice.id);

          results.push({
            invoiceId: invoice.id,
            fileName: invoice.file_name,
            success: false,
            error: 'Invoice file path does not belong to the invoice account',
          });
          continue;
        }

        console.log(`Processing invoice ${invoice.id}...`);

        // Call the process-invoice function for this invoice
        const { error: processError } = await supabaseClient.functions.invoke(
          'process-invoice',
          {
            // Only the id is sent. process-invoice reads the account and the file path
            // from the invoices row itself and checks that the path belongs to that
            // account, so there is no path here for anyone to substitute.
            body: {
              invoiceId: invoice.id,
              priority: 'normal',
              source: 'background_job',
            },
          }
        );

        if (processError) {
          console.error(`Failed to process invoice ${invoice.id}:`, processError);

          const failureStatus = (processError as { context?: { status?: number } })
            ?.context?.status;
          const failureClass = classifyProcessInvoiceStatus(failureStatus);

          // 401: process-invoice rejected the service credentials. That says nothing about
          // this invoice, and the next one will fail the same way. Stop the batch and write
          // nothing for this or any later row, otherwise a key rotation or an env-name drift
          // would mark every tenant's pending invoices as failed in a single run. Rows
          // earlier in this batch may already have been processed or halted.
          if (failureClass === 'auth') {
            console.error(
              'ABORTING BATCH: process-invoice answered 401 to the service role call. ' +
                'Check SUPABASE_SERVICE_ROLE_KEY / NEXT_SUPABASE_SERVICE_ROLE_KEY on both functions. ' +
                'Batch stopped: this invoice and the rest of the batch were not touched; ' +
                'earlier invoices in this batch may already have been processed or halted.',
            );
            abortedForAuth = true;
            break;
          }

          results.push({
            invoiceId: invoice.id,
            fileName: invoice.file_name,
            success: false,
            error: processError.message,
          });

          // Mark invoice as errored. ONLY 403, 413 and 422 are permanent and HALTED (the row
          // itself is the problem); 404, other 4xx, 5xx and unknown stay retryable. Never
          // overwrite a note process-invoice already HALTED.
          const failureNote = `Background processing failed: ${processError.message}`;

          await supabaseClient
            .from('invoices')
            .update({
              status: 'received',
              processing_notes:
                failureClass === 'permanent' ? haltedNote(failureNote) : failureNote,
              last_modified: new Date().toISOString(),
            })
            .eq('id', invoice.id)
            .or(NOT_HALTED_FILTER);
        } else {
          console.log(`Successfully processed invoice ${invoice.id}`);
          results.push({
            invoiceId: invoice.id,
            fileName: invoice.file_name,
            success: true,
          });
        }

        // Add a small delay between processing to avoid overwhelming the system
        await sleep(1000);
      } catch (error) {
        console.error(`Unexpected error processing invoice ${invoice.id}:`, error);
        results.push({
          invoiceId: invoice.id,
          fileName: invoice.file_name,
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    if (abortedForAuth) {
      return json(
        {
          success: false,
          error: 'process-invoice rejected the service credentials (401); batch stopped',
          processed: results.length,
          results,
        },
        502,
      );
    }

    const successCount = results.filter(r => r.success).length;
    const failureCount = results.filter(r => !r.success).length;

    console.log(`Batch processing complete: ${successCount} succeeded, ${failureCount} failed`);

    return json({
      success: true,
      processed: results.length,
      succeeded: successCount,
      failed: failureCount,
      results,
    });
  } catch (error) {
    // Detail goes to the log, never to the caller: this can run before the caller is
    // known to be allowed anything.
    console.error('Error in batch processor:', error);
    return json({ error: 'Internal server error' }, 500);
  }
}
