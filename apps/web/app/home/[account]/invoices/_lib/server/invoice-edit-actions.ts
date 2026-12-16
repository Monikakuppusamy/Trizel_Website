'use server';

/**
 * Phase 50 (Plan 50-03) — Section-level server actions for inline invoice
 * editing on `/home/[account]/invoices/[id]`.
 *
 * Exposes 8 enhanceAction definitions (one per editable section). Every
 * action follows the same lifecycle:
 *
 *   1. Load the invoice row.
 *   2. gateInvoiceEdit — status gate (D-02) + permission gate (D-07).
 *   3. Diff old vs new via `diffFields`.
 *   4. Persist DB update (only changed fields).
 *   5. Write per-field audit rows via `writeUserCorrectionAudit`
 *      (is_user_correction=true, D-05).
 *   6. rerunValidationSafe — synchronous re-validation; logs on failure
 *      but never rolls back the save (D-03 + CONTEXT Q#7).
 *   7. revalidatePath the invoice detail page.
 *
 * Vendor-name-triggered rate-card rematch is intentionally NOT wired here;
 * plan 50-04 inserts that call between step 5 (audit) and step 6
 * (validation) so that the re-validation sees the new vendor assignment
 * (I-04 ordering).
 *
 * B-03: explicit (non-generic) action definitions. An earlier proposal used
 * a generic `buildJsonbSectionAction<S extends z.ZodObject<…>>` factory; we
 * rejected it because the extend-derived shape was not assignable to the
 * factory's bound. The shared bits live in `applyJsonbSectionUpdate` (a
 * plain helper, not a generic factory).
 *
 * W-02: `currencyCode` is resolved to `currency_id` inside the action via
 * `resolveCurrencyIdByCode`. Unknown codes resolve to `null` and the
 * action silently skips the currency_id update — no UUID leaks into the
 * wire format and no FK integrity violation is possible.
 */

import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import type { Database } from '~/lib/database.types';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { createRateValidationService } from '@kit/team-accounts/server/services';

import { isStatusEditable } from './check-invoice-editable';
import {
  diffFields,
  writeUserCorrectionAudit,
} from './audit-trail-helpers';
// Plan 50-04 D-04: rate-card rematch when vendor_name changes. The hook is
// invoked inside updateInvoiceHeaderAction AFTER the per-field audit writes
// and BEFORE the synchronous validation re-run (I-04 ordering) — see the
// inline comment block in updateInvoiceHeaderAction for the rationale.
import { retryVendorMatchingAction } from './vendor-matching-actions';
import {
  UpdateInvoiceContainerSchema,
  UpdateInvoiceExchangeSchema,
  UpdateInvoiceHeaderSchema,
  UpdateInvoiceLineItemsSchema,
  UpdateInvoiceMultiCurrencySchema,
  UpdateInvoicePurchaseOrdersSchema,
  UpdateInvoiceRouteSchema,
  UpdateInvoiceTaxSchema,
  UpdateInvoiceVoyageSchema,
} from '../schemas/invoice-edit.schema';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface InvoiceRow {
  id: string;
  account_id: string;
  status: string;
  extracted_data: unknown;
  currency_id: string | null;
}

// ---------------------------------------------------------------------------
// gateInvoiceEdit — status + permission gates
// ---------------------------------------------------------------------------

/**
 * Loads the invoice row and applies the two gates required by every section
 * save action:
 *   - D-02: status must be in EDITABLE_STATUSES (received / validated /
 *     discrepancy_found). Terminal statuses (approved / paid / disputed /
 *     processing) throw "Invoice is <status> and cannot be edited".
 *   - D-07: caller must have `invoices.process` permission on the account.
 *
 * Throws on any failure so the action body never has to defensively check
 * the result.
 */
async function gateInvoiceEdit(
  client: SupabaseClient<Database>,
  userId: string,
  invoiceId: string,
): Promise<InvoiceRow> {
  const { data: invoice, error } = await client
    .from('invoices')
    .select(
      'id, account_id, status, extracted_data, currency_id',
    )
    .eq('id', invoiceId)
    .single();

  if (error || !invoice) {
    throw new Error('Invoice not found');
  }

  const status = (invoice as { status: string }).status;
  if (!isStatusEditable(status)) {
    throw new Error(`Invoice is ${status} and cannot be edited`);
  }

  const { data: hasPerm } = await client.rpc('has_permission', {
    user_id: userId,
    account_id: (invoice as { account_id: string }).account_id,
    permission_name: 'invoices.process',
  });

  if (!hasPerm) {
    throw new Error('You do not have permission to edit this invoice');
  }

  return invoice as InvoiceRow;
}

// ---------------------------------------------------------------------------
// rerunValidationSafe — sync validation re-run, swallow errors
// ---------------------------------------------------------------------------

/**
 * Re-validates the invoice synchronously after a section save (D-03).
 * Per CONTEXT Q#7, validation failures MUST NOT roll back the user's
 * correction — the save commits regardless and the failure is logged for
 * ops to follow up.
 *
 * Plan 50-15 (proper fix): re-enabled after rate-validation.service.ts was
 * reworked to be read-only on invoice_line_items. There is no longer a
 * race between this call and the user-authored INSERT/UPDATE/DELETE
 * inside updateInvoiceLineItemsAction — the service now persists verdicts
 * only to line_item_validations / invoice_validation_results.
 */
async function rerunValidationSafe(
  client: SupabaseClient<Database>,
  invoiceId: string,
  accountId: string,
): Promise<void> {
  try {
    // Reset cached validation state so the service re-computes verdicts
    // against the freshly saved invoice rather than serving stale results.
    await client.rpc('force_refresh_validation', { p_invoice_id: invoiceId });
    const validationService = createRateValidationService(client);
    await validationService.validateInvoice(invoiceId, accountId);
  } catch (validationError) {
    const logger = await getLogger();
    logger.error(
      {
        invoiceId,
        accountId,
        error: validationError,
        name: 'invoices.edit.validation',
      },
      'Validation re-run failed after edit; user save kept',
    );
  }
}

// ---------------------------------------------------------------------------
// W-02 — currency-code resolver
// ---------------------------------------------------------------------------

/**
 * Resolve a 3-letter ISO currency code (AUD, USD, …) to a `currencies.id`
 * UUID. Returns `null` if the code does not match any row — callers should
 * skip the `currency_id` update in that case rather than write NULL (which
 * would violate the foreign key constraint on `invoices.currency_id` if the
 * column were declared NOT NULL in a future migration, and is also a worse
 * UX than silently doing nothing).
 *
 * Lookup is case-insensitive (the code is uppercased before the SELECT).
 */
async function resolveCurrencyIdByCode(
  client: SupabaseClient<Database>,
  code: string,
): Promise<string | null> {
  const { data } = await client
    .from('currencies')
    .select('id')
    .eq('currency_code', code.toUpperCase())
    .maybeSingle();
  return (data as { id: string } | null)?.id ?? null;
}

// ===========================================================================
// HEADER
// ===========================================================================

export const updateInvoiceHeaderAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const invoice = await gateInvoiceEdit(client, user.id, data.invoiceId);

    // Load the columns we may diff against. The mock + RLS both apply here.
    // `vendor_name` is NOT a direct column on `invoices` — it lives in the
    // `extracted_data` JSONB (alongside other AI-extracted text fields).
    // Reading + writing it goes through the JSONB blob; the audit trail still
    // records it as a logical "field" so the corrected badge works.
    const { data: oldRow } = await client
      .from('invoices')
      .select(
        'invoice_number, invoice_date, bol_date, total_amount, currency_id, extracted_data',
      )
      .eq('id', data.invoiceId)
      .single();

    if (!oldRow) {
      throw new Error('Invoice row vanished between gate and read');
    }

    // W-02: resolve currencyCode → currency_id if the payload carries it.
    let resolvedCurrencyId: string | null | undefined = undefined;
    if (data.currencyCode !== undefined) {
      resolvedCurrencyId = await resolveCurrencyIdByCode(
        client,
        data.currencyCode,
      );
      // Unknown code → null → skip currency update (silent, by design).
    }

    // Build the proposed new row in DB column shape — direct columns only.
    // vendor_name is handled separately via extracted_data JSONB merge below.
    const newRow: Record<string, unknown> = {
      invoice_number: data.invoiceNumber,
      invoice_date: data.invoiceDate,
      bol_date: data.bolDate,
      total_amount: data.totalAmount,
    };
    if (resolvedCurrencyId) {
      newRow.currency_id = resolvedCurrencyId;
    }

    const diffKeys = [
      'invoice_number',
      'invoice_date',
      'bol_date',
      'total_amount',
    ];
    if (resolvedCurrencyId) diffKeys.push('currency_id');

    const changes = diffFields(
      oldRow as Record<string, unknown>,
      newRow,
      diffKeys,
    );

    // Persist only the columns that actually changed.
    if (changes.length > 0) {
      const updatePayload: Record<string, unknown> = {
        updated_by: user.id,
      };
      for (const c of changes) {
        updatePayload[c.field] = c.newValue;
      }
      const updateRes = (await client
        .from('invoices')
        .update(updatePayload)
        .eq('id', data.invoiceId)) as { error: { message: string } | null };
      if (updateRes?.error) {
        throw new Error(
          `Failed to update invoice header: ${updateRes.error.message}`,
        );
      }
    }

    // Handle vendor_name via extracted_data JSONB merge — it lives in
    // `invoices.extracted_data.vendor_name`, NOT as a direct column. The
    // existing detail view reads it from there (see invoice-detail-view-client.tsx:
    // enhancedExtractedData.vendor_name). Audit trail still records it as a
    // changed "field" so the corrected badge picks it up.
    const allChanges = [...changes];
    if (data.vendorName !== undefined) {
      const oldExtracted = ((oldRow as { extracted_data: unknown }).extracted_data ?? {}) as Record<string, unknown>;
      const oldVendor = (oldExtracted.vendor_name ?? null) as string | null;
      if (oldVendor !== data.vendorName) {
        const newExtracted: Record<string, unknown> = {
          ...oldExtracted,
          vendor_name: data.vendorName,
        };
        const vendorUpdateRes = (await client
          .from('invoices')
          .update({ extracted_data: newExtracted as unknown as never, updated_by: user.id })
          .eq('id', data.invoiceId)) as { error: { message: string } | null };
        if (vendorUpdateRes?.error) {
          throw new Error(
            `Failed to update vendor_name: ${vendorUpdateRes.error.message}`,
          );
        }
        allChanges.push({
          field: 'vendor_name',
          oldValue: oldVendor,
          newValue: data.vendorName,
        });
      }
    }

    // Per-field audit writes (D-05).
    await writeUserCorrectionAudit(client, {
      invoiceId: data.invoiceId,
      tableName: 'invoices',
      recordId: data.invoiceId,
      userId: user.id,
      changes: allChanges,
    });

    // Plan 50-04 D-04: conditional rate-card rematch — only when vendor_name
    // changed in this save. The diff list (allChanges) already records the
    // logical "vendor_name" change because the JSONB merge above appended it
    // when oldVendor !== data.vendorName. We re-derive the boolean from the
    // diff list rather than inspecting the payload directly so the rule
    // matches the audit log exactly (no payload-but-no-diff false positives).
    //
    // I-04 ordering: audit → rematch → validation. The rematch may set a new
    // vendor_account_id on the invoice; the subsequent rerunValidationSafe
    // must see that assignment so rate-card lookups bind to the corrected
    // vendor. forceRematch=true is hardcoded here (NEVER accepted from the
    // client payload) — per the threat model (T-50-04-01), the server is the
    // sole authority on when a rematch fires.
    //
    // Failure is non-fatal (mirrors rerunValidationSafe / CONTEXT Q#7):
    // a rematch outage MUST NOT roll back the user's vendor_name correction.
    const vendorNameChanged = allChanges.some((c) => c.field === 'vendor_name');
    if (vendorNameChanged) {
      try {
        await retryVendorMatchingAction(
          data.invoiceId,
          invoice.account_id,
          { forceRematch: true },
        );
      } catch (rematchErr) {
        const logger = await getLogger();
        logger.error(
          {
            invoiceId: data.invoiceId,
            accountId: invoice.account_id,
            error: rematchErr,
            name: 'invoices.edit.vendor-rematch',
          },
          'Vendor rematch failed after vendor_name change; save kept',
        );
      }
    }

    // Sync validation re-run (errors are logged, never thrown).
    await rerunValidationSafe(client, data.invoiceId, invoice.account_id);

    revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);
    return {
      success: true as const,
      changedFieldCount: allChanges.length,
      vendorRematched: vendorNameChanged,
    };
  },
  { auth: true, schema: UpdateInvoiceHeaderSchema },
);

// ===========================================================================
// LINE ITEMS (full CRUD — D-06)
// ===========================================================================

export const updateInvoiceLineItemsAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const invoice = await gateInvoiceEdit(client, user.id, data.invoiceId);

    const { data: existingRaw } = await client
      .from('invoice_line_items')
      .select(
        'id, line_number, description, quantity, unit_rate, total_amount, activity_id',
      )
      .eq('invoice_id', data.invoiceId);

    type ExistingLine = {
      id: string;
      line_number: number;
      description: string | null;
      quantity: number | null;
      unit_rate: number | null;
      total_amount: number | null;
      activity_id: string | null;
    };
    const existing = (existingRaw ?? []) as unknown as ExistingLine[];
    const existingById = new Map(existing.map((r) => [r.id, r] as const));

    // Plan 50-13 — id-OR-(description+quantity+rate) matching strategy.
    //
    // Legacy invoices' `extracted_data.line_items` JSONB rows lack `id`
    // (CurrencyLineItem did not carry `id` before Plan 50-13). A pure
    // id-based diff therefore degrades every save into DELETE+INSERT of the
    // entire invoice's line items (UAT Gap D regression). To protect those
    // invoices we fall back to a (description, quantity, rate) match key.
    //
    // Match key: `${description}__${quantity ?? ''}__${unit_rate ?? ''}`.
    // `line_number` is intentionally NOT in the key because AI extraction
    // can reassign it; the user is preserving the other fields verbatim on
    // a legacy edit.
    const fallbackKey = (r: {
      description?: string | null;
      quantity?: number | null;
      unit_rate?: number | null;
      rate?: number | null;
    }): string =>
      `${r.description ?? ''}__${r.quantity ?? ''}__${
        (r as { unit_rate?: number; rate?: number }).unit_rate ??
        r.rate ??
        ''
      }`;
    const existingByFallback = new Map(
      existing.map((r) => [fallbackKey(r), r] as const),
    );
    // Each existing id can only be claimed once; second payload row hitting
    // the same fallback key falls through to INSERT.
    const claimedExistingIds = new Set<string>();

    type ResolvedPayloadRow =
      | {
          kind: 'update';
          existingId: string;
          payload: (typeof data.lineItems)[number];
        }
      | { kind: 'insert'; payload: (typeof data.lineItems)[number] };
    const resolved: ResolvedPayloadRow[] = data.lineItems.map((l) => {
      if (l.id && existingById.has(l.id) && !claimedExistingIds.has(l.id)) {
        claimedExistingIds.add(l.id);
        return { kind: 'update', existingId: l.id, payload: l };
      }
      const key = fallbackKey({
        description: l.description,
        quantity: l.quantity,
        rate: l.rate,
      });
      const fb = existingByFallback.get(key);
      if (fb && !claimedExistingIds.has(fb.id)) {
        claimedExistingIds.add(fb.id);
        return { kind: 'update', existingId: fb.id, payload: l };
      }
      return { kind: 'insert', payload: l };
    });

    const toDelete = existing.filter((r) => !claimedExistingIds.has(r.id));
    const toInsert = resolved
      .filter((r) => r.kind === 'insert')
      .map((r) => r.payload);
    const toUpdate = resolved
      .filter(
        (r): r is Extract<ResolvedPayloadRow, { kind: 'update' }> =>
          r.kind === 'update',
      )
      .map((r) => ({ id: r.existingId, payload: r.payload }));

    // ---- DELETE -----------------------------------------------------------
    if (toDelete.length > 0) {
      const deleteRes = (await client
        .from('invoice_line_items')
        .delete()
        .in(
          'id',
          toDelete.map((r) => r.id),
        )) as { error: { message: string } | null };
      if (deleteRes?.error) {
        throw new Error(
          `Failed to delete line items: ${deleteRes.error.message}`,
        );
      }

      // Per-row DELETE audit rows. We do NOT call writeUserCorrectionAudit
      // here because that helper only emits the per-field UPDATE shape
      // (D-05 spec). DELETE rows use the same `is_user_correction=true`
      // flag but a snapshot-shaped `changed_data` payload so the reader
      // (audit trail UI) can render "row deleted" rather than per-field
      // diffs.
      const auditRows = toDelete.map((r) => ({
        invoice_id: data.invoiceId,
        table_name: 'invoice_line_items',
        record_id: r.id,
        action: 'DELETE',
        changed_data: { line_number: r.line_number, deleted_row: r },
        user_id: user.id,
        is_user_correction: true,
      }));
      const insertRes = (await client
        .from('invoice_audit_trail')
        .insert(auditRows)) as { error: { message: string } | null };
      if (insertRes?.error) {
        throw new Error(
          `Failed to write DELETE audit rows: ${insertRes.error.message}`,
        );
      }
    }

    // ---- INSERT -----------------------------------------------------------
    let insertedRowCount = 0;
    if (toInsert.length > 0) {
      const maxLineNumber = Math.max(
        0,
        ...existing.map((r) => r.line_number ?? 0),
      );
      const rows = toInsert.map((l, i) => ({
        invoice_id: data.invoiceId,
        line_number: maxLineNumber + i + 1,
        description: l.description,
        quantity: l.quantity,
        unit_rate: l.rate,
        total_amount: l.amount,
      }));
      const insertResult = (await client
        .from('invoice_line_items')
        .insert(rows)
        .select('id')) as {
        data: Array<{ id: string }> | null;
        error: { message: string } | null;
      };
      if (insertResult?.error) {
        throw new Error(
          `Failed to insert line items: ${insertResult.error.message}`,
        );
      }
      const inserted = insertResult?.data ?? [];
      insertedRowCount = inserted.length;

      const auditRows = inserted.map((r, idx) => ({
        invoice_id: data.invoiceId,
        table_name: 'invoice_line_items',
        record_id: r.id,
        action: 'INSERT',
        changed_data: { line_number: rows[idx]?.line_number, new_row: rows[idx] },
        user_id: user.id,
        is_user_correction: true,
      }));
      const auditRes = (await client
        .from('invoice_audit_trail')
        .insert(auditRows)) as { error: { message: string } | null };
      if (auditRes?.error) {
        throw new Error(
          `Failed to write INSERT audit rows: ${auditRes.error.message}`,
        );
      }
    }

    // ---- UPDATE -----------------------------------------------------------
    // For each edited row we diff once, persist the changed fields, and
    // write per-field audit rows via writeUserCorrectionAudit (one insert
    // call per row touched — D-05 per-field shape).
    let updatedRowCount = 0;
    for (const u of toUpdate) {
      const old = existingById.get(u.id)!;
      const l = u.payload;
      const newRow = {
        description: l.description,
        quantity: l.quantity,
        unit_rate: l.rate,
        total_amount: l.amount,
      };
      const changes = diffFields(
        old as unknown as Record<string, unknown>,
        newRow as unknown as Record<string, unknown>,
        ['description', 'quantity', 'unit_rate', 'total_amount'],
      );
      if (changes.length === 0) continue;

      const updateRes = (await client
        .from('invoice_line_items')
        .update(newRow)
        .eq('id', u.id)) as { error: { message: string } | null };
      if (updateRes?.error) {
        throw new Error(
          `Failed to update line item ${u.id}: ${updateRes.error.message}`,
        );
      }
      updatedRowCount += 1;

      await writeUserCorrectionAudit(client, {
        invoiceId: data.invoiceId,
        tableName: 'invoice_line_items',
        recordId: u.id,
        userId: user.id,
        changes,
      });
    }

    // ---- DUAL-WRITE: invoices.extracted_data.line_items JSONB -------------
    // Plan 50-13 — the UI (invoice-detail-view-client.tsx) reads line items
    // from `invoices.extracted_data.line_items`, NOT the relational table.
    // Mirror the canonical relational state back into the JSONB so a refresh
    // of the detail page shows what the user just saved.
    //
    // Sourced from the post-mutation state of the relational table: we
    // re-SELECT to pick up new ids assigned by Supabase, drop deleted rows,
    // and reflect the latest values from UPDATEs.
    const { data: postMutationRows, error: postSelectError } = await client
      .from('invoice_line_items')
      .select('id, line_number, description, quantity, unit_rate, total_amount')
      .eq('invoice_id', data.invoiceId);
    if (postSelectError) {
      throw new Error(
        `Failed to re-read line items after mutation: ${(postSelectError as { message: string }).message}`,
      );
    }

    type PostRow = {
      id: string;
      line_number: number;
      description: string | null;
      quantity: number | null;
      unit_rate: number | null;
      total_amount: number | null;
    };
    const post = ((postMutationRows ?? []) as unknown as PostRow[])
      // Stable order by line_number (the relational table does not enforce
      // a sort and the post-mutation read may return rows in insert order).
      .slice()
      .sort((a, b) => (a.line_number ?? 0) - (b.line_number ?? 0));

    // Preserve enhanced JSONB-only fields (currency_code, original_amount,
    // converted_amount, exchange_rate, exchange_rate_formula, tax_info)
    // from the incoming payload — they live ONLY in JSONB, never in the
    // relational table. Match by id where present; for newly-inserted rows
    // we pair them by insert order against `toInsert`.
    const payloadById = new Map(
      data.lineItems
        .filter((l): l is typeof l & { id: string } => Boolean(l.id))
        .map((l) => [l.id, l] as const),
    );
    const newPostRows = post.filter((r) => !payloadById.has(r.id));

    const jsonbLineItems = post.map((r) => {
      const fromPayload = payloadById.get(r.id);
      const base = {
        id: r.id,
        description: r.description ?? '',
        quantity: r.quantity ?? 0,
        rate: r.unit_rate ?? 0,
        amount: r.total_amount ?? 0,
      };
      if (fromPayload) {
        return {
          ...base,
          currency_code:
            (fromPayload as { currencyCode?: string | null }).currencyCode ??
            null,
          original_amount:
            (fromPayload as { original_amount?: number | null })
              .original_amount ?? null,
          converted_amount:
            (fromPayload as { converted_amount?: number | null })
              .converted_amount ?? null,
          exchange_rate:
            (fromPayload as { exchange_rate?: number | null }).exchange_rate ??
            null,
          exchange_rate_formula:
            (fromPayload as { exchange_rate_formula?: string | null })
              .exchange_rate_formula ?? null,
        };
      }
      // New-insert row: pair by insert order with `toInsert` to forward
      // any per-row JSONB extras the user supplied.
      const newIdx = newPostRows.findIndex((nr) => nr.id === r.id);
      const fromNew = toInsert[newIdx];
      return {
        ...base,
        currency_code:
          (fromNew as { currencyCode?: string | null } | undefined)
            ?.currencyCode ?? null,
        original_amount: null,
        converted_amount: null,
        exchange_rate: null,
        exchange_rate_formula: null,
      };
    });

    const existingExtracted =
      (invoice.extracted_data as Record<string, unknown> | null) ?? {};
    const mergedExtracted = {
      ...existingExtracted,
      line_items: jsonbLineItems,
    };

    const jsonbUpdateRes = (await client
      .from('invoices')
      .update({
        extracted_data: mergedExtracted as unknown as never,
        updated_by: user.id,
      })
      .eq('id', data.invoiceId)) as { error: { message: string } | null };
    if (jsonbUpdateRes?.error) {
      throw new Error(
        `Failed to sync line items to extracted_data JSONB: ${jsonbUpdateRes.error.message}`,
      );
    }

    // Plan 50-15 (proper fix): line-items section deliberately omits
    // rerunValidationSafe. The dual-write to extracted_data.line_items is the
    // canonical source; users re-run validation via the existing rate-
    // validation UI when ready. This is a deliberate scoping decision, not a
    // race-mitigation workaround — the rate-validation service is now
    // provably read-only on invoice_line_items (see
    // rate-validation.service.ts:resolveInvoiceLineItemId and the regression
    // test rate-validation.service.read-only.test.ts), so calling validation
    // here would be safe; we simply choose not to because the validation
    // result for the freshly mutated line set is rarely actionable in the
    // same edit transaction.
    revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);
    return {
      success: true as const,
      inserted: insertedRowCount,
      updated: updatedRowCount,
      deleted: toDelete.length,
    };
  },
  { auth: true, schema: UpdateInvoiceLineItemsSchema },
);

// ---------------------------------------------------------------------------
// applyJsonbSectionUpdate — shared helper for the 6 JSONB-section actions
// B-03: NOT a generic factory. Plain helper that each explicit action calls.
// ---------------------------------------------------------------------------

async function applyJsonbSectionUpdate(
  client: SupabaseClient<Database>,
  params: {
    invoice: InvoiceRow;
    userId: string;
    sectionKey: string;
    newSection: Record<string, unknown>;
    diffKeys: string[];
  },
): Promise<number> {
  const { invoice, userId, sectionKey, newSection, diffKeys } = params;
  const extracted =
    (invoice.extracted_data as Record<string, unknown> | null) ?? {};
  const oldSection =
    (extracted[sectionKey] as Record<string, unknown> | null) ?? {};

  const changes = diffFields(oldSection, newSection, diffKeys);

  if (changes.length === 0) return 0;

  const merged = { ...oldSection, ...newSection };
  const updatedExtracted = { ...extracted, [sectionKey]: merged };

  const updateRes = (await client
    .from('invoices')
    .update({
      extracted_data: updatedExtracted as unknown as never,
      updated_by: userId,
    })
    .eq('id', invoice.id)) as { error: { message: string } | null };
  if (updateRes?.error) {
    throw new Error(
      `Failed to update ${sectionKey}: ${updateRes.error.message}`,
    );
  }

  await writeUserCorrectionAudit(client, {
    invoiceId: invoice.id,
    tableName: `invoices_extracted_data.${sectionKey}`,
    recordId: invoice.id,
    userId,
    changes,
  });

  return changes.length;
}

// ===========================================================================
// 6 EXPLICIT JSONB-SECTION ACTIONS (B-03: explicit, not factory-built)
// ===========================================================================

export const updateInvoiceTaxAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const invoice = await gateInvoiceEdit(client, user.id, data.invoiceId);
    const changedFieldCount = await applyJsonbSectionUpdate(client, {
      invoice,
      userId: user.id,
      sectionKey: 'tax_breakdown',
      newSection: {
        total_before_tax: data.total_before_tax,
        tax_amount: data.tax_amount,
        taxable_amount: data.taxable_amount,
        non_taxable_amount: data.non_taxable_amount,
        tax_rate: data.tax_rate,
        tax_category: data.tax_category,
        gst_amount: data.gst_amount,
      },
      diffKeys: [
        'total_before_tax',
        'tax_amount',
        'taxable_amount',
        'non_taxable_amount',
        'tax_rate',
        'tax_category',
        'gst_amount',
      ],
    });
    await rerunValidationSafe(client, data.invoiceId, invoice.account_id);
    revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);
    return { success: true as const, changedFieldCount };
  },
  { auth: true, schema: UpdateInvoiceTaxSchema },
);

export const updateInvoiceVoyageAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const invoice = await gateInvoiceEdit(client, user.id, data.invoiceId);
    const changedFieldCount = await applyJsonbSectionUpdate(client, {
      invoice,
      userId: user.id,
      sectionKey: 'voyage_details',
      newSection: {
        vessel_name: data.vessel_name,
        voyage_number: data.voyage_number,
        hawb: data.hawb,
        mawb: data.mawb,
        hbl: data.hbl,
        mbl: data.mbl,
      },
      diffKeys: [
        'vessel_name',
        'voyage_number',
        'hawb',
        'mawb',
        'hbl',
        'mbl',
      ],
    });
    await rerunValidationSafe(client, data.invoiceId, invoice.account_id);
    revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);
    return { success: true as const, changedFieldCount };
  },
  { auth: true, schema: UpdateInvoiceVoyageSchema },
);

export const updateInvoiceContainerAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const invoice = await gateInvoiceEdit(client, user.id, data.invoiceId);
    const changedFieldCount = await applyJsonbSectionUpdate(client, {
      invoice,
      userId: user.id,
      sectionKey: 'containers',
      // W-06: full-replace semantics on the array. Server stores the entire
      // submitted list; UI must include all current rows minus deletions
      // plus any new rows (without `id`).
      newSection: { containers: data.containers },
      diffKeys: ['containers'],
    });
    await rerunValidationSafe(client, data.invoiceId, invoice.account_id);
    revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);
    return { success: true as const, changedFieldCount };
  },
  { auth: true, schema: UpdateInvoiceContainerSchema },
);

export const updateInvoicePurchaseOrdersAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const invoice = await gateInvoiceEdit(client, user.id, data.invoiceId);

    // Trim + dedupe at the action boundary so the UI can submit a raw list
    // (including blank rows the user added but didn't fill) without us
    // persisting duplicates. Preserves first-occurrence ordering.
    const seen = new Set<string>();
    const cleaned = data.purchase_orders.reduce<string[]>((acc, raw) => {
      const trimmed = raw.trim();
      if (trimmed.length > 0 && !seen.has(trimmed)) {
        seen.add(trimmed);
        acc.push(trimmed);
      }
      return acc;
    }, []);

    // Direct write (intentionally bypasses applyJsonbSectionUpdate). The
    // shared helper assumes an *object* section — its `{...oldSection,
    // ...newSection}` merge produces a malformed value when oldSection is
    // an array (numeric keys + wrapped key). For a pure array section we
    // just need to replace the slot wholesale; no per-field merge is
    // possible anyway, and the audit trail records one synthetic change
    // for the whole array.
    const extracted =
      (invoice.extracted_data as Record<string, unknown> | null) ?? {};
    const previous = Array.isArray(extracted['purchase_orders'])
      ? (extracted['purchase_orders'] as string[])
      : [];

    const isSameList =
      previous.length === cleaned.length &&
      previous.every((v, i) => v === cleaned[i]);
    if (isSameList) {
      return { success: true as const, changedFieldCount: 0 };
    }

    const updatedExtracted = {
      ...extracted,
      purchase_orders: cleaned,
    };

    const updateRes = (await client
      .from('invoices')
      .update({
        extracted_data: updatedExtracted as unknown as never,
        updated_by: user.id,
      })
      .eq('id', invoice.id)) as { error: { message: string } | null };
    if (updateRes?.error) {
      throw new Error(
        `Failed to update purchase_orders: ${updateRes.error.message}`,
      );
    }

    await writeUserCorrectionAudit(client, {
      invoiceId: invoice.id,
      tableName: 'invoices_extracted_data.purchase_orders',
      recordId: invoice.id,
      userId: user.id,
      changes: [
        {
          field: 'purchase_orders',
          oldValue: previous,
          newValue: cleaned,
        },
      ],
    });

    await rerunValidationSafe(client, data.invoiceId, invoice.account_id);
    revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);
    return { success: true as const, changedFieldCount: 1 };
  },
  { auth: true, schema: UpdateInvoicePurchaseOrdersSchema },
);

export const updateInvoiceExchangeAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const invoice = await gateInvoiceEdit(client, user.id, data.invoiceId);
    const changedFieldCount = await applyJsonbSectionUpdate(client, {
      invoice,
      userId: user.id,
      sectionKey: 'exchange_rate_info',
      newSection: {
        source_currency: data.source_currency,
        target_currency: data.target_currency,
        exchange_rate: data.exchange_rate,
        exchange_rate_formula: data.exchange_rate_formula,
        conversion_date: data.conversion_date,
      },
      diffKeys: [
        'source_currency',
        'target_currency',
        'exchange_rate',
        'exchange_rate_formula',
        'conversion_date',
      ],
    });
    await rerunValidationSafe(client, data.invoiceId, invoice.account_id);
    revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);
    return { success: true as const, changedFieldCount };
  },
  { auth: true, schema: UpdateInvoiceExchangeSchema },
);

export const updateInvoiceRouteAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const invoice = await gateInvoiceEdit(client, user.id, data.invoiceId);
    const changedFieldCount = await applyJsonbSectionUpdate(client, {
      invoice,
      userId: user.id,
      sectionKey: 'route_information',
      newSection: {
        origin_port: data.origin_port,
        origin_location_code: data.origin_location_code,
        destination_port: data.destination_port,
        destination_location_code: data.destination_location_code,
        departure_date: data.departure_date,
        arrival_date: data.arrival_date,
        service_scope: data.service_scope,
      },
      diffKeys: [
        'origin_port',
        'origin_location_code',
        'destination_port',
        'destination_location_code',
        'departure_date',
        'arrival_date',
        'service_scope',
      ],
    });
    await rerunValidationSafe(client, data.invoiceId, invoice.account_id);
    revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);
    return { success: true as const, changedFieldCount };
  },
  { auth: true, schema: UpdateInvoiceRouteSchema },
);

export const updateInvoiceMultiCurrencyAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const invoice = await gateInvoiceEdit(client, user.id, data.invoiceId);

    // Plan 50-17 — write target is extracted_data.line_items (the JSONB
    // key the UI reads via invoice-detail-view-client.tsx:1562). The
    // legacy multi_currency_line_items key is no longer written; it had
    // no real consumers and was the root cause of the "save reports
    // success but edit disappears" UAT regression.
    //
    // We deliberately do NOT route through applyJsonbSectionUpdate here:
    // that helper performs an object-spread merge (`{ ...old, ...new }`),
    // which is correct for OBJECT-shaped JSONB sections (tax, voyage,
    // container, exchange, route) but would produce numeric-keyed object
    // junk when applied to an ARRAY like line_items. We do an explicit
    // wholesale array replace and an explicit audit write instead.
    //
    // Concurrency: this action and updateInvoiceLineItemsAction both
    // read-modify-write on invoices.extracted_data.line_items. Phase 50
    // CONTEXT.md accepts last-write-wins (no concurrent-edit locking).
    // Threat T-50-17-02 documented as accepted.
    const existingExtracted =
      (invoice.extracted_data as Record<string, unknown> | null) ?? {};
    const oldLinesRaw = (existingExtracted as { line_items?: unknown })
      .line_items;
    const oldLines: Record<string, unknown>[] = Array.isArray(oldLinesRaw)
      ? (oldLinesRaw as Record<string, unknown>[])
      : [];

    // Build the new line_items array from the payload. Preserve every
    // per-row enhanced field; if the row roundtripped an id, keep it.
    const newLines = data.lines.map((l) => {
      const row: Record<string, unknown> = {
        description: l.description,
        quantity: l.quantity,
        rate: l.rate,
        amount: l.amount,
        currency_code: l.currency_code,
        original_amount: l.original_amount ?? null,
        converted_amount: l.converted_amount ?? null,
        exchange_rate: l.exchange_rate ?? null,
        exchange_rate_formula: l.exchange_rate_formula ?? null,
      };
      const maybeId = (l as { id?: unknown }).id;
      if (typeof maybeId === 'string' && maybeId.length > 0) {
        row.id = maybeId;
      }
      return row;
    });

    // Array-level diff — emit a single 'lines' audit row when the
    // serialized array changes. This matches the previous action's
    // diffKeys: ['lines'] so correctedFields['lines'] keeps lighting up.
    const oldSerialized = JSON.stringify(oldLines);
    const newSerialized = JSON.stringify(newLines);
    const changedFieldCount = oldSerialized === newSerialized ? 0 : 1;

    if (changedFieldCount > 0) {
      const mergedExtracted = {
        ...existingExtracted,
        line_items: newLines,
      };
      const updateRes = (await client
        .from('invoices')
        .update({
          extracted_data: mergedExtracted as unknown as never,
          updated_by: user.id,
        })
        .eq('id', data.invoiceId)) as { error: { message: string } | null };
      if (updateRes?.error) {
        throw new Error(
          `Failed to update multi-currency line items: ${updateRes.error.message}`,
        );
      }

      await writeUserCorrectionAudit(client, {
        invoiceId: data.invoiceId,
        // Magic-string MUST match the Plan 50-13 / applyJsonbSectionUpdate
        // convention (audit-trail-helpers.ts + invoice-edit-actions.ts:767
        // interpolates `invoices_extracted_data.${sectionKey}` for sibling
        // JSONB sections). Changing this convention would orphan Plan 50-13's
        // shipped audit rows — out of scope.
        tableName: 'invoices_extracted_data.line_items',
        recordId: data.invoiceId,
        userId: user.id,
        changes: [
          {
            field: 'lines',
            oldValue: oldLines,
            newValue: newLines,
          },
        ],
      });
    }

    await rerunValidationSafe(client, data.invoiceId, invoice.account_id);
    revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);
    return { success: true as const, changedFieldCount };
  },
  { auth: true, schema: UpdateInvoiceMultiCurrencySchema },
);
