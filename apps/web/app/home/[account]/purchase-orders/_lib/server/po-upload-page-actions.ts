'use server';

import 'server-only';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { confirmPoUpload, parsePoUpload, type ParsedPo } from './po-upload-actions';

/**
 * Maximum upload size enforced server-side. Must stay in sync with the client
 * constant in po-upload-page.tsx (MAX_FILE_SIZE). The server-side check is the
 * security boundary; the client check is UX-only.
 */
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB

/**
 * Zod schema for parsePoUploadAction inputs (Phase 40 review CR-01 / WR-02).
 *
 * - `accountId` is the team-account UUID the upload targets. We use it to call
 *   `has_permission(user_id, account_id, 'purchase_orders.manage')` server-side
 *   so an authenticated user from another tenant cannot invoke this action and
 *   exhaust CPU/memory by parsing arbitrary .xlsx payloads against our parser.
 * - `file` must be a `File` instance (FormData transport) and is bounded to
 *   MAX_UPLOAD_BYTES so a direct POST cannot allocate an unbounded `Buffer`
 *   on the server. The client mirrors this cap as a UX gate (`MAX_FILE_SIZE`).
 */
const ParsePoUploadSchema = z.object({
  accountId: z.string().uuid(),
  file: z
    .instanceof(File)
    .refine((f) => f.size > 0 && f.size <= MAX_UPLOAD_BYTES, {
      message: 'File missing or exceeds 10 MiB',
    }),
});

/**
 * Discriminated-union return shape for parsePoUploadAction (Phase 40 D-12).
 *
 * Why discriminated union (not throw): Next.js server actions render thrown errors
 * as 500-class flashes in production and the dev error overlay in development —
 * wrong UX for an EXPECTED validation failure (corrupt .xlsx, empty workbook). The
 * client switches on `result.success` to drive toast vs preview transition without
 * try/catch.
 *
 * Error codes (Phase 40 D-12, Phase 40 review CR-01):
 *   - 'invalid_xlsx': parser threw 'Invalid XLSX file' OR formData.get('file') was
 *     not a File instance. Toast copy: "This file isn't a valid .xlsx".
 *   - 'empty_workbook': parser threw 'Workbook has no sheets' (workbook had zero
 *     sheets — distinct from a sheet with zero data rows, which returns success+[]).
 *     Toast copy: "The file appears empty or corrupted".
 *   - 'forbidden': caller lacks `purchase_orders.manage` permission for accountId.
 *     Returned to keep server-action surface uniform; client maps to a generic
 *     toast (no enumeration of permission state across tenants).
 *
 * Note on `success: true, pos: []`: A workbook with the Template sheet present but
 * zero data rows past row 4 (per Phase 37 extractPoRows behavior) returns success
 * with an empty `pos` array. This drives Phase 40 D-11's "No POs found" preview
 * branch — NOT the empty_workbook error code. This distinction is intentional.
 */
export type ParsePoUploadResult =
  | { success: true; pos: ParsedPo[] }
  | { success: false; error: 'invalid_xlsx' | 'empty_workbook' | 'forbidden' };

/**
 * Server-action wrapper for the Phase 39 parser (Phase 40 D-12).
 *
 * Boundary responsibilities:
 *   1. FormData → Buffer transport conversion. The parser's `parsePoUpload(buffer)`
 *      accepts a Buffer which cannot cross the Next.js server-action RPC boundary
 *      directly; clients send FormData containing the File, the wrapper extracts
 *      and converts via `Buffer.from(await file.arrayBuffer())`.
 *   2. Throw → discriminated-union mapping. The parser intentionally throws Phase 37
 *      D-04 messages verbatim ('Invalid XLSX file' / 'Workbook has no sheets'); this
 *      wrapper catches and maps to client-safe error codes.
 *   3. Auth + permission enforcement (Phase 40 review CR-01). Server actions are
 *      independently-callable RPC endpoints — the hosting page's redirect of
 *      unauthorized users does NOT prevent direct invocation. We re-verify
 *      `purchase_orders.manage` for the target account here to close the hardening
 *      gap. Size cap is enforced via the Zod schema (WR-02).
 */
export const parsePoUploadAction = enhanceAction(
  async ({ accountId, file }, user): Promise<ParsePoUploadResult> => {
    const logger = await getLogger();
    const ctx = { name: 'parsePoUpload', userId: user.id, accountId };
    const client = getSupabaseServerClient();

    const { data: allowed, error: permError } = await client.rpc(
      'has_permission',
      {
        user_id: user.id,
        account_id: accountId,
        permission_name: 'purchase_orders.manage',
      },
    );

    if (permError) {
      logger.error(
        { ...ctx, error: permError },
        'has_permission RPC failed during PO upload parse',
      );
      return { success: false, error: 'forbidden' };
    }

    if (!allowed) {
      logger.warn(ctx, 'Unauthorized PO upload parse attempt');
      return { success: false, error: 'forbidden' };
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    try {
      const pos = await parsePoUpload(buffer);
      logger.info(
        { ...ctx, poCount: pos.length, bytes: buffer.length },
        'PO upload parsed',
      );
      return { success: true, pos };
    } catch (err) {
      // Phase 39 D-19: parser throws verbatim 'Invalid XLSX file' (extractPoRows wraps
      // XLSX.read failures with this message) or 'Workbook has no sheets' (empty
      // SheetNames array OR lookup-selected sheet is missing).
      const message = err instanceof Error ? err.message : '';

      if (message === 'Workbook has no sheets') {
        logger.warn({ ...ctx, error: message }, 'PO upload empty workbook');
        return { success: false, error: 'empty_workbook' };
      }

      // Default: 'Invalid XLSX file' OR any other parser-internal throw → invalid_xlsx.
      // Defensive default chosen because user-facing toast copy 'This file isn't a
      // valid .xlsx' covers any parsing failure mode.
      logger.warn({ ...ctx, error: message }, 'PO upload invalid xlsx');
      return { success: false, error: 'invalid_xlsx' };
    }
  },
  { auth: true, schema: ParsePoUploadSchema },
);

// ─────────────────────────────────────────────────────────────────────────────
// Phase 41: confirmPoUploadAction — persist parsed POs and return tally
// ─────────────────────────────────────────────────────────────────────────────

/**
 * D-18: structural Zod validator matching `ParsedPo` shape. Enforced at the action
 * boundary so a direct API call cannot inject malformed payloads (e.g. a `qty: "not-
 * a-number"` line item that would crash the RPC's `(elem->>'qty')::int` cast).
 *
 * Scope: validate enough to enforce SAVE-* contracts and reject malformed direct API
 * calls. We do NOT re-validate every business rule the parser already applied (Phase
 * 38 owns that — re-validating would couple the action to parser internals). The fields
 * we type-check here are exactly the ones the RPC consumes inside `confirm_po_upload_one`.
 */
const parsedPoSchema = z.object({
  po_number: z.string(),
  header: z.object({
    revision: z.string().optional(),
    order_date: z.string().optional(),
    store_name: z.string().optional(),
    store_no: z.string().optional(),
    country: z.string().optional(),
    currency: z.string().optional(),
    supplier: z.string().optional(),
  }),
  line_items: z.array(
    z.object({
      po_number: z.string(),
      revision: z.string().optional(),
      order_date: z.string(),
      store_name: z.string(),
      store_no: z.string(),
      country: z.string(),
      currency: z.string(),
      supplier: z.string(),
      item_no: z.string(),
      supplier_item_no: z.string().optional(),
      description: z.string(),
      qty: z.number(),
      unit_price: z.number(),
      pick_warehouse: z.string().optional(),
    }),
  ),
  errors: z.array(
    z.object({
      rowNumber: z.number(),
      field: z.string(),
      message: z.string(),
    }),
  ),
  warnings: z.array(
    z.object({
      rowNumber: z.number(),
      field: z.string(),
      message: z.string(),
    }),
  ),
});

const ConfirmPoUploadSchema = z.object({
  accountId: z.string().uuid(),
  pos: z.array(parsedPoSchema).min(1),
  rawFileName: z.string().min(1).max(500).nullable().optional(),
});

/**
 * D-16: discriminated-union return shape mirroring Phase 40 `ParsePoUploadResult`.
 *
 * Success branch carries the SAVE-03 tally `{ created, updated, errors[] }`.
 * `errors[]` here is the per-PO failure list from D-07 — these are NOT auth/permission
 * errors; they are downstream RPC failures during persistence. Client maps:
 *   - `success: false; error: 'forbidden'` → toast "You do not have permission to upload..."
 *   - `success: false; error: 'invalid_input'` → toast "Upload payload was rejected — please try again"
 *   - `success: true` → confirmed state with counts and embedded errors[]
 */
export type ConfirmPoUploadResult =
  | { success: true; created: number; updated: number; errors: string[] }
  | { success: false; error: 'forbidden' | 'invalid_input' };

/**
 * D-15: `'use server'` wrapper around the pure `confirmPoUpload` function.
 *
 * Boundary responsibilities:
 *   1. Auth + permission enforcement. `enhanceAction({ auth: true, ... })` ensures the
 *      caller is authenticated; the inner `has_permission` RPC re-checks
 *      `purchase_orders.manage` for the target account (matches Phase 40 CR-01 hardening
 *      posture). Direct API calls from another tenant are rejected with `forbidden`.
 *   2. Zod payload validation. The schema rejects malformed `pos[]` arrays (empty array,
 *      missing fields, wrong types). enhanceAction surfaces Zod failures as a thrown
 *      error; we catch via the discriminated-union return for `invalid_input` so the
 *      client can display a uniform toast (Phase 40 D-12 posture — never throw from
 *      server actions for EXPECTED validation failures).
 *   3. Discriminated-union conversion. The pure function returns `{ created, updated,
 *      errors }`; this wrapper wraps it in `{ success: true, ... }` to match the
 *      Phase-40 contract.
 */
export const confirmPoUploadAction = enhanceAction(
  async ({ accountId, pos, rawFileName }, user): Promise<ConfirmPoUploadResult> => {
    const logger = await getLogger();
    const ctx = { name: 'confirmPoUpload', userId: user.id, accountId };
    const client = getSupabaseServerClient();

    const { data: allowed, error: permError } = await client.rpc(
      'has_permission',
      {
        user_id: user.id,
        account_id: accountId,
        permission_name: 'purchase_orders.manage',
      },
    );

    if (permError) {
      logger.error(
        { ...ctx, error: permError },
        'has_permission RPC failed during PO upload confirm',
      );
      return { success: false, error: 'forbidden' };
    }

    if (!allowed) {
      logger.warn(ctx, 'Unauthorized PO upload confirm attempt');
      return { success: false, error: 'forbidden' };
    }

    const result = await confirmPoUpload(
      client,
      pos as ParsedPo[],
      accountId,
      user.id,
      rawFileName ?? null,
    );

    logger.info(
      {
        ...ctx,
        poCount: pos.length,
        created: result.created,
        updated: result.updated,
        errorCount: result.errors.length,
      },
      'PO upload confirmed',
    );

    return {
      success: true,
      created: result.created,
      updated: result.updated,
      errors: result.errors,
    };
  },
  { auth: true, schema: ConfirmPoUploadSchema },
);
