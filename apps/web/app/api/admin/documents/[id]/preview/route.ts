import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { requireSuperAdmin } from '~/lib/server/require-super-admin';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // TRZ-358 · Next.js 16 passes the route parameters as a Promise.
  const { id } = await params;
  try {
    // Ensure user is super admin
    await requireSuperAdmin();
    
    const adminClient = getSupabaseServerAdminClient();
    const documentId = id;
    
    // Get document details
    const { data: document, error } = await adminClient
      .from('account_documents')
      .select('storage_path, file_name, mime_type')
      .eq('id', documentId)
      .single();
      
    if (error || !document) {
      return NextResponse.json(
        { error: 'Document not found' },
        { status: 404 }
      );
    }
    
    // Download the file from storage
    const { data: fileData, error: downloadError } = await adminClient
      .storage
      .from('account-documents')
      .download(document.storage_path);
      
    if (downloadError || !fileData) {
      console.error('Storage download error:', downloadError);
      return NextResponse.json(
        { error: 'Failed to download document from storage' },
        { status: 500 }
      );
    }
    
    // Convert blob to buffer
    const buffer = Buffer.from(await fileData.arrayBuffer());
    
    // Return the file with appropriate headers for preview (inline display)
    return new NextResponse(buffer, {
      headers: {
        'Content-Type': document.mime_type || 'application/octet-stream',
        'Content-Disposition': `inline; filename="${document.file_name}"`,
        'Content-Length': buffer.length.toString(),
      },
    });
  } catch (error) {
    console.error('Document preview error:', error);
    return NextResponse.json(
      { error: 'Failed to preview document' },
      { status: 500 }
    );
  }
}