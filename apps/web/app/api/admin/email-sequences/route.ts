import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { isSuperAdmin } from '@kit/admin';

export async function GET() {
  const client = getSupabaseServerClient();
  
  // Check if user is super admin
  const isAdmin = await isSuperAdmin(client);
  if (!isAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const { data, error } = await client
      .from('usage_email_sequences')
      .select('*')
      .order('trigger_type', { ascending: true })
      .order('threshold_percentage', { ascending: true });

    if (error) {
      console.error('Error fetching email sequences:', error);
      return NextResponse.json({ error: 'Failed to fetch email sequences' }, { status: 500 });
    }

    return NextResponse.json(data || []);
  } catch (error) {
    console.error('Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const client = getSupabaseServerClient();
  
  // Check if user is super admin
  const isAdmin = await isSuperAdmin(client);
  if (!isAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await request.json();
    
    const { data, error } = await client
      .from('usage_email_sequences')
      .insert([body])
      .select()
      .single();

    if (error) {
      console.error('Error creating email sequence:', error);
      return NextResponse.json({ error: 'Failed to create email sequence' }, { status: 500 });
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}