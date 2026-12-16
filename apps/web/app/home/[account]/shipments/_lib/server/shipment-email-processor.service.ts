import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';

import { getLogger } from '@kit/shared/logger';
import { Database, Json } from '~/lib/database.types';

import { SHIPMENT_EMAIL_LIMITS } from './shipment-email.config';
import {
  attachmentToCsv,
  isSupportedShipmentAttachment,
} from './email-attachment-parser';
import { resolveSenderAuthorization } from './shipment-email-allowlist';
import { toConfirmRows } from './shipment-email-confirm-mapping';
import {
  attachmentsUnderOwnFolder,
  statusForAlreadyClaimedMail,
} from './shipment-email-guards';
import { notifyShipmentEmailOutcome } from './shipment-email-notification';
import { buildAnnotatedReplyAttachment } from './shipment-email-reply-attachment';
import {
  confirmShipmentImport,
  parseShipmentTemplate,
} from './shipment-upload-core';

// ----------------------------------------------------------------
// Shipment email processor.
//
// Drains shipment-typed inbound emails and imports their CSV/XLSX attachment by
// reusing the shared upload core. Unattended policy = "import the valid rows,
// report the rest". Runs with the admin client (no user session) from the cron
// route; idempotent via the unique incoming_email_id on shipment_email_imports.
// ----------------------------------------------------------------

interface PendingEmail {
  id: string;
  account_id: string;
  sender: string | null;
}

export interface ShipmentEmailResult {
  emailId: string;
  status: 'processed' | 'rejected' | 'failed' | 'skipped';
  detail: string;
}

/** Update the import + email rows and send the outcome notification. */
async function finalize(
  client: SupabaseClient<Database>,
  p: {
    importId: string;
    emailId: string;
    accountId: string;
    accountSlug: string;
    sender: string | null;
    fileName: string;
    status: 'processed' | 'rejected' | 'failed';
    detail: string;
    summary?: Record<string, unknown> | null;
    attachment?: { filename: string; content: string; contentType: string };
  },
): Promise<ShipmentEmailResult> {
  const nowIso = new Date().toISOString();

  await client
    .from('shipment_email_imports')
    .update({
      status: p.status,
      rejection_reason: p.status === 'rejected' ? p.detail : null,
      error_message: p.status === 'failed' ? p.detail : null,
      summary: (p.summary ?? null) as Json,
      attachment_file_name: p.fileName,
      processed_at: nowIso,
    })
    .eq('id', p.importId);

  await client
    .from('incoming_emails')
    .update({
      status: p.status === 'processed' ? 'processed' : 'failed',
      error_message: p.status === 'processed' ? null : p.detail,
      processed_at: nowIso,
    })
    .eq('id', p.emailId);

  await notifyShipmentEmailOutcome(client, {
    accountId: p.accountId,
    accountSlug: p.accountSlug,
    sender: p.sender,
    fileName: p.fileName,
    status: p.status,
    detail: p.detail,
    attachment: p.attachment,
  });

  return { emailId: p.emailId, status: p.status, detail: p.detail };
}

/** Process a single shipment email end-to-end. Never throws. */
export async function processShipmentEmail(
  client: SupabaseClient<Database>,
  email: PendingEmail,
): Promise<ShipmentEmailResult> {
  const logger = await getLogger();
  const ctx = { name: 'shipments.email.process', emailId: email.id };

  // 1. Idempotency — claim via the unique incoming_email_id. A conflict means
  //    another run already handled (or is handling) this email.
  const { data: claim, error: claimError } = await client
    .from('shipment_email_imports')
    .insert({
      incoming_email_id: email.id,
      account_id: email.account_id,
      sender: email.sender,
      status: 'processing',
    })
    .select('id')
    .single();

  if (claimError || !claim) {
    logger.info({ ...ctx, error: claimError }, 'Email already claimed — skipping');

    // Leave the mail in a final status. It was selected because it is 'processing'; if
    // it stays so, the cron meets it again on every run and, with a batch limit, a pile
    // of such mails starves everyone else's. The status is taken from the existing
    // import (see statusForAlreadyClaimedMail); an import still running leaves it alone.
    const { data: existing } = await client
      .from('shipment_email_imports')
      .select('status, updated_at')
      .eq('incoming_email_id', email.id)
      .maybeSingle();
    const settled = statusForAlreadyClaimedMail(existing?.status, existing?.updated_at);
    if (settled) {
      await client
        .from('incoming_emails')
        .update({ status: settled })
        .eq('id', email.id)
        .eq('status', 'processing');
    }

    return { emailId: email.id, status: 'skipped', detail: 'Already processed' };
  }

  const importId = claim.id;
  const { data: account } = await client
    .from('accounts')
    .select('slug')
    .eq('id', email.account_id)
    .single();
  const accountSlug = account?.slug ?? '';

  const base = {
    importId,
    emailId: email.id,
    accountId: email.account_id,
    accountSlug,
    sender: email.sender,
  };

  try {
    // 2. Allow-list.
    const auth = await resolveSenderAuthorization(client, email.account_id, email.sender);
    if (!auth.allowed || !auth.actorUserId) {
      return finalize(client, {
        ...base,
        fileName: '(attachment not read)',
        status: 'rejected',
        detail: auth.reason ?? 'Sender is not authorised for this account',
      });
    }

    // 3. Pick a supported attachment.
    const { data: attachments } = await client
      .from('email_attachments')
      .select('file_name, mime_type, size_bytes, storage_path')
      .eq('incoming_email_id', email.id);

    const supported = (attachments ?? []).filter((a) =>
      isSupportedShipmentAttachment(a.file_name, a.mime_type),
    );
    // The download below uses the service role. Only an object under this mail's own
    // `{account_id}/{email_id}/` folder may be read; a row naming anything else (for
    // example another tenant's file) is refused, never downloaded.
    const attachment = attachmentsUnderOwnFolder(supported, email.account_id, email.id)[0];
    if (!attachment && supported.length > 0) {
      logger.warn(
        { ...ctx, accountId: email.account_id },
        'Refusing shipment attachment: storage_path is not under the email own folder',
      );
      return finalize(client, {
        ...base,
        fileName: supported[0]?.file_name ?? '(attachment refused)',
        status: 'failed',
        detail: 'The attachment path does not belong to this email, so it was not read',
      });
    }
    if (!attachment) {
      return finalize(client, {
        ...base,
        fileName: '(no attachment)',
        status: 'rejected',
        detail: 'No CSV or XLSX attachment found',
      });
    }

    const fileName = attachment.file_name;
    if ((attachment.size_bytes ?? 0) > SHIPMENT_EMAIL_LIMITS.maxAttachmentBytes) {
      return finalize(client, {
        ...base,
        fileName,
        status: 'rejected',
        detail: `Attachment exceeds the ${SHIPMENT_EMAIL_LIMITS.maxAttachmentBytes}-byte limit`,
      });
    }

    // 4. Download + normalise to CSV.
    const { data: blob, error: dlError } = await client.storage
      .from('email-attachments')
      .download(attachment.storage_path);
    if (dlError || !blob) {
      return finalize(client, {
        ...base,
        fileName,
        status: 'failed',
        detail: 'Could not download the attachment',
      });
    }

    let csv: string;
    try {
      csv = await attachmentToCsv(
        Buffer.from(await blob.arrayBuffer()),
        fileName,
        attachment.mime_type,
      );
    } catch (error) {
      logger.warn({ ...ctx, error }, 'Attachment parse failed');
      return finalize(client, {
        ...base,
        fileName,
        status: 'failed',
        detail: 'Could not read the attachment contents',
      });
    }

    // 5. Row cap (excluding the header).
    const dataRows =
      csv.split(/\r?\n/).filter((l) => l.trim() !== '').length - 1;
    if (dataRows > SHIPMENT_EMAIL_LIMITS.maxRows) {
      return finalize(client, {
        ...base,
        fileName,
        status: 'rejected',
        detail: `Too many rows (${dataRows} > ${SHIPMENT_EMAIL_LIMITS.maxRows})`,
      });
    }

    // 6. Parse with the shared core.
    const parsed = await parseShipmentTemplate(client, {
      accountId: email.account_id,
      fileContent: csv,
      fileName,
    });
    if (!parsed.success) {
      return finalize(client, {
        ...base,
        fileName,
        status: 'failed',
        detail:
          parsed.error === 'invalid_headers'
            ? 'Invalid template headers'
            : parsed.error,
      });
    }

    // 7. Import the valid rows (policy: import valid, report the rest).
    const rows = toConfirmRows(parsed.rows);
    const result =
      rows.length > 0
        ? await confirmShipmentImport(
            client,
            { id: auth.actorUserId },
            { accountId: email.account_id, accountSlug, fileName, rows },
          )
        : { createdCount: 0, updatedCount: 0 };

    const s = parsed.summary;
    const parts = [`${result.createdCount} created`, `${result.updatedCount} updated`];
    if (s.errorCount) parts.push(`${s.errorCount} row(s) skipped (errors)`);
    if (s.unmatchedCount) parts.push(`${s.unmatchedCount} unmatched PO(s)`);
    if (s.skipCount) parts.push(`${s.skipCount} unchanged`);

    // Best-effort: attach the sender's original file back with a per-row
    // "Import Status" column. Never let a failure here block the import or
    // its notification — worst case the reply just goes out without it.
    let replyAttachment: { filename: string; content: string; contentType: string } | undefined;
    try {
      replyAttachment = await buildAnnotatedReplyAttachment({
        normalizedCsv: csv,
        rows: parsed.rows,
        originalFileName: fileName,
        originalMimeType: attachment.mime_type,
      });
    } catch (error) {
      logger.warn({ ...ctx, error }, 'Failed to build annotated reply attachment');
    }

    return finalize(client, {
      ...base,
      fileName,
      status: 'processed',
      detail: parts.join(', '),
      summary: {
        ...s,
        createdCount: result.createdCount,
        updatedCount: result.updatedCount,
      },
      attachment: replyAttachment,
    });
  } catch (error) {
    logger.error({ ...ctx, error }, 'Unexpected error processing shipment email');
    return finalize(client, {
      ...base,
      fileName: '(unknown)',
      status: 'failed',
      detail: 'Unexpected error while processing the email',
    });
  }
}

/** Drain a batch of pending shipment emails. */
export async function processPendingShipmentEmails(
  client: SupabaseClient<Database>,
): Promise<ShipmentEmailResult[]> {
  const { data: emails } = await client
    .from('incoming_emails')
    .select('id, account_id, sender')
    .eq('status', 'processing')
    .eq('entity_type', 'shipment')
    // Oldest first, so a backlog of one tenant's mail is worked off in arrival order
    // and cannot hold back mail that arrived later.
    .order('received_at', { ascending: true })
    .limit(SHIPMENT_EMAIL_LIMITS.batchSize);

  const results: ShipmentEmailResult[] = [];
  for (const email of emails ?? []) {
    // account_id is nullable on incoming_emails; a shipment email without one
    // can't be processed (the webhook always sets it, so this is defensive).
    if (!email.account_id) continue;
    results.push(
      await processShipmentEmail(client, {
        id: email.id,
        account_id: email.account_id,
        sender: email.sender,
      }),
    );
  }
  return results;
}
