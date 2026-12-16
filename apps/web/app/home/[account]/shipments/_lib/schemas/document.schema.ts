import { z } from 'zod';

import {
  DOCUMENT_TYPES,
  DOCUMENT_VALIDATION_RULES,
  ENTITY_TYPES,
  isValidStorageFileName,
} from '../document-validation';

export const UploadDocumentSchema = z
  .object({
    accountId: z.string().uuid(),
    entityType: z.enum(ENTITY_TYPES),
    entityId: z.string().uuid(),
    documentType: z.enum(DOCUMENT_TYPES),
    customTypeLabel: z
      .string()
      .max(DOCUMENT_VALIDATION_RULES.maxCustomTypeLabelLength)
      .trim()
      .optional(),
    fileName: z
      .string()
      .min(1)
      .refine(isValidStorageFileName, {
        message:
          'The file name contains characters that cannot be used. Please rename the file and try again.',
      }),
    fileSize: z
      .number()
      .int()
      .positive()
      .max(
        DOCUMENT_VALIDATION_RULES.maxFileSize,
        `File exceeds ${DOCUMENT_VALIDATION_RULES.maxFileSizeMB}MB limit`,
      ),
    mimeType: z.enum(
      DOCUMENT_VALIDATION_RULES.acceptedMimeTypes as unknown as [string, ...string[]],
    ),
    fileData: z.string().min(1), // base64 encoded
  })
  .refine(
    (data) =>
      data.documentType !== 'other' ||
      (data.customTypeLabel && data.customTypeLabel.length > 0),
    {
      message: 'Custom type label is required when document type is "other"',
      path: ['customTypeLabel'],
    },
  );

export const DownloadDocumentSchema = z.object({
  accountId: z.string().uuid(),
  documentId: z.string().uuid(),
});

export const CheckDocumentExistsSchema = z.object({
  accountId: z.string().uuid(),
  entityType: z.enum(ENTITY_TYPES),
  entityId: z.string().uuid(),
  documentType: z.enum(DOCUMENT_TYPES),
  customTypeLabel: z
    .string()
    .max(DOCUMENT_VALIDATION_RULES.maxCustomTypeLabelLength)
    .trim()
    .optional(),
});

export const SetDocumentLspVisibilitySchema = z.object({
  accountId: z.string().uuid(),
  documentId: z.string().uuid(),
  visible: z.boolean(),
});

export type UploadDocumentInput = z.infer<typeof UploadDocumentSchema>;
export type DownloadDocumentInput = z.infer<typeof DownloadDocumentSchema>;
export type CheckDocumentExistsInput = z.infer<typeof CheckDocumentExistsSchema>;
export type SetDocumentLspVisibilityInput = z.infer<
  typeof SetDocumentLspVisibilitySchema
>;
