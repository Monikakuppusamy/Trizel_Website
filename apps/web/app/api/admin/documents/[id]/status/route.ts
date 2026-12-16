import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { isSuperAdmin } from '@kit/admin';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';

const UpdateStatusSchema = z.object({
  status: z.enum(['verified', 'rejected']),
});

export async function PATCH(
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
  
  // Validate input
  const result = UpdateStatusSchema.safeParse(body);
  if (!result.success) {
    return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
  }

  const { status } = result.data;

  // Update document status
  const { error } = await adminClient
    .from('account_documents')
    .update({
      status,
      reviewed_at: new Date().toISOString(),
      reviewed_by: (await client.auth.getUser()).data.user?.id,
    })
    .eq('id', id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}