'use server';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

const UploadDocumentSchema = z.object({
  applicationId: z.string(),
  documentType: z.string(),
  fileName: z.string(),
  fileSize: z.number(),
  mimeType: z.string(),
  fileData: z.string(), // Base64 encoded
});

const GetDocumentUrlSchema = z.object({
  documentId: z.string(),
  applicationId: z.string(),
});

export const getDocumentUrlAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const client = getSupabaseServerClient();
    
    const ctx = {
      userId: user.id,
      documentId: data.documentId,
      applicationId: data.applicationId,
    };
    
    logger.info(ctx, 'Getting document URL');
    
    try {
      // Verify user owns this application and document
      const { data: document, error } = await client
        .from('account_documents')
        .select(`
          id,
          storage_path,
          file_name,
          mime_type,
          shipper_application_id
        `)
        .eq('id', data.documentId)
        .eq('shipper_application_id', data.applicationId)
        .single();
        
      if (error || !document) {
        logger.error({ ...ctx, error }, 'Document not found');
        return {
          success: false,
          error: 'Document not found',
        };
      }
      
      // Verify application belongs to user
      const { data: application, error: appError } = await client
        .from('shipper_account_applications')
        .select('id')
        .eq('id', data.applicationId)
        .eq('user_id', user.id)
        .single();
        
      if (appError || !application) {
        logger.error({ ...ctx, error: appError }, 'Access denied');
        return {
          success: false,
          error: 'Access denied',
        };
      }
      
      // Generate signed URL
      const { data: urlData, error: urlError } = await client.storage
        .from('account-documents')
        .createSignedUrl(document.storage_path, 3600); // 1 hour
        
      if (urlError || !urlData) {
        logger.error({ ...ctx, error: urlError }, 'Failed to generate URL');
        return {
          success: false,
          error: 'Failed to generate document URL',
        };
      }
      
      return {
        success: true,
        url: urlData.signedUrl,
        fileName: document.file_name,
        mimeType: document.mime_type,
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error getting document URL');
      return {
        success: false,
        error: 'Failed to get document',
      };
    }
  },
  {
    auth: true,
    schema: GetDocumentUrlSchema,
  }
);

export const uploadDocumentAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const client = getSupabaseServerClient();

    const ctx = {
      userId: user.id,
      applicationId: data.applicationId,
      documentType: data.documentType,
    };

    logger.info(ctx, 'Uploading document for application');

    try {
      // Verify user owns this application
      const { data: application, error: appError } = await client
        .from('shipper_account_applications')
        .select('id')
        .eq('id', data.applicationId)
        .eq('user_id', user.id)
        .single();

      if (appError || !application) {
        logger.error({ ...ctx, error: appError }, 'Application not found');
        return {
          success: false,
          error: 'Application not found',
        };
      }

      // Extract base64 data
      const base64Data = data.fileData.split(',')[1]!;
      const fileBuffer = Buffer.from(base64Data, 'base64');

      // Create storage path
      const storagePath = `shipper-applications/${data.applicationId}/${data.documentType}-${Date.now()}-${data.fileName}`;

      // Upload to Supabase Storage
      const { error: uploadError } = await client.storage
        .from('account-documents')
        .upload(storagePath, fileBuffer, {
          contentType: data.mimeType,
          upsert: false,
        });

      if (uploadError) {
        logger.error({ ...ctx, error: uploadError }, 'Failed to upload file');
        return {
          success: false,
          error: 'Failed to upload file',
        };
      }

      // Check if document already exists for this type
      const { data: existingDoc } = await client
        .from('account_documents')
        .select('id')
        .eq('shipper_application_id', data.applicationId)
        .eq('document_type', data.documentType)
        .single();

      if (existingDoc) {
        // Update existing document
        const { error: updateError } = await client
          .from('account_documents')
          .update({
            file_name: data.fileName,
            file_size: data.fileSize,
            mime_type: data.mimeType,
            storage_path: storagePath,
            status: 'pending',
            updated_at: new Date().toISOString(),
          })
          .eq('id', existingDoc.id);

        if (updateError) {
          logger.error({ ...ctx, error: updateError }, 'Failed to update document record');
          return {
            success: false,
            error: 'Failed to update document record',
          };
        }
      } else {
        // Create new document record
        const { error: insertError } = await client
          .from('account_documents')
          .insert({
            shipper_application_id: data.applicationId,
            document_type: data.documentType,
            document_name: data.documentType.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
            file_name: data.fileName,
            file_size: data.fileSize,
            mime_type: data.mimeType,
            storage_path: storagePath,
            status: 'pending',
          });

        if (insertError) {
          logger.error({ ...ctx, error: insertError }, 'Failed to create document record');
          return {
            success: false,
            error: 'Failed to create document record',
          };
        }
      }

      // Update application status if all documents are uploaded
      const { data: allDocs } = await client
        .from('account_documents')
        .select('document_type')
        .eq('shipper_application_id', data.applicationId);

      const uploadedTypes = allDocs?.map(doc => doc.document_type) || [];
      const requiredTypes = ['company_registration', 'tax_id', 'bank_statement'];
      const allUploaded = requiredTypes.every(type => uploadedTypes.includes(type));

      if (allUploaded) {
        await client
          .from('shipper_account_applications')
          .update({
            application_status: 'under_review',
            updated_at: new Date().toISOString(),
          })
          .eq('id', data.applicationId);
      }

      logger.info({ ...ctx }, 'Document uploaded successfully');

      return {
        success: true,
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error uploading document');

      return {
        success: false,
        error: 'Failed to upload document. Please try again.',
      };
    }
  },
  {
    auth: true,
    schema: UploadDocumentSchema,
  },
);