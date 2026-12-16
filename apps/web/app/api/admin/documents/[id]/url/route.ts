import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { isSuperAdmin } from '@kit/admin';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export async function GET(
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

  // Get document details
  const { data: document, error } = await adminClient
    .from('account_documents')
    .select('storage_path, file_name, mime_type')
    .eq('id', id)
    .single();

  if (error || !document) {
    return NextResponse.json({ error: 'Document not found' }, { status: 404 });
  }

  // Generate signed URL
  const { data: urlData, error: urlError } = await adminClient.storage
    .from('account-documents')
    .createSignedUrl(document.storage_path, 3600); // 1 hour expiry

  if (urlError || !urlData) {
    return NextResponse.json({ error: 'Failed to generate URL' }, { status: 500 });
  }

  return NextResponse.json({
    url: urlData.signedUrl,
    fileName: document.file_name,
    mimeType: document.mime_type,
  });
}