import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import * as crypto from 'crypto';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import { EMAIL_INGEST_DOMAIN, isAcceptedRecipient } from '~/lib/env/email-domain';

/**
 * Resend email.received webhook payload structure
 */
interface ResendEmailReceivedPayload {
  type: 'email.received';
  created_at: string;
  data: {
    email_id: string;
    created_at: string;
    from: string;
    to: string[];
    cc: string[];
    bcc: string[];
    subject: string;
    text?: string;
    html?: string;
    message_id: string;
    attachments: Array<{
      id: string;
      filename: string;
      content_type: string;
      content_disposition?: string;
      content_id?: string;
    }>;
  };
}

/**
 * Resend attachment from list endpoint
 */
interface ResendAttachmentMetadata {
  id: string;
  filename: string;
  size: number;
  content_type: string;
  content_disposition: string;
  content_id?: string;
  download_url: string; // Temporary URL valid for 1 hour
  expires_at: string;
}

/**
 * Resend attachments list response
 */
interface ResendAttachmentsListResponse {
  object: 'list';
  has_more: boolean;
  data: ResendAttachmentMetadata[];
}

/**
 * Fetch all attachments for an email from Resend API
 * Returns a map of attachment ID to its content (as Buffer)
 */
async function fetchAttachmentsFromResend(
  emailId: string
): Promise<Map<string, { content: Buffer; filename: string; contentType: string }>> {
  const resendApiKey = process.env.RESEND_API_KEY;
  const attachmentsMap = new Map<string, { content: Buffer; filename: string; contentType: string }>();

  if (!resendApiKey) {
    console.error('[EMAIL_INGESTION_ERROR] RESEND_API_KEY is not configured');
    return attachmentsMap;
  }

  // Step 1: List all attachments to get download URLs
  const listUrl = `https://api.resend.com/emails/receiving/${emailId}/attachments`;
  console.log(`[EMAIL_INGESTION] Fetching attachments list from: ${listUrl}`);

  try {
    const listResponse = await fetch(listUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
      },
    });

    if (!listResponse.ok) {
      const errorBody = await listResponse.text();
      console.error('[EMAIL_INGESTION_ERROR] Failed to list attachments:', {
        status: listResponse.status,
        statusText: listResponse.statusText,
        body: errorBody,
      });
      return attachmentsMap;
    }

    const listData = (await listResponse.json()) as ResendAttachmentsListResponse;
    console.log(`[EMAIL_INGESTION] Found ${listData.data?.length || 0} attachments`);

    if (!listData.data || listData.data.length === 0) {
      return attachmentsMap;
    }

    // Step 2: Download each attachment using the download_url
    for (const attachment of listData.data) {
      console.log(`[EMAIL_INGESTION] Downloading attachment: ${attachment.filename} from ${attachment.download_url}`);

      try {
        const downloadResponse = await fetch(attachment.download_url);

        if (!downloadResponse.ok) {
          console.error(`[EMAIL_INGESTION_ERROR] Failed to download ${attachment.filename}: ${downloadResponse.status}`);
          continue;
        }

        const arrayBuffer = await downloadResponse.arrayBuffer();
        const content = Buffer.from(arrayBuffer);

        console.log(`[EMAIL_INGESTION] Downloaded ${attachment.filename}: ${content.length} bytes`);

        attachmentsMap.set(attachment.id, {
          content,
          filename: attachment.filename,
          contentType: attachment.content_type,
        });
      } catch (downloadError) {
        console.error(`[EMAIL_INGESTION_ERROR] Error downloading ${attachment.filename}:`, downloadError);
      }
    }

    return attachmentsMap;
  } catch (error) {
    console.error(`[EMAIL_INGESTION_ERROR] Error fetching attachments for email ${emailId}:`, error);
    return attachmentsMap;
  }
}

/**
 * Fetch email content (text/html body) from Resend API
 * The webhook payload may not include the full body, so we fetch it separately
 */
async function fetchEmailContentFromResend(emailId: string): Promise<{
  text?: string;
  html?: string;
  headers?: Record<string, string>;
} | null> {
  const resendApiKey = process.env.RESEND_API_KEY;

  if (!resendApiKey) {
    console.error('[EMAIL_INGESTION_ERROR] RESEND_API_KEY is not configured');
    return null;
  }

  try {
    const response = await fetch(
      `https://api.resend.com/emails/receiving/${emailId}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
      }
    );

    if (!response.ok) {
      console.error(
        `[EMAIL_INGESTION_ERROR] Failed to fetch email content ${emailId}: ${response.status} ${response.statusText}`
      );
      return null;
    }

    const data = await response.json();
    return {
      text: data.text,
      html: data.html,
      headers: data.headers,
    };
  } catch (error) {
    console.error(`[EMAIL_INGESTION_ERROR] Error fetching email content ${emailId}:`, error);
    return null;
  }
}

/**
 * Verify Svix webhook signature (used by Resend)
 *
 * Resend uses Svix for webhooks. The signature format is:
 * - svix-id: Message ID
 * - svix-timestamp: Unix timestamp in seconds
 * - svix-signature: "v1,<base64-signature>" (can have multiple signatures separated by spaces)
 *
 * The signed content is: `${svix-id}.${svix-timestamp}.${body}`
 * The signature is HMAC-SHA256 of the signed content, base64 encoded
 */
function verifySvixSignature(
  svixId: string,
  svixTimestamp: string,
  svixSignature: string,
  payload: string,
  secret: string
): boolean {
  // Check timestamp is not too old (5 minutes tolerance)
  const timestampSeconds = parseInt(svixTimestamp, 10);
  const nowSeconds = Math.floor(Date.now() / 1000);
  const fiveMinutes = 5 * 60;

  if (isNaN(timestampSeconds) || Math.abs(nowSeconds - timestampSeconds) > fiveMinutes) {
    console.error('[EMAIL_INGESTION_ERROR] Webhook timestamp is too old or invalid', {
      timestampSeconds,
      nowSeconds,
      diff: Math.abs(nowSeconds - timestampSeconds),
    });
    return false;
  }

  // The secret from Resend starts with "whsec_" - we need to decode the base64 part after the prefix
  let secretBytes: Buffer;
  if (secret.startsWith('whsec_')) {
    secretBytes = Buffer.from(secret.substring(6), 'base64');
  } else {
    secretBytes = Buffer.from(secret, 'base64');
  }

  // Create the signed payload: `${msgId}.${timestamp}.${body}`
  const signedPayload = `${svixId}.${svixTimestamp}.${payload}`;

  // Compute expected signature
  const expectedSignature = crypto
    .createHmac('sha256', secretBytes)
    .update(signedPayload)
    .digest('base64');

  // The svix-signature header can contain multiple signatures separated by spaces
  // Each signature is in format "v1,<base64-signature>"
  const signatures = svixSignature.split(' ');

  for (const sig of signatures) {
    const [version, signatureValue] = sig.split(',');

    if (version !== 'v1') {
      continue;
    }

    // Use timing-safe comparison
    try {
      const expectedBuffer = Buffer.from(expectedSignature, 'base64');
      const receivedBuffer = Buffer.from(signatureValue!, 'base64');

      if (expectedBuffer.length === receivedBuffer.length &&
          crypto.timingSafeEqual(expectedBuffer, receivedBuffer)) {
        return true;
      }
    } catch {
      // Continue to next signature if comparison fails
      continue;
    }
  }

  console.error('[EMAIL_INGESTION_ERROR] No valid signature found');
  return false;
}

/**
 * @description POST handler for the email ingestion webhook.
 * This endpoint receives email.received events from Resend when a new email is received.
 * It processes the email, fetches attachments via Resend API, and stores everything
 * in the database for further processing.
 *
 * @param request The incoming request object.
 * @returns A NextResponse object with the result of the operation.
 */
export async function POST(request: Request) {
  const headersList = await headers();

  // Log ALL headers for debugging
  const allHeaders: Record<string, string> = {};
  headersList.forEach((value, key) => {
    // Mask sensitive values
    if (key.toLowerCase().includes('signature') || key.toLowerCase().includes('secret')) {
      allHeaders[key] = value ? `${value.substring(0, 20)}...` : 'null';
    } else {
      allHeaders[key] = value;
    }
  });
  console.log('[EMAIL_INGESTION] All received headers:', allHeaders);

  // Resend uses Svix for webhooks - check for Svix headers
  const svixId = headersList.get('svix-id');
  const svixTimestamp = headersList.get('svix-timestamp');
  const svixSignature = headersList.get('svix-signature');
  const webhookSecret = process.env.NEXT_RESEND_WEBHOOK_SECRET;

  // Log headers for debugging (remove in production)
  console.log('[EMAIL_INGESTION] Received webhook with headers:', {
    'svix-id': svixId,
    'svix-timestamp': svixTimestamp,
    'svix-signature': svixSignature ? `${svixSignature.substring(0, 20)}...` : null,
    hasSecret: !!webhookSecret,
  });

  if (!svixId || !svixTimestamp || !svixSignature || !webhookSecret) {
    console.error('[EMAIL_INGESTION_ERROR] Missing Svix headers or webhook secret.', {
      hasSvixId: !!svixId,
      hasSvixTimestamp: !!svixTimestamp,
      hasSvixSignature: !!svixSignature,
      hasWebhookSecret: !!webhookSecret,
    });
    return new NextResponse(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch (e) {
    console.error('[EMAIL_INGESTION_ERROR] Could not read raw request body:', e);
    return new NextResponse(JSON.stringify({ error: 'Bad Request' }), { status: 400 });
  }

  // Verify the webhook signature
  if (!verifySvixSignature(svixId, svixTimestamp, svixSignature, rawBody, webhookSecret)) {
    console.error('[EMAIL_INGESTION_ERROR] Invalid webhook signature.');
    return new NextResponse(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  console.log('[EMAIL_INGESTION] Webhook signature verified successfully');

  try {
    // Parse the webhook payload
    const webhookPayload = JSON.parse(rawBody) as ResendEmailReceivedPayload;

    console.log('[EMAIL_INGESTION] Webhook payload type:', webhookPayload.type);

    // Verify this is an email.received event
    if (webhookPayload.type !== 'email.received') {
      console.log(`[EMAIL_INGESTION] Ignoring non-email.received event: ${webhookPayload.type}`);
      return new NextResponse(JSON.stringify({ message: 'Event ignored' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const emailData = webhookPayload.data;
    const { email_id, from, to, subject, attachments = [] } = emailData;

    console.log(`[EMAIL_INGESTION] Processing email ${email_id} from ${from} to ${to.join(', ')}`);

    // Basic validation
    if (!to || to.length === 0 || !from || !subject) {
      console.error('[EMAIL_INGESTION_ERROR] Missing required email fields', { to, from, subject });
      return new NextResponse(JSON.stringify({ error: 'Missing required email fields' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Extract the team slug from the recipient address
    // Expected format: `invoices+{team-slug}@trizel.ai` or `invoices+{team-slug}@yourdomain.com`
    const recipientEmail = to[0]!;

    // Phase 49 / Plan 49-08 — env-isolation gate.
    // Resend webhooks are account-wide (verified against Resend docs 2026-05-24):
    // every `email.received` event fans out to every subscribed webhook URL,
    // regardless of which receiving domain the mail was addressed to. Each
    // Vercel deploy must therefore explicitly drop mail not addressed to its
    // own NEXT_PUBLIC_EMAIL_INGEST_DOMAIN — otherwise prod mail leaks into
    // dev/qa Supabases (with valid signatures, since each env has its own
    // webhook secret).
    if (!isAcceptedRecipient(recipientEmail, EMAIL_INGEST_DOMAIN)) {
      console.log(
        `[EMAIL_INGESTION] Skipping mail for ${recipientEmail} — this env expects ${EMAIL_INGEST_DOMAIN}`,
      );
      return new NextResponse(
        JSON.stringify({
          skipped: true,
          reason: 'recipient_domain_mismatch',
          expected: EMAIL_INGEST_DOMAIN,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    const slugMatch = recipientEmail.match(/\+(.+)@/);

    if (!slugMatch || !slugMatch[1]) {
      console.error(`[EMAIL_INGESTION_ERROR] Could not extract team slug from: ${recipientEmail}`);
      return new NextResponse(
        JSON.stringify({ error: 'Could not extract team slug from recipient address' }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    const teamSlug = slugMatch[1];
    console.log(`[EMAIL_INGESTION] Extracted team slug: ${teamSlug}`);

    // Route by the recipient local-part PREFIX (the text before "+"), so a
    // single ingest domain can serve multiple entity types:
    //   invoices+<slug>@…  → invoice extraction (existing)
    //   shipment+<slug>@…  → shipment CSV/XLSX import (new)
    // Unknown prefixes default to 'invoice' for backward compatibility with any
    // address already in use.
    const localPart = recipientEmail.split('@')[0] ?? '';
    const recipientPrefix = (localPart.split('+')[0] ?? '').toLowerCase();
    const entityType: 'invoice' | 'shipment' =
      recipientPrefix === 'shipment' || recipientPrefix === 'shipments'
        ? 'shipment'
        : 'invoice';
    console.log(
      `[EMAIL_INGESTION] recipient prefix "${recipientPrefix}" → entity_type "${entityType}"`,
    );

    // Look up the account_id from the team slug
    const supabaseAdmin = getSupabaseServerAdminClient();
    const { data: account, error: accountError } = await supabaseAdmin
      .from('accounts')
      .select('id')
      .eq('slug', teamSlug)
      .single();

    if (accountError || !account) {
      console.error(`[EMAIL_INGESTION_ERROR] Account not found for slug: ${teamSlug}`, accountError);
      return new NextResponse(JSON.stringify({ error: 'Account not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const accountId = account.id;
    console.log(`[EMAIL_INGESTION] Found account ${accountId} for slug ${teamSlug}`);

    // Fetch the full email content from Resend API
    // The webhook may not include the full text/html body
    const emailContent = await fetchEmailContentFromResend(email_id);
    const bodyText = emailContent?.text || emailData.text || '';
    const bodyHtml = emailContent?.html || emailData.html || '';
    const emailHeaders = emailContent?.headers || {};

    // Save the parsed email to the `incoming_emails` table
    const { data: newEmail, error: insertError } = await supabaseAdmin
      .from('incoming_emails')
      .insert({
        account_id: accountId,
        sender: from,
        recipient: recipientEmail,
        subject,
        body_text: bodyText,
        body_html: bodyHtml,
        headers: emailHeaders,
        status: 'pending',
        entity_type: entityType,
      })
      .select('id')
      .single();

    if (insertError || !newEmail) {
      console.error(`[EMAIL_INGESTION_ERROR] Failed to save email for account: ${accountId}`, insertError);
      return new NextResponse(JSON.stringify({ error: 'Failed to save email' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    console.log(`[EMAIL_INGESTION] Saved email ${newEmail.id}, processing ${attachments.length} attachments`);

    // Process attachments - fetch all from Resend API and upload to storage
    let attachmentsProcessed = 0;
    let attachmentsFailed = 0;

    if (attachments.length > 0) {
      // Fetch all attachments with their download URLs and content
      const attachmentsMap = await fetchAttachmentsFromResend(email_id);

      for (const attachment of attachments) {
        try {
          const attachmentData = attachmentsMap.get(attachment.id);

          if (!attachmentData) {
            console.error(`[EMAIL_INGESTION_ERROR] Failed to fetch attachment: ${attachment.filename}`);
            attachmentsFailed++;
            continue;
          }

          const { content: fileContent, filename: fileName, contentType: mimeType } = attachmentData;
          const sizeBytes = fileContent.length;

          // Define the storage path: accountId/emailId/filename
          const storagePath = `${accountId}/${newEmail.id}/${fileName}`;

          // Upload the attachment to Supabase Storage
          const { error: storageError } = await supabaseAdmin.storage
            .from('email-attachments')
            .upload(storagePath, fileContent, {
              contentType: mimeType,
              upsert: false,
            });

          if (storageError) {
            console.error(`[EMAIL_INGESTION_ERROR] Failed to upload attachment: ${fileName}`, storageError);
            attachmentsFailed++;
            continue;
          }

          // Save the attachment metadata to the `email_attachments` table
          const { error: attachmentInsertError } = await supabaseAdmin
            .from('email_attachments')
            .insert({
              incoming_email_id: newEmail.id,
              file_name: fileName,
              mime_type: mimeType,
              size_bytes: sizeBytes,
              storage_path: storagePath,
            });

          if (attachmentInsertError) {
            console.error(
              `[EMAIL_INGESTION_ERROR] Failed to save attachment metadata for: ${fileName}`,
              attachmentInsertError
            );
            attachmentsFailed++;
            continue;
          }

          attachmentsProcessed++;
          console.log(`[EMAIL_INGESTION] Processed attachment: ${fileName} (${sizeBytes} bytes)`);
        } catch (attachmentError) {
          console.error(`[EMAIL_INGESTION_ERROR] Error processing attachment ${attachment.filename}:`, attachmentError);
          attachmentsFailed++;
        }
      }
    }

    // Update email status to 'processing' to trigger the invoice extraction pipeline
    const { error: updateError } = await supabaseAdmin
      .from('incoming_emails')
      .update({ status: 'processing' })
      .eq('id', newEmail.id);

    if (updateError) {
      console.error(`[EMAIL_INGESTION_ERROR] Failed to update email status: ${newEmail.id}`, updateError);
    }

    console.log(
      `[EMAIL_INGESTION] Successfully processed email ${newEmail.id} for account ${accountId}. ` +
        `Attachments: ${attachmentsProcessed} processed, ${attachmentsFailed} failed`
    );

    // Return success response
    return new NextResponse(
      JSON.stringify({
        message: 'Email received successfully',
        email_id: newEmail.id,
        attachments_processed: attachmentsProcessed,
        attachments_failed: attachmentsFailed,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    console.error('[EMAIL_INGESTION_ERROR] Unexpected error:', error);

    return new NextResponse(JSON.stringify({ error: 'Failed to process email' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
