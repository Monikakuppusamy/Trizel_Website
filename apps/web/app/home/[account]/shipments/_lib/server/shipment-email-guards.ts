import { emailAttachmentPathBelongsToEmail } from '../../../../../../supabase/functions/_shared/invoice-ownership';

// ----------------------------------------------------------------
// Pure guards for the shipment email processor (no I/O, so they can be tested
// without a database or a storage client).
// ----------------------------------------------------------------

export interface MailAttachmentRow {
  file_name: string;
  mime_type: string;
  size_bytes: number;
  storage_path: string;
}

/**
 * Of the attachment rows of one mail, the ones the processor may download.
 *
 * The processor downloads with the service role, which ignores storage policies,
 * so the object named by email_attachments.storage_path must sit under the mail's
 * own `{account_id}/{email_id}/` folder, which is exactly what the ingest route
 * writes. This is the same check process-incoming-emails applies to invoice mail
 * (emailAttachmentPathBelongsToEmail); a row that names anything else, such as
 * another tenant's object, is never offered for download.
 */
export function attachmentsUnderOwnFolder<T extends Pick<MailAttachmentRow, 'storage_path'>>(
  attachments: readonly T[],
  accountId: string,
  emailId: string,
): T[] {
  return attachments.filter((a) =>
    emailAttachmentPathBelongsToEmail(a.storage_path, accountId, emailId),
  );
}

/** An import still 'pending' or 'processing' this long after its last update is treated as abandoned. */
export const STALE_IMPORT_MS = 30 * 60 * 1000;

/**
 * The status a mail must be left in when its shipment_email_imports claim already
 * exists (the insert hit the unique incoming_email_id), given the existing import's
 * status and last update. Returns null to leave the mail alone.
 *
 * Without this a mail stays `processing` for ever once it has been claimed, and the
 * cron, which selects `processing` shipment mail oldest first, meets it again on
 * every run.
 *   processed          -> 'processed'  (the work was done)
 *   failed | rejected  -> 'failed'     (the outcome was an error; Failed Invoices shows it)
 *   pending | processing, updated within STALE_IMPORT_MS -> null: another run may still be working on it
 *   pending | processing, older than that (a run that died) -> 'failed'
 *   unknown / no import row (the claim failed for another reason) -> null
 */
export function statusForAlreadyClaimedMail(
  importStatus: string | null | undefined,
  importUpdatedAt: string | null | undefined,
  now: number = Date.now(),
): 'processed' | 'failed' | null {
  switch (importStatus) {
    case 'processed':
      return 'processed';
    case 'failed':
    case 'rejected':
      return 'failed';
    case 'pending':
    case 'processing': {
      const updated = importUpdatedAt ? Date.parse(importUpdatedAt) : NaN;
      return Number.isFinite(updated) && now - updated > STALE_IMPORT_MS ? 'failed' : null;
    }
    default:
      return null;
  }
}
