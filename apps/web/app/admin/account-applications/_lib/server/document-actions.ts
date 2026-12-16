'use server';

import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { requireSuperAdmin } from '~/lib/server/require-super-admin';

interface ReviewDocumentParams {
  documentId: string;
  status: 'verified' | 'rejected';
  notes?: string;
}

export async function reviewDocumentAction({
  documentId,
  status,
  notes,
}: ReviewDocumentParams) {
  // Ensure user is super admin
  await requireSuperAdmin();
  
  // Get the current user from the regular client (for auth)
  const client = getSupabaseServerClient();
  const { data: { user } } = await client.auth.getUser();
  
  if (!user) {
    throw new Error('User not authenticated');
  }

  // Use admin client for the database operation
  const adminClient = getSupabaseServerAdminClient();
  
  // Update document status
  const { error } = await adminClient
    .from('account_documents')
    .update({
      status,
      verified_by: user.id,
      verified_at: new Date().toISOString(),
      verification_notes: notes,
    })
    .eq('id', documentId);
    
  if (error) {
    console.error('Error updating document status:', error);
    throw new Error('Failed to update document status');
  }
  
  return { success: true };
}

export async function getDocumentDownloadUrl(documentId: string) {
  // Ensure user is super admin
  await requireSuperAdmin();
  
  const adminClient = getSupabaseServerAdminClient();
  
  // Get document details
  const { data: document, error } = await adminClient
    .from('account_documents')
    .select('storage_path, file_name')
    .eq('id', documentId)
    .single();
    
  if (error) {
    console.error('Error fetching document:', error);
    throw new Error('Document not found');
  }
  
  if (!document || !document.storage_path) {
    console.error('Document or storage path missing:', document);
    throw new Error('Document storage path not found');
  }
  
  console.log('Generating signed URL for storage path:', document.storage_path);
  
  // Generate signed URL for download using admin privileges
  const { data, error: urlError } = await adminClient
    .storage
    .from('account-documents')
    .createSignedUrl(document.storage_path, 3600, {
      download: true,
      transform: undefined
    });
    
  if (urlError) {
    console.error('Error generating signed URL:', urlError);
    throw new Error(`Failed to generate download URL: ${urlError.message}`);
  }
  
  if (!data?.signedUrl) {
    console.error('No signed URL returned from storage');
    throw new Error('Failed to generate download URL - no URL returned');
  }
  
  console.log('Generated signed URL successfully:', data.signedUrl.substring(0, 50) + '...');
  
  return data.signedUrl;
}