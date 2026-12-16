import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { isSuperAdmin } from '@kit/admin';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const client = getSupabaseServerClient();
  
  // Check if user is super admin
  const isAdmin = await isSuperAdmin(client);
  if (!isAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const { id } = await params;
  const adminClient = getSupabaseServerAdminClient();

  try {
    const body = await request.json();
    const { isActive } = body;
    
    const { data, error } = await adminClient
      .from('pricing_tiers')
      .update({ is_active: isActive })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Error toggling pricing tier:', error);
      return NextResponse.json({ error: 'Failed to toggle pricing tier' }, { status: 500 });
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}