import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { Database } from '~/lib/database.types';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: templateId } = await params;
    const searchParams = req.nextUrl.searchParams;
    
    // Extract filters
    const customerIds = searchParams.get('customer_ids')?.split(',').filter(Boolean) || [];
    const originLocation = searchParams.get('origin_location') || '';
    const polCode = searchParams.get('pol_code') || '';
    const podCode = searchParams.get('pod_code') || '';
    const destinationLocation = searchParams.get('destination_location') || '';
    const serviceTypeId = searchParams.get('service_type_id') || '';
    const containerTypeId = searchParams.get('container_type_id') || '';
    const containerSizeId = searchParams.get('container_size_id') || '';

    const client = getSupabaseServerClient();

    // Get the charge template first
    const { data: template, error: templateError } = await client
      .from('charge_templates')
      .select('*')
      .eq('id', templateId)
      .single();

    if (templateError || !template) {
      return NextResponse.json(
        { error: 'Template not found' },
        { status: 404 }
      );
    }

    // Build the rate cards query with lane pairs
    let query = client
      .from('rate_cards')
      .select(`
        id,
        rate_card_id,
        rate_card_name,
        approval_status,
        account_id,
        vendor_account_id,
        accounts!account_id (
          name
        ),
        rate_card_lane_pairs!inner (
          id,
          origin_location_code,
          port_of_loading_code,
          port_of_discharge_code,
          delivery_location_code,
          service_type_id,
          container_type_id,
          container_size_id
        )
      `)
      .eq('vendor_account_id', template.lsp_account_id); // Only rate cards from the same LSP

    // Apply customer filter
    if (customerIds.length > 0) {
      query = query.in('account_id', customerIds);
    }

    // Get all rate cards first, then filter in memory for lane pair conditions
    const { data: rateCards, error: rateCardsError } = await query;

    if (rateCardsError) {
      console.error('Error fetching rate cards:', rateCardsError);
      return NextResponse.json(
        { error: 'Failed to fetch rate cards' },
        { status: 500 }
      );
    }

    // Filter rate cards based on lane pair criteria
    const filteredRateCards = rateCards?.filter(rateCard => {
      // Check if any lane pair matches all the criteria
      return rateCard.rate_card_lane_pairs.some(lanePair => {
        let matches = true;

        if (originLocation && lanePair.origin_location_code !== originLocation) {
          matches = false;
        }
        if (polCode && lanePair.port_of_loading_code !== polCode) {
          matches = false;
        }
        if (podCode && lanePair.port_of_discharge_code !== podCode) {
          matches = false;
        }
        if (destinationLocation && lanePair.delivery_location_code !== destinationLocation) {
          matches = false;
        }
        if (serviceTypeId && lanePair.service_type_id !== serviceTypeId) {
          matches = false;
        }
        if (containerTypeId && lanePair.container_type_id !== containerTypeId) {
          matches = false;
        }
        if (containerSizeId && lanePair.container_size_id !== containerSizeId) {
          matches = false;
        }

        return matches;
      });
    }) || [];

    // Format the response
    const formattedRateCards = filteredRateCards.map(rateCard => {
      const customerName = Array.isArray(rateCard.accounts) 
        ? rateCard.accounts[0]?.name 
        : rateCard.accounts?.name || 'Unknown';

      // Get main route from first lane pair
      const firstLanePair = rateCard.rate_card_lane_pairs[0];
      const mainRoute = firstLanePair 
        ? `${firstLanePair.port_of_loading_code}-${firstLanePair.port_of_discharge_code}`
        : null;

      return {
        id: rateCard.id,
        rate_card_id: rateCard.rate_card_id,
        rate_card_name: rateCard.rate_card_name,
        approval_status: rateCard.approval_status,
        customer_name: customerName,
        main_route: mainRoute,
        lane_pairs_count: rateCard.rate_card_lane_pairs.length,
      };
    });

    return NextResponse.json({
      rateCards: formattedRateCards,
      total: formattedRateCards.length,
    });
  } catch (error) {
    console.error('Error in search-rate-cards:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}