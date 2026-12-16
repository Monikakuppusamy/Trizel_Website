import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const params = await context.params;
    const id = params.id;
    const client = getSupabaseServerClient();
    
    // Get rate card to verify access
    const { data: rateCard, error: rateCardError } = await client
      .from('rate_cards')
      .select('id, rate_card_name, account_id')
      .eq('id', id)
      .single();
      
    if (rateCardError || !rateCard) {
      return NextResponse.json(
        { error: 'Rate card not found' },
        { status: 404 }
      );
    }
    
    // Get charges through lane pairs
    const { data: lanePairs, error: lanePairsError } = await client
      .from('rate_card_lane_pairs')
      .select(`
        id,
        port_of_loading_code,
        port_of_discharge_code,
        origin_location_code,
        delivery_location_code,
        charges: rate_card_charges(
          id,
          charge_code,
          charge_code_id,
          charge_description,
          charge_amount,
          charge_currency,
          minimum_charge,
          maximum_charge,
          uom
        )
      `)
      .eq('rate_card_id', id);
      
    if (lanePairsError) {
      console.error('Lane pairs fetch error:', lanePairsError);
      return NextResponse.json(
        { error: 'Failed to fetch charges' },
        { status: 500 }
      );
    }
    
    // Flatten charges from all lane pairs
    const charges = lanePairs?.flatMap(lp => 
      lp.charges?.map(charge => ({
        id: charge.id,
        charge_code: charge.charge_code || 'N/A',
        charge_name: charge.charge_description || charge.charge_code || 'Charge',
        amount: charge.charge_amount || 0,
        currency: charge.charge_currency || 'USD',
        min_amount: charge.minimum_charge,
        max_amount: charge.maximum_charge,
        unit_of_measure: charge.uom,
        lane_pair_id: lp.id,
        origin: lp.origin_location_code || lp.port_of_loading_code || 'N/A',
        destination: lp.delivery_location_code || lp.port_of_discharge_code || 'N/A',
      })) || []
    ) || [];
    
    return NextResponse.json({
      charges,
      rateCard: {
        id: rateCard.id,
        name: rateCard.rate_card_name,
      },
    });
  } catch (error) {
    console.error('Error fetching rate card charges:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}