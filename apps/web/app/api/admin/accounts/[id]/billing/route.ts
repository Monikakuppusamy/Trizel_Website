import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { isSuperAdmin } from '@kit/admin';
import { z } from 'zod';

const UpdateBillingSchema = z.object({
  pricing_tier_id: z.string().uuid(),
  billing_period: z.enum(['monthly', 'annual']),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const client = getSupabaseServerClient();
  
  // Check if user is super admin
  const isAdmin = await isSuperAdmin(client);
  if (!isAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const { id: accountId } = await params;
  const adminClient = getSupabaseServerAdminClient();

  try {
    const body = await request.json();
    const { pricing_tier_id, billing_period } = UpdateBillingSchema.parse(body);
    
    // Get the pricing tier details
    const { data: pricingTier, error: tierError } = await adminClient
      .from('pricing_tiers')
      .select('*')
      .eq('id', pricing_tier_id)
      .single();

    if (tierError || !pricingTier) {
      return NextResponse.json({ error: 'Invalid pricing tier' }, { status: 400 });
    }

    // Calculate base amount based on billing period
    const baseAmount = billing_period === 'monthly'
      ? pricingTier.monthly_price
      : (pricingTier.annual_price ?? pricingTier.monthly_price);

    // Calculate period dates
    const periodStart = new Date();
    periodStart.setDate(1); // Start of current month
    
    const periodEnd = new Date(periodStart);
    if (billing_period === 'monthly') {
      periodEnd.setMonth(periodEnd.getMonth() + 1);
    } else {
      periodEnd.setFullYear(periodEnd.getFullYear() + 1);
    }
    periodEnd.setDate(periodEnd.getDate() - 1); // Last day of period

    // Check if there's an existing active billing cycle
    const { data: existingCycle } = await adminClient
      .from('billing_cycles')
      .select('id')
      .eq('account_id', accountId)
      .eq('status', 'active')
      .single();

    if (existingCycle) {
      // Update existing billing cycle
      const { data, error } = await adminClient
        .from('billing_cycles')
        .update({
          pricing_tier_id,
          billing_period,
          base_amount: baseAmount,
          period_end: periodEnd.toISOString().split('T')[0],
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingCycle.id)
        .select()
        .single();

      if (error) {
        console.error('Error updating billing cycle:', error);
        return NextResponse.json({ error: 'Failed to update billing cycle' }, { status: 500 });
      }

      return NextResponse.json({ 
        success: true, 
        billingCycle: data,
        message: 'Billing cycle updated successfully' 
      });
    } else {
      // Create new billing cycle
      const { data, error } = await adminClient
        .from('billing_cycles')
        .insert({
          account_id: accountId,
          pricing_tier_id,
          billing_period,
          period_start: periodStart.toISOString().split('T')[0]!,
          period_end: periodEnd.toISOString().split('T')[0]!,
          base_amount: baseAmount,
          overage_amount: 0,
          total_amount: baseAmount,
          status: 'active',
        } as any)
        .select()
        .single();

      if (error) {
        console.error('Error creating billing cycle:', error);
        return NextResponse.json({ error: 'Failed to create billing cycle' }, { status: 500 });
      }

      return NextResponse.json({ 
        success: true, 
        billingCycle: data,
        message: 'Billing cycle created successfully' 
      });
    }
  } catch (error) {
    console.error('Error in billing update:', error);
    
    if (error instanceof z.ZodError) {
      return NextResponse.json({ 
        error: 'Invalid request data', 
        details: error.errors 
      }, { status: 400 });
    }
    
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}