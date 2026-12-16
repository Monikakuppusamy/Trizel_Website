import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { isSuperAdmin } from '@kit/admin';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // TRZ-358 · Next.js 16 passes the route parameters as a Promise.
  const { id } = await params;
  const client = getSupabaseServerClient();
  const isAdmin = await isSuperAdmin(client);

  if (!isAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const adminClient = getSupabaseServerAdminClient();
  const body = await request.json();

  // Build update object dynamically to handle partial updates
  const updateData: any = {};
  if ('incoterm' in body) updateData.incoterm = body.incoterm;
  if ('incoterm_code' in body) updateData.incoterm_code = body.incoterm_code;
  if ('description' in body) updateData.description = body.description;
  if ('is_active' in body) updateData.is_active = body.is_active;

  updateData.updated_at = new Date().toISOString();

  const { data, error } = await adminClient
    .from('inco_terms')
    .update(updateData)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // TRZ-358 · Next.js 16 passes the route parameters as a Promise.
  const { id } = await params;
  const client = getSupabaseServerClient();
  const isAdmin = await isSuperAdmin(client);

  if (!isAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const adminClient = getSupabaseServerAdminClient();

  const { error } = await adminClient
    .from('inco_terms')
    .delete()
    .eq('id', id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}