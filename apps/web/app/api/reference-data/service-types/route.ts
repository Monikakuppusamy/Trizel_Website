import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export async function GET() {
  try {
    const client = getSupabaseServerClient();

    const { data, error } = await client
      .from('service_types')
      .select('id, service_type')
      .order('service_type');

    if (error) {
      console.error('Error fetching service types:', error);
      return NextResponse.json(
        { error: 'Failed to fetch service types' },
        { status: 500 }
      );
    }

    return NextResponse.json(data || []);
  } catch (error) {
    console.error('Error in service-types API:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}