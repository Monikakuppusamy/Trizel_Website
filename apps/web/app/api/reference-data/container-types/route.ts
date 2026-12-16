import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export async function GET() {
  try {
    const client = getSupabaseServerClient();

    const { data, error } = await client
      .from('container_types')
      .select('id, container_type')
      .order('container_type');

    if (error) {
      console.error('Error fetching container types:', error);
      return NextResponse.json(
        { error: 'Failed to fetch container types' },
        { status: 500 }
      );
    }

    return NextResponse.json(data || []);
  } catch (error) {
    console.error('Error in container-types API:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}