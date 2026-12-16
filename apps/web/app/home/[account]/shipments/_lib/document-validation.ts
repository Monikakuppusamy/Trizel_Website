/**
 * Shared validation constants for document management.
 * This file has NO 'use server' or 'use client' directives — it is a pure
 * constants module importable by both server and client code.
 */

export const DOCUMENT_VALIDATION_RULES = {
  maxFileSize: 20971520, // 20MB in bytes
  maxFileSizeMB: 20,
  acceptedMimeTypes: [
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/tiff',
    // Excel
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // .xlsx
    'application/vnd.ms-excel', // .xls
    // Word
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // .docx
    'application/msword', // .doc
  ] as const,
  acceptedExtensions: [
    '.pdf',
    '.jpg',
    '.jpeg',
    '.png',
    '.tiff',
    '.tif',
    '.xlsx',
    '.xls',
    '.docx',
    '.doc',
  ] as const,
  maxCustomTypeLabelLength: 100,
} as const;

// ----------------------------------------------------------------
// Storage-safe file name validation
// ----------------------------------------------------------------
//
// Supabase Storage rejects object keys containing characters outside a fixed
// allow-list (storage-api `mustBeValidKey`). The upload action uses the raw
// file name as part of the object key, so a name with e.g. square brackets
// ("report[3].pdf") fails the upload with an opaque "Invalid key" error. We
// validate up-front and surface a clear, actionable message instead of
// sanitizing (the original file name is preserved).
//
// Allowed: letters, digits, underscore, and  / ! - . * ' ( ) space & $ @ = ; : + , ?
const STORAGE_VALID_KEY_REGEX =
  /^(?:\w|\/|!|-|\.|\*|'|\(|\)| |&|\$|@|=|;|:|\+|,|\?)*$/;

/** True when the file name only uses characters Supabase Storage permits in a key. */
export function isValidStorageFileName(fileName: string): boolean {
  return STORAGE_VALID_KEY_REGEX.test(fileName);
}

/** The distinct characters in the file name that Supabase Storage would reject. */
export function getInvalidStorageNameChars(fileName: string): string[] {
  const invalid = new Set<string>();
  for (const ch of fileName) {
    if (!isValidStorageFileName(ch)) {
      invalid.add(ch);
    }
  }
  return [...invalid];
}

export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  bill_of_lading: 'Bill of Lading',
  packing_list: 'Packing List',
  commercial_invoice: 'Commercial Invoice',
  arrival_notice: 'Arrival Notice',
  delivery_order: 'Delivery Order',
  customs_entry: 'Customs Entry',
  certificate_of_origin: 'Certificate of Origin',
  dg_declaration: 'DG Declaration',
  insurance_certificate: 'Insurance Certificate',
  fumigation_certificate: 'Fumigation Certificate',
  other: 'Other',
};

export const DOCUMENT_TYPES = [
  'bill_of_lading',
  'packing_list',
  'commercial_invoice',
  'arrival_notice',
  'delivery_order',
  'customs_entry',
  'certificate_of_origin',
  'dg_declaration',
  'insurance_certificate',
  'fumigation_certificate',
  'other',
] as const satisfies readonly string[];

export const ENTITY_TYPES = ['hbl', 'container'] as const satisfies readonly string[];
