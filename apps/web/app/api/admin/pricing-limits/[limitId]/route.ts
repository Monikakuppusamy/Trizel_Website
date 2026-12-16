import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { requireSuperAdmin } from '~/lib/server/require-super-admin';

interface RouteParams {
  params: Promise<{
    limitId: string;
  }>;
}

// PUT /api/admin/pricing-limits/[limitId]
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    await requireSuperAdmin();
    
    const { limitId } = await params;
    const body = await request.json();
    const adminClient = getSupabaseServerAdminClient();
    
    const { data, error } = await adminClient
      .from('pricing_limit_definitions')
      .update({
        display_name: body.display_name,
        description: body.description,
        unit_name: body.unit_name,
        account_types: body.account_types,
        icon_name: body.icon_name,
        sort_order: body.sort_order,
        is_active: body.is_active,
        updated_at: new Date().toISOString(),
      })
      .eq('id', limitId)
      .select()
      .single();
    
    if (error) {
      console.error('Error updating pricing limit:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    
    return NextResponse.json(data);
  } catch (error) {
    console.error('Error in pricing limits PUT:', error);
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 403 }
    );
  }
}

// DELETE /api/admin/pricing-limits/[limitId]
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    await requireSuperAdmin();
    
    const { limitId } = await params;
    const adminClient = getSupabaseServerAdminClient();
    
    // Soft delete by setting is_active to false
    const { error } = await adminClient
      .from('pricing_limit_definitions')
      .update({ 
        is_active: false,
        updated_at: new Date().toISOString()
      })
      .eq('id', limitId);
    
    if (error) {
      console.error('Error deleting pricing limit:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in pricing limits DELETE:', error);
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 403 }
    );
  }
}