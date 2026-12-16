import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { isSuperAdmin } from '@kit/admin';

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const client = getSupabaseServerClient();
  
  // Check if user is super admin
  const isAdmin = await isSuperAdmin(client);
  if (!isAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const { id } = await params;
    const body = await request.json();
    
    const { data, error } = await client
      .from('usage_email_sequences')
      .update({
        name: body.name,
        description: body.description,
        trigger_type: body.trigger_type,
        threshold_percentage: body.threshold_percentage,
        email_subject: body.email_subject,
        email_template: body.email_template,
        is_active: body.is_active,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Error updating email sequence:', error);
      return NextResponse.json({ error: 'Failed to update email sequence' }, { status: 500 });
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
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

  try {
    const { error } = await client
      .from('usage_email_sequences')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('Error deleting email sequence:', error);
      return NextResponse.json({ error: 'Failed to delete email sequence' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}