'use server';

import 'server-only';

import { revalidatePath } from 'next/cache';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  CheckDocumentExistsSchema,
  DownloadDocumentSchema,
  SetDocumentLspVisibilitySchema,
  UploadDocumentSchema,
} from '../schemas/document.schema';
import { getInvalidStorageNameChars } from '../document-validation';

// ----------------------------------------------------------------
// downloadDocumentAction
// ----------------------------------------------------------------

/**
 * Generate a signed download URL for a document.
 *
 * Returns a 1-hour signed URL for the document file so the UI can open it
 * in a new tab. RLS on shipment_documents ensures the caller can only access
 * documents visible to their account.
 */
export const downloadDocumentAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const ctx = {
      name: 'download-document',
      userId: user.id,
      documentId: data.documentId,
    };

    logger.info(ctx, 'Fetching document record');

    const client = getSupabaseServerClient();

    const { data: doc, error: fetchError } = await client
      .from('shipment_documents')
      .select('file_path, file_name, status, account_id')
      .eq('id', data.documentId)
      .maybeSingle();

    if (fetchError) {
      logger.error({ ...ctx, error: fetchError }, 'Failed to fetch document record');
      throw new Error('Failed to fetch document');
    }

    if (!doc) {
      logger.warn(ctx, 'Document not found');
      throw new Error('Document not found');
    }

    logger.info(ctx, 'Creating signed URL');

    const { data: signedUrlData, error: signedUrlError } = await client.storage
      .from('shipment-documents')
      .createSignedUrl(doc.file_path, 3600);

    if (signedUrlError || !signedUrlData) {
      logger.error(
        { ...ctx, error: signedUrlError },
        'Failed to generate signed URL',
      );
      throw new Error('Failed to generate download URL');
    }

    logger.info(ctx, 'Signed URL created successfully');

    return {
      success: true as const,
      signedUrl: signedUrlData.signedUrl,
      fileName: doc.file_name,
    };
  },
  {
    auth: true,
    schema: DownloadDocumentSchema,
  },
);

// ----------------------------------------------------------------
// checkDocumentExistsAction
// ----------------------------------------------------------------

/**
 * Pre-flight check: determine whether an active document of a given type
 * already exists for an entity.
 *
 * The UI uses this before presenting the upload form to warn the user:
 * "A Bill of Lading already exists. Uploading will create version 2."
 *
 * RLS on shipment_documents handles account scoping automatically.
 */
export const checkDocumentExistsAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const ctx = {
      name: 'check-document-exists',
      userId: user.id,
      entityId: data.entityId,
      documentType: data.documentType,
    };

    logger.info(ctx, 'Checking if document exists');

    const client = getSupabaseServerClient();

    let query = client
      .from('shipment_documents')
      .select('id, version_number')
      .eq('entity_type', data.entityType)
      .eq('entity_id', data.entityId)
      .eq('document_type', data.documentType)
      .eq('status', 'active')
      .is('deleted_at', null);

    // For 'other' document type, also match on custom_type_label (case-insensitive)
    if (data.documentType === 'other' && data.customTypeLabel) {
      query = query.ilike('custom_type_label', data.customTypeLabel.trim());
    }

    const { data: existing, error } = await query
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      logger.error({ ...ctx, error }, 'Failed to check document existence');
      throw new Error('Failed to check document existence');
    }

    if (!existing) {
      logger.info(ctx, 'No active document found for this type');
      return { exists: false, currentVersion: null };
    }

    logger.info(
      { ...ctx, currentVersion: existing.version_number },
      'Active document found',
    );

    return {
      exists: true,
      currentVersion: existing.version_number,
    };
  },
  {
    auth: true,
    schema: CheckDocumentExistsSchema,
  },
);

// ----------------------------------------------------------------
// uploadDocumentAction
// ----------------------------------------------------------------

/**
 * Upload a document to Supabase Storage and create a record in shipment_documents.
 *
 * When an active document of the same type already exists for the entity,
 * the previous version is atomically superseded (status = 'superseded',
 * superseded_at timestamp, superseded_by_id pointer to the new doc) before
 * the new document is inserted with an incremented version_number.
 *
 * The order of operations matters because of the partial unique index
 * idx_shipment_documents_active_unique on (entity_id, entity_type, document_type)
 * WHERE status = 'active': the existing active doc must be superseded BEFORE
 * inserting the new one or the unique index will reject the insert.
 *
 * On any failure after file upload the file is removed from storage.
 * On any failure after supersession the superseded doc is reverted to active.
 */
export const uploadDocumentAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const ctx = {
      name: 'upload-document',
      userId: user.id,
      accountId: data.accountId,
      entityType: data.entityType,
      entityId: data.entityId,
      documentType: data.documentType,
    };

    logger.info(ctx, 'Starting document upload');

    // Guard: Supabase Storage rejects keys with characters outside its allow-list.
    // Surface a clear message instead of the opaque storage "Invalid key" error.
    const invalidNameChars = getInvalidStorageNameChars(data.fileName);
    if (invalidNameChars.length > 0) {
      logger.warn(
        { ...ctx, invalidNameChars },
        'Upload rejected — file name has unsupported characters',
      );
      throw new Error(
        `The file name contains characters that cannot be used: ${invalidNameChars.join(' ')}. Please rename the file and upload again.`,
      );
    }

    const client = getSupabaseServerClient();

    // ----------------------------------------------------------
    // 0. Reject uploads to a voided (cancelled) shipment — read-only for
    //    everyone (Section 6). Resolve the owning shipment: entity_type 'hbl'
    //    → entity is the shipment; 'container' → resolve via the container.
    // ----------------------------------------------------------
    let parentShipmentId: string | null = null;

    if (data.entityType === 'container') {
      const { data: container } = await client
        .from('shipment_containers')
        .select('shipment_id')
        .eq('id', data.entityId)
        .maybeSingle();
      parentShipmentId = container?.shipment_id ?? null;
    } else {
      parentShipmentId = data.entityId;
    }

    if (parentShipmentId) {
      const { data: canManage } = await client.rpc('is_shipment_manageable', {
        p_shipment_id: parentShipmentId,
      });
      if (!canManage) {
        logger.warn(ctx, 'Upload rejected — shipment not manageable or cancelled');
        throw new Error(
          'You cannot upload documents to this shipment, or it has been cancelled',
        );
      }
    }

    // ----------------------------------------------------------
    // 1. Check for existing active document of the same type + entity
    // ----------------------------------------------------------
    let existingDocQuery = client
      .from('shipment_documents')
      .select('id, version_number')
      .eq('entity_type', data.entityType)
      .eq('entity_id', data.entityId)
      .eq('document_type', data.documentType)
      .eq('status', 'active')
      .is('deleted_at', null);

    // For 'other' document type also match on custom_type_label (case-insensitive)
    // so that two different custom labels are treated as distinct document types
    if (data.documentType === 'other' && data.customTypeLabel) {
      existingDocQuery = existingDocQuery.ilike(
        'custom_type_label',
        data.customTypeLabel.trim(),
      );
    }

    const { data: existingDoc, error: lookupError } = await existingDocQuery
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lookupError) {
      logger.error({ ...ctx, error: lookupError }, 'Failed to look up existing document');
      throw new Error('Failed to check existing documents');
    }

    if (existingDoc) {
      logger.info(
        { ...ctx, existingDocId: existingDoc.id, currentVersion: existingDoc.version_number },
        'Found existing active document — will supersede',
      );
    } else {
      logger.info(ctx, 'No existing active document found — will create version 1');
    }

    // ----------------------------------------------------------
    // 2. Upload file to Supabase Storage
    // ----------------------------------------------------------
    const storagePath = `${data.accountId}/${data.entityType}/${data.entityId}/${Date.now()}_${data.fileName}`;
    const fileBuffer = Buffer.from(data.fileData, 'base64');

    logger.info({ ...ctx, storagePath }, 'Uploading file to storage');

    const { error: uploadError } = await client.storage
      .from('shipment-documents')
      .upload(storagePath, fileBuffer, {
        contentType: data.mimeType,
        upsert: false,
      });

    if (uploadError) {
      logger.error({ ...ctx, error: uploadError }, 'Failed to upload file to storage');
      throw new Error('Failed to upload file');
    }

    logger.info({ ...ctx, storagePath }, 'File uploaded to storage successfully');

    // ----------------------------------------------------------
    // 3. Supersede the existing active document (if one exists)
    //    Must happen BEFORE inserting the new active doc to satisfy
    //    the partial unique index on (entity_id, entity_type, document_type)
    //    WHERE status = 'active'.
    // ----------------------------------------------------------
    let supersessionReverted = false;

    if (existingDoc) {
      logger.info(
        { ...ctx, existingDocId: existingDoc.id, version: existingDoc.version_number },
        `Superseding existing document version ${existingDoc.version_number}`,
      );

      const { error: supersessionError } = await client
        .from('shipment_documents')
        .update({
          status: 'superseded',
          superseded_at: new Date().toISOString(),
        })
        .eq('id', existingDoc.id);

      if (supersessionError) {
        // Clean up the uploaded file before throwing
        await client.storage.from('shipment-documents').remove([storagePath]);
        logger.error(
          { ...ctx, error: supersessionError },
          'Failed to supersede existing document — storage file removed',
        );
        throw new Error('Failed to supersede existing document version');
      }

      logger.info(
        { ...ctx, existingDocId: existingDoc.id },
        'Existing document superseded successfully',
      );
    }

    // ----------------------------------------------------------
    // 4. Insert the new document record
    // ----------------------------------------------------------
    const newVersionNumber = existingDoc ? existingDoc.version_number + 1 : 1;

    logger.info({ ...ctx, newVersionNumber }, 'Inserting new document record');

    const { data: newDoc, error: insertError } = await client
      .from('shipment_documents')
      .insert({
        account_id: data.accountId,
        entity_type: data.entityType,
        entity_id: data.entityId,
        document_type: data.documentType,
        custom_type_label:
          data.documentType === 'other' ? data.customTypeLabel!.trim() : null,
        version_number: newVersionNumber,
        status: 'active',
        file_name: data.fileName,
        file_path: storagePath,
        file_size: data.fileSize,
        mime_type: data.mimeType,
        uploaded_by: user.id,
      })
      .select('id, version_number')
      .single();

    if (insertError || !newDoc) {
      // Clean up the uploaded file
      await client.storage.from('shipment-documents').remove([storagePath]);

      // Revert supersession if we had superseded an existing doc
      if (existingDoc && !supersessionReverted) {
        supersessionReverted = true;
        const { error: revertError } = await client
          .from('shipment_documents')
          .update({
            status: 'active',
            superseded_at: null,
          })
          .eq('id', existingDoc.id);

        if (revertError) {
          logger.error(
            { ...ctx, error: revertError, existingDocId: existingDoc.id },
            'CRITICAL: Failed to revert supersession after insert failure — manual intervention required',
          );
        } else {
          logger.info(
            { ...ctx, existingDocId: existingDoc.id },
            'Supersession reverted after insert failure',
          );
        }
      }

      logger.error(
        { ...ctx, error: insertError },
        'Failed to insert document record — storage file removed, supersession reverted',
      );
      throw new Error('Failed to create document record');
    }

    logger.info(
      { ...ctx, newDocId: newDoc.id, version: newDoc.version_number },
      'New document record inserted successfully',
    );

    // ----------------------------------------------------------
    // 5. Update superseded doc with superseded_by_id (bidirectional link)
    // ----------------------------------------------------------
    if (existingDoc) {
      const { error: linkError } = await client
        .from('shipment_documents')
        .update({ superseded_by_id: newDoc.id })
        .eq('id', existingDoc.id);

      if (linkError) {
        // Non-fatal: the supersession already happened, the link is best-effort
        logger.warn(
          { ...ctx, error: linkError, existingDocId: existingDoc.id, newDocId: newDoc.id },
          'Failed to set superseded_by_id link — non-fatal, continuing',
        );
      } else {
        logger.info(
          { ...ctx, existingDocId: existingDoc.id, newDocId: newDoc.id },
          'superseded_by_id link set on previous version',
        );
      }
    }

    // ----------------------------------------------------------
    // 6. Revalidate path and return response payload
    // ----------------------------------------------------------
    revalidatePath('/home/[account]/shipments');

    logger.info(
      { ...ctx, newDocId: newDoc.id, version: newDoc.version_number, superseded: existingDoc !== null },
      'Document upload complete',
    );

    return {
      success: true as const,
      document: {
        id: newDoc.id,
        versionNumber: newDoc.version_number,
        fileName: data.fileName,
        storagePath: storagePath,
      },
      superseded: existingDoc !== null,
      previousVersion: existingDoc?.version_number ?? null,
      newVersion: newDoc.version_number,
    };
  },
  {
    auth: true,
    schema: UploadDocumentSchema,
  },
);

// ----------------------------------------------------------------
// setDocumentLspVisibilityAction
// ----------------------------------------------------------------

/**
 * Toggle whether a shipper-uploaded document is visible to the linked LSP.
 *
 * Only the account that uploaded the document (the shipper, for shipper-uploaded
 * docs) may change its visibility — enforced here by requiring the document's
 * account_id to equal the caller's workspace account_id, on top of the RLS
 * manage-party policy. LSP-uploaded documents are always visible to the shipper
 * and are not togglable from the shipper side (their account_id differs).
 */
export const setDocumentLspVisibilityAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const ctx = {
      name: 'set-document-lsp-visibility',
      userId: user.id,
      accountId: data.accountId,
      documentId: data.documentId,
      visible: data.visible,
    };

    const client = getSupabaseServerClient();

    const { data: doc, error: fetchError } = await client
      .from('shipment_documents')
      .select('id, account_id')
      .eq('id', data.documentId)
      .maybeSingle();

    if (fetchError) {
      logger.error({ ...ctx, error: fetchError }, 'Failed to fetch document');
      throw new Error('Failed to fetch document');
    }

    if (!doc) {
      return { success: false as const, error: 'Document not found.' };
    }

    // Guard: only the uploading/owning account can change LSP visibility.
    if (doc.account_id !== data.accountId) {
      return {
        success: false as const,
        error: 'You can only change LSP visibility for documents your account uploaded.',
      };
    }

    const { error: updateError } = await client
      .from('shipment_documents')
      .update({ visible_to_lsp: data.visible })
      .eq('id', data.documentId)
      .eq('account_id', data.accountId);

    if (updateError) {
      logger.error({ ...ctx, error: updateError }, 'Failed to update visibility');
      throw new Error('Failed to update document visibility');
    }

    revalidatePath('/home/[account]/shipments');

    logger.info(ctx, 'Document LSP visibility updated');

    return { success: true as const, visible: data.visible };
  },
  {
    auth: true,
    schema: SetDocumentLspVisibilitySchema,
  },
);
