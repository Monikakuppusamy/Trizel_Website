import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { Database } from '~/lib/database.types';

const UpgradeTemplateSchema = z.object({
  templateId: z.string().uuid(),
  targetVersion: z.number().optional(),
});

// POST handler to upgrade a rate card's linked charges to a newer template version
export const POST = enhanceRouteHandler(
  async ({ body, user, request }) => {
    const client = getSupabaseServerClient<Database>();
    const url = new URL(request.url);
    const pathParts = url.pathname.split('/');
    // URL format: /api/rate-cards/[id]/upgrade-template
    const rateCardId = pathParts[pathParts.length - 2];

    if (!rateCardId) {
      return NextResponse.json(
        { error: 'Rate card ID is required' },
        { status: 400 }
      );
    }

    const { templateId } = body;

    // Get the rate card and verify access
    const { data: rateCard, error: rateCardError } = await client
      .from('rate_cards')
      .select('id, rate_card_name, account_id')
      .eq('id', rateCardId)
      .single();

    if (rateCardError || !rateCard) {
      return NextResponse.json(
        { error: 'Rate card not found' },
        { status: 404 }
      );
    }

    // Check permission
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: rateCard.account_id!,
      permission_name: 'rate_cards.manage' as Database['public']['Enums']['app_permissions'],
    });

    if (!hasPermission) {
      return NextResponse.json(
        { error: 'You do not have permission to upgrade this rate card' },
        { status: 403 }
      );
    }

    // Get the template with its latest charges
    const { data: template, error: templateError } = await client
      .from('charge_templates')
      .select(`
        id,
        name,
        charges:charge_template_charges(
          id,
          charge_code_id,
          uom,
          currency,
          amount,
          description,
          sort_order,
          charge_code:charge_codes(id, charge_code, charge_name)
        )
      `)
      .eq('id', templateId)
      .single();

    if (templateError || !template) {
      return NextResponse.json(
        { error: 'Template not found' },
        { status: 404 }
      );
    }

    // Get linked charges for this rate card that use this template
    const { data: linkedCharges, error: linkedError } = await client
      .from('rate_card_charges')
      .select(`
        id,
        lane_pair_id,
        charge_code_id,
        charge_template_id,
        original_template_id
      `)
      .eq('charge_template_id', templateId);

    if (linkedError) {
      console.error('Error fetching linked charges:', linkedError);
      return NextResponse.json(
        { error: 'Failed to fetch linked charges' },
        { status: 500 }
      );
    }

    // Filter to only charges that belong to lane pairs of this rate card
    const { data: lanePairs } = await client
      .from('rate_card_lane_pairs')
      .select('id')
      .eq('rate_card_id', rateCardId);

    const lanePairIds = new Set(lanePairs?.map(lp => lp.id) || []);
    const rateCardLinkedCharges = linkedCharges?.filter(
      charge => charge.lane_pair_id && lanePairIds.has(charge.lane_pair_id)
    ) || [];

    if (rateCardLinkedCharges.length === 0) {
      return NextResponse.json(
        { error: 'No linked charges found for this rate card and template' },
        { status: 400 }
      );
    }

    // Create a map of template charges by charge_code_id
    const templateChargeMap = new Map(
      (template.charges || []).map(c => [c.charge_code_id, c])
    );

    // Update each linked charge with the latest template values
    const updatePromises = rateCardLinkedCharges.map(async (linkedCharge) => {
      const templateCharge = templateChargeMap.get(linkedCharge.charge_code_id);

      if (!templateCharge) {
        // Charge no longer exists in template, skip
        return null;
      }

      const chargeCodeData = templateCharge.charge_code as {
        id: string;
        charge_code: string;
        charge_name: string;
      } | null;

      return client
        .from('rate_card_charges')
        .update({
          charge_amount: templateCharge.amount,
          charge_currency: templateCharge.currency,
          uom: templateCharge.uom,
          charge_description: templateCharge.description || chargeCodeData?.charge_name,
          charge_code: chargeCodeData?.charge_code,
          updated_by: user.id,
        })
        .eq('id', linkedCharge.id);
    });

    const results = await Promise.all(updatePromises.filter(Boolean));
    const errors = results.filter(r => r && r.error);

    if (errors.length > 0) {
      console.error('Errors updating charges:', errors);
      return NextResponse.json(
        { error: 'Some charges failed to update' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      updatedCount: results.filter(r => r && !r.error).length,
    });
  },
  {
    auth: true,
    schema: UpgradeTemplateSchema,
  }
);
