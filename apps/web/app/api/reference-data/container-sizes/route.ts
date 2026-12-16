import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    const containerTypeId = searchParams.get('container_type_id');
    
    const client = getSupabaseServerClient();

    let query = client
      .from('container_sizes')
      .select('id, size_code, teu_equivalent');

    if (containerTypeId) {
      query = query.eq('container_type_id', containerTypeId);
    }

    const { data, error } = await query.order('size_code');

    if (error) {
      console.error('Error fetching container sizes:', error);
      return NextResponse.json(
        { error: 'Failed to fetch container sizes' },
        { status: 500 }
      );
    }

    return NextResponse.json(data || []);
  } catch (error) {
    console.error('Error in container-sizes API:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}