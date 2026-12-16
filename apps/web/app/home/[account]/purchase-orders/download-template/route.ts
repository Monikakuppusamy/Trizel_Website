import { NextResponse } from 'next/server';

import { z } from 'zod';

import { enhanceRouteHandler } from '@kit/next/routes';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { generatePoTemplate } from '../_lib/server/po-template-generator';

// Zod schema for the [account] route param. `.min(1)` blocks empty strings;
// `.max(255)` caps slug length as a defense-in-depth measure against
// pathological-length payloads reaching the DB.
const paramsSchema = z.object({
  account: z.string().min(1).max(255),
});

export const GET = enhanceRouteHandler(
  async function ({ params, user }) {
    const logger = await getLogger();
    const client = getSupabaseServerClient();

    // Parse the [account] slug param. On failure, 400.
    const paramsResult = paramsSchema.safeParse(params);
    if (!paramsResult.success) {
      return NextResponse.json(
        { error: 'Invalid account parameter' },
        { status: 400 },
      );
    }
    const { account } = paramsResult.data;

    // Logging context is used on both happy and error paths.
    const ctx = {
      name: 'po-template-generator',
      userId: user.id,
      accountSlug: account,
    };

    try {
      // D-08: resolve slug -> account.id, then verify team membership via the
      // canonical `has_role_on_account` RPC. This runs under RLS and auto-binds
      // `auth.uid()`, so we do not pass the user id explicitly.
      const { data: accountRow, error: slugError } = await client
        .from('accounts')
        .select('id')
        .eq('slug', account)
        .maybeSingle();

      // Treat "slug not found" identically to "not a member" — never leak
      // account existence across tenants. Both collapse to 403.
      if (slugError || !accountRow) {
        logger.warn(
          { ...ctx, error: slugError },
          'Account slug not found or query failed',
        );
        return NextResponse.json(
          { error: 'Forbidden' },
          { status: 403 },
        );
      }

      const { data: hasRole, error: rpcError } = await client.rpc(
        'has_role_on_account',
        { account_id: accountRow.id },
      );

      if (rpcError) {
        logger.error(
          { ...ctx, error: rpcError },
          'has_role_on_account RPC failed',
        );
        return NextResponse.json(
          { error: 'Failed to verify membership' },
          { status: 500 },
        );
      }

      if (!hasRole) {
        logger.warn(ctx, 'User is not a member of the requested account');
        return NextResponse.json(
          { error: 'Forbidden' },
          { status: 403 },
        );
      }

      // Membership verified — build the buffer.
      // Auth and logging live HERE (not in the generator — D-02 purity).
      const buffer = await generatePoTemplate();

      logger.info(
        { ...ctx, bytes: buffer.length },
        'PO template generated successfully',
      );

      // Copy the Node Buffer into a fresh ArrayBuffer-backed Uint8Array to
      // satisfy NextResponse's `BodyInit` parameter. Node's
      // `Buffer<ArrayBufferLike>` is not a `BufferSource` (the BodyInit member
      // requires the underlying buffer to be a strict `ArrayBuffer`, not the
      // `ArrayBufferLike` union that includes `SharedArrayBuffer`). The copy
      // is small (template buffer is ~10-20 KB) and runs at most once per
      // download.
      const body = new Uint8Array(buffer.byteLength);
      body.set(buffer);

      return new NextResponse(body, {
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition':
            'attachment; filename="PO_Upload_Template_v1.xlsx"',
          'Content-Length': buffer.length.toString(),
          // D-09: no-store so config changes take effect on the next download
          // and no corporate proxy caches bytes across auth boundaries.
          'Cache-Control': 'no-store',
        },
      });
    } catch (error) {
      // D-10: exceljs/buffer-build failure -> 500 with neutral JSON body.
      // Do NOT fall back to an unstyled template; silent degradation is worse
      // than a visible failure.
      logger.error({ ...ctx, error }, 'Failed to generate PO template');
      return NextResponse.json(
        { error: 'Failed to generate template' },
        { status: 500 },
      );
    }
  },
  {
    auth: true,
  },
);
