import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

const ImportRateCardSchema = z.object({
  sourceRateCardId: z.string().uuid(),
  newRateCardName: z.string().optional(),
});

export const POST = enhanceRouteHandler(
  async ({ request, body, user }) => {
    const accountId = request.nextUrl.pathname.split('/')[3]!;
    const client = getSupabaseServerClient();

    // Check if user has permission to manage rate cards
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: accountId,
      permission_name: 'rate_cards.manage',
    });

    if (!hasPermission) {
      return NextResponse.json(
        { error: 'You do not have permission to import rate cards' },
        { status: 403 }
      );
    }

    // Import the rate card using the database function
    const { data, error } = await client.rpc('import_subcontractor_rate_card', {
      p_primary_lsp_account_id: accountId,
      p_source_rate_card_id: body.sourceRateCardId,
      p_new_rate_card_name: body.newRateCardName ?? undefined,
    });

    if (error) {
      console.error('Error importing rate card:', error);
      return NextResponse.json(
        { error: 'Failed to import rate card' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      rateCardId: data,
    });
  },
  {
    schema: ImportRateCardSchema,
    auth: true,
  }
);