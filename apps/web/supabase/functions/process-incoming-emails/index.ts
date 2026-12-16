import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { encode as base64Encode } from 'https://deno.land/std@0.168.0/encoding/base64.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';

import { INVOICE_EXTRACTION_PROMPT } from '../_shared/invoice-extraction-prompt.ts';
import { selectMailBatch } from '../_shared/invoice-mail-batch.ts';
import {
  classifyCaller,
  decidePendingScope,
  emailAttachmentPathBelongsToEmail,
  isUserAuthorizedForInvoice,
} from '../_shared/invoice-ownership.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
};

// Initialize Supabase client
const supabaseAdmin = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('NEXT_SUPABASE_SERVICE_ROLE_KEY') ?? '',
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  },
);

// Helper function to resolve API key for an account
async function resolveGeminiApiKey(accountId: string): Promise<string> {
  try {
    // Try to get account-specific API key from database
    const { data: accountKey, error: keyError } = await supabaseAdmin.rpc('get_ai_provider_api_key', {
      p_account_id: accountId,
      p_provider: 'gemini',
    });

    if (!keyError && accountKey && typeof accountKey === 'string' && accountKey.length > 0) {
      console.log('Using account-specific Gemini API key for account:', accountId);
      return accountKey;
    }
  } catch (keyResolveError) {
    console.warn('Error resolving account API key, falling back to platform key:', keyResolveError);
  }

  // Fall back to platform key
  const platformKey = Deno.env.get('NEXT_GEMINI_API_KEY') ||
                      Deno.env.get('GEMINI_API_KEY') ||
                      Deno.env.get('SUPABASE_GEMINI_API_KEY') ||
                      null;
  if (!platformKey) {
    throw new Error('Gemini API key not configured. Please set NEXT_GEMINI_API_KEY, GEMINI_API_KEY, or SUPABASE_GEMINI_API_KEY.');
  }
  return platformKey;
}

// Helper function to check if account uses custom API key
async function usesCustomApiKey(accountId: string): Promise<boolean> {
  try {
    const { data: accountKey } = await supabaseAdmin.rpc('get_ai_provider_api_key', {
      p_account_id: accountId,
      p_provider: 'gemini',
    });
    return !!accountKey && typeof accountKey === 'string' && accountKey.length > 0;
  } catch {
    return false;
  }
}

// The comprehensive invoice extraction prompt is shared with process-invoice
// via apps/web/supabase/functions/_shared/invoice-extraction-prompt.ts so the
// two flows can never silently drift again.

// Resolve a 3-letter ISO currency code (e.g. "EUR") to a `currencies.id` UUID.
// Case-insensitive. Returns null when the code is unknown (caller should leave
// the row's `currency_id` untouched in that case rather than violate the FK).
// Mirrors the same helper in process-invoice/index.ts and invoice-edit-actions.ts.
async function resolveCurrencyId(code: unknown): Promise<string | null> {
  if (typeof code !== 'string' || code.trim().length === 0) {
    return null;
  }
  const { data, error } = await supabaseAdmin
    .from('currencies')
    .select('id')
    .eq('currency_code', code.toUpperCase())
    .maybeSingle();
  if (error) {
    console.warn(`[currency-resolve] lookup failed for '${code}':`, error.message);
    return null;
  }
  return (data as { id: string } | null)?.id ?? null;
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // 0. Who is calling? (TRZ-314) The deploy workflow ships this function with --no-verify-jwt, so the gateway
    //    checks nothing and this is the only authentication there is, the same rule process-pending-invoices applies:
    //    - the service role key as bearer: the platform's own call (the /api/cron/process-emails cron), every account;
    //    - a user token that auth.getUser() accepts AND that holds invoices.process on the account named in the body
    //      (accountId is required for a user): only that account's mail is selected and processed;
    //    - anything else: 401, or 400/403 for a valid user, before the database is read.
    const caller = classifyCaller(req.headers.get('Authorization'), [
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
      Deno.env.get('NEXT_SUPABASE_SERVICE_ROLE_KEY'),
    ]);

    if (caller.kind === 'anonymous') {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let scopedAccountId: string | null = null;

    if (caller.kind === 'user') {
      const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(caller.token);
      const callerUserId = userError || !userData?.user ? null : userData.user.id;

      if (!callerUserId) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const requested = (await req.json().catch(() => ({}))) as { accountId?: unknown } | null;
      const scope = decidePendingScope('user', requested?.accountId);

      if (!scope.ok) {
        return new Response(JSON.stringify({ error: scope.error }), {
          status: scope.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const accountId = scope.accountId as string;
      let hasProcessPermission: boolean | null = null;

      if (callerUserId !== accountId) {
        const { data: permitted } = await supabaseAdmin.rpc('has_permission', {
          user_id: callerUserId,
          account_id: accountId,
          permission_name: 'invoices.process',
        });
        hasProcessPermission = permitted === true;
      }

      if (!isUserAuthorizedForInvoice(callerUserId, accountId, hasProcessPermission)) {
        return new Response(JSON.stringify({ error: 'Forbidden' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      scopedAccountId = accountId;
    }

    // 1. Fetch incoming emails with 'processing' status.
    //    Which ones: selectMailBatch (oldest first, at most 2 of the 5 slots per account, see
    //    _shared/invoice-mail-batch.ts), so one tenant's backlog cannot hold the batches. The
    //    candidates are the oldest 500 and the newest 500 'processing' rows (id, account, time
    //    only), so a tenant that holds more than 500 old rows still cannot hide the others' newest.
    const CANDIDATE_WINDOW = 500;
    const candidateQuery = () => {
      const query = supabaseAdmin
        .from('incoming_emails')
        .select('id, account_id, received_at')
        .eq('status', 'processing')
        // Only invoice emails belong to this (Gemini/PDF) processor. Shipment
        // emails (entity_type='shipment') are handled by the Next.js shipment
        // email processor, so they must NOT be picked up here.
        .eq('entity_type', 'invoice');
      // A user's request touches its own account's mail only (step 0).
      return scopedAccountId ? query.eq('account_id', scopedAccountId) : query;
    };
    const [oldestRes, newestRes] = await Promise.all([
      candidateQuery().order('received_at', { ascending: true }).order('id', { ascending: true }).limit(CANDIDATE_WINDOW),
      candidateQuery().order('received_at', { ascending: false }).order('id', { ascending: false }).limit(CANDIDATE_WINDOW),
    ]);
    const candidateError = oldestRes.error ?? newestRes.error;
    const batchIds = candidateError
      ? []
      : selectMailBatch([...(oldestRes.data ?? []), ...(newestRes.data ?? [])]);

    let emails: any[] | null = null;
    let fetchError = candidateError;
    if (!fetchError && batchIds.length > 0) {
      const { data, error } = await supabaseAdmin
        .from('incoming_emails')
        .select(`
          id,
          account_id,
          subject,
          body_text,
          received_at,
          email_attachments(id, file_name, storage_path, mime_type)
        `)
        .in('id', batchIds)
        .order('received_at', { ascending: true });
      // Belt and braces: a scoped request only ever works on its own account's rows, whatever the query returned.
      emails = scopedAccountId
        ? (data ?? []).filter((e: { account_id: string }) => String(e.account_id).toLowerCase() === scopedAccountId)
        : data;
      fetchError = error;
    }

    if (fetchError) {
      console.error('Error fetching emails:', fetchError);
      return new Response(JSON.stringify({ error: 'Failed to fetch emails' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!emails || emails.length === 0) {
      console.log('No emails to process');
      return new Response(JSON.stringify({ message: 'No emails to process' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log(`Processing ${emails.length} emails`);

    const results = [];

    for (const email of emails) {
      try {
        console.log(`Processing email ${email.id} with ${email.email_attachments?.length || 0} attachments`);

        // Attachments refused by the path rule. They are recorded on the email row below so a
        // refusal is never silent.
        const refusedAttachments: string[] = [];

        // Skip emails without attachments
        if (!email.email_attachments || email.email_attachments.length === 0) {
          console.log(`Email ${email.id} has no attachments, marking as processed`);
          await supabaseAdmin
            .from('incoming_emails')
            .update({
              status: 'processed',
              error_message: 'No attachments to process',
              processed_at: new Date().toISOString(),
            })
            .eq('id', email.id);

          results.push({ emailId: email.id, status: 'skipped', reason: 'No attachments' });
          continue;
        }

        // Process each attachment (typically PDFs)
        for (const attachment of email.email_attachments) {
          // Only process PDF attachments
          if (!attachment.mime_type?.includes('pdf')) {
            console.log(`Skipping non-PDF attachment: ${attachment.file_name}`);
            continue;
          }

          console.log(`Processing attachment: ${attachment.file_name}`);

          // The attachment path is read from email_attachments, which a member of the
          // email's account can write (RLS is membership-only). The download below uses
          // the service role, so a row pointing at another tenant's object would be read
          // on that tenant's behalf. The ingest route always stores
          // `{account_id}/{email_id}/{file_name}`, so that is exactly what is accepted:
          // the file name is free text from the sender, so unlike invoices.file_path it is
          // not held to the strict segment allow-list, but '%', backslash, control
          // characters and dot segments (including `..?x` and `.. `) are refused (see
          // emailAttachmentPathBelongsToEmail).
          if (!emailAttachmentPathBelongsToEmail(attachment.storage_path, email.account_id, email.id)) {
            console.error(
              `Refusing attachment ${attachment.id} of email ${email.id}: storage_path is not {account_id}/{email_id}/{plain file name}`,
            );
            refusedAttachments.push(String(attachment.file_name ?? attachment.id).slice(0, 80));
            continue;
          }

          // Download attachment from storage
          const { data: fileData, error: downloadError } = await supabaseAdmin.storage
            .from('email-attachments')
            .download(attachment.storage_path);

          if (downloadError) {
            console.error(`Error downloading attachment ${attachment.file_name}:`, downloadError);
            continue;
          }

          // Convert to base64 using Deno's standard library
          const arrayBuffer = await fileData.arrayBuffer();
          const uint8Array = new Uint8Array(arrayBuffer);
          const base64File = base64Encode(uint8Array);

          console.log(`Attachment converted to base64, length: ${base64File.length}`);

          // Resolve API key for this account
          const apiKey = await resolveGeminiApiKey(email.account_id);
          const usesCustomKey = await usesCustomApiKey(email.account_id);

          // Call Gemini API (same as process-invoice)
          console.log('Calling Gemini API...');
          const geminiResponse = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      { text: INVOICE_EXTRACTION_PROMPT },
                      {
                        inline_data: {
                          mime_type: 'application/pdf',
                          data: base64File,
                        },
                      },
                    ],
                  },
                ],
                generationConfig: {
                  temperature: 0.1,
                  topK: 1,
                  topP: 0.95,
                  maxOutputTokens: 32768,
                },
              }),
            }
          );

          if (!geminiResponse.ok) {
            const errorText = await geminiResponse.text();
            console.error('Gemini API error:', errorText);
            throw new Error(`Gemini API failed: ${geminiResponse.status}`);
          }

          const geminiData = await geminiResponse.json();
          console.log('Gemini API response received');

          // Extract token usage
          let tokenUsage: {
            input_tokens: number;
            output_tokens: number;
            total_tokens: number;
          } | null = null;

          if (geminiData.usageMetadata) {
            const inputTokens = geminiData.usageMetadata.promptTokenCount ?? 0;
            const outputTokens = geminiData.usageMetadata.candidatesTokenCount ?? 0;
            const totalTokens = geminiData.usageMetadata.totalTokenCount ?? (inputTokens + outputTokens);

            if (totalTokens > 0 || inputTokens > 0 || outputTokens > 0) {
              tokenUsage = {
                input_tokens: inputTokens,
                output_tokens: outputTokens,
                total_tokens: totalTokens,
              };
              console.log('Token usage extracted:', tokenUsage);
            }
          }

          // Parse the response
          const extractedText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text || '';

          if (!extractedText) {
            console.error('No text extracted from Gemini response');
            throw new Error('Gemini API returned empty response');
          }

          // Parse JSON from AI response
          let invoiceData;
          try {
            // Try multiple JSON extraction patterns
            let jsonText = null;

            // Pattern 1: JSON in code blocks
            const codeBlockMatch = extractedText.match(/```(?:json)?\s*(\{[\s\S]*\})\s*```/);
            if (codeBlockMatch) {
              jsonText = codeBlockMatch[1];
            }

            // Pattern 2: First complete JSON object
            if (!jsonText) {
              const jsonMatch = extractedText.match(/\{[\s\S]*\}/);
              if (jsonMatch) {
                jsonText = jsonMatch[0];
              }
            }

            if (!jsonText) {
              throw new Error('No JSON found in AI response');
            }

            invoiceData = JSON.parse(jsonText);

            // Ensure required arrays default to empty arrays and required
            // objects default to null. Mirrors process-invoice/index.ts so
            // both flows present a uniform shape to downstream consumers,
            // even if Gemini ever regresses on the REQUIRED contract added
            // in PR #283 (shared invoice-extraction-prompt.ts).
            if (!Array.isArray(invoiceData.line_items)) {
              invoiceData.line_items = [];
            }
            if (!Array.isArray(invoiceData.purchase_orders)) {
              invoiceData.purchase_orders = [];
            }
            if (!Array.isArray(invoiceData.containers)) {
              invoiceData.containers = [];
            }
            if (invoiceData.voyage_details === undefined) {
              invoiceData.voyage_details = null;
            }
            if (invoiceData.route_information === undefined) {
              invoiceData.route_information = null;
            }

            console.log('Successfully parsed invoice data:', {
              invoice_number: invoiceData.invoice_number,
              total_amount: invoiceData.total_amount,
              line_items_count: invoiceData.line_items.length,
            });

          } catch (parseError) {
            console.error('Failed to parse AI response:', parseError);
            throw new Error(`Failed to parse AI response: ${parseError instanceof Error ? parseError.message : 'Unknown error'}`);
          }

          // Look up vendor_account_id using vendor_name or ABN
          let vendorAccountId = null;

          if (invoiceData.vendor_abn || invoiceData.vendor_name) {
            // Try to match by ABN first
            const normalizedAbn = invoiceData.vendor_abn?.replace(/[\s-]/g, '');

            if (normalizedAbn) {
              try {
                const { data: taxIdMatches } = await supabaseAdmin
                  .rpc('find_lsp_by_tax_id', {
                    p_tax_id: normalizedAbn,
                    p_shipper_account_id: email.account_id,
                  });

                if (taxIdMatches && taxIdMatches.length > 0) {
                  vendorAccountId = taxIdMatches[0].lsp_account_id;
                  console.log('Vendor matched by tax ID:', taxIdMatches[0].lsp_name);
                }
              } catch (e) {
                console.log('find_lsp_by_tax_id not available, trying name match');
              }
            }

            // Fallback to name matching
            if (!vendorAccountId && invoiceData.vendor_name) {
              const { data: vendorByName } = await supabaseAdmin
                .from('vendor_relationships')
                .select('vendor_account_id, vendor_name')
                .eq('shipper_account_id', email.account_id)
                .eq('vendor_status', 'active')
                .ilike('vendor_name', `%${invoiceData.vendor_name}%`)
                .limit(1)
                .single();

              if (vendorByName) {
                vendorAccountId = vendorByName.vendor_account_id;
                console.log('Vendor matched by name:', vendorByName.vendor_name);
              }
            }
          }

          // Resolve the invoice-level 3-letter currency code to a `currencies.id`.
          // Without this the joined detail view falls back to USD in the UI even
          // when the AI extracted the right code (e.g. EUR). Mirrors the same
          // fix already present in process-invoice/index.ts.
          const invoiceCurrencyId = await resolveCurrencyId(invoiceData.currency);
          if (invoiceData.currency && !invoiceCurrencyId) {
            console.warn(
              `[currency-resolve] Unknown invoice currency '${invoiceData.currency}' — leaving invoices.currency_id untouched`,
            );
          }

          // Per-line cache of resolved currency_id keyed by uppercase code so a
          // PDF with N line items only hits `currencies` for unique codes once.
          const lineCurrencyCache = new Map<string, string | null>();
          const resolveLineCurrencyId = async (
            lineCode: unknown,
          ): Promise<string | null> => {
            const code =
              typeof lineCode === 'string' && lineCode.trim().length > 0
                ? lineCode.toUpperCase()
                : null;
            if (!code) return invoiceCurrencyId;
            if (lineCurrencyCache.has(code)) {
              return lineCurrencyCache.get(code) ?? invoiceCurrencyId;
            }
            const resolved = await resolveCurrencyId(code);
            lineCurrencyCache.set(code, resolved);
            return resolved ?? invoiceCurrencyId;
          };

          // Check if invoice already exists for this account
          const { data: existingInvoice } = await supabaseAdmin
            .from('invoices')
            .select('id, status')
            .eq('account_id', email.account_id)
            .eq('invoice_number', invoiceData.invoice_number)
            .single();

          let invoiceId: string;
          let isNewInvoice = false;

          if (existingInvoice) {
            // Invoice already exists - update it with new extraction data
            console.log(`Invoice ${invoiceData.invoice_number} already exists (${existingInvoice.id}), updating...`);

            const { error: updateError } = await supabaseAdmin
              .from('invoices')
              .update({
                vendor_account_id: vendorAccountId,
                invoice_date: invoiceData.invoice_date,
                bol_number: invoiceData.bol_number,
                booking_date: invoiceData.booking_date,
                bol_date: invoiceData.bol_date,
                total_amount: invoiceData.total_amount,
                ...(invoiceCurrencyId ? { currency_id: invoiceCurrencyId } : {}),
                extracted_data: invoiceData,
                processing_notes: 'Re-extracted from email attachment',
                email_subject: email.subject,
                last_modified: new Date().toISOString(),
              })
              .eq('id', existingInvoice.id);

            if (updateError) {
              throw new Error(`Failed to update existing invoice: ${updateError.message}`);
            }

            invoiceId = existingInvoice.id;
            console.log('Invoice updated:', invoiceId);
          } else {
            // Insert new invoice. `currency_id` is resolved above; due_date
            // still lives in extracted_data because there is no top-level
            // column for it.
            const { data: newInvoice, error: invoiceInsertError } = await supabaseAdmin
              .from('invoices')
              .insert({
                account_id: email.account_id,
                vendor_account_id: vendorAccountId,
                invoice_number: invoiceData.invoice_number,
                invoice_date: invoiceData.invoice_date,
                bol_number: invoiceData.bol_number,
                booking_date: invoiceData.booking_date,
                bol_date: invoiceData.bol_date,
                total_amount: invoiceData.total_amount,
                ...(invoiceCurrencyId ? { currency_id: invoiceCurrencyId } : {}),
                status: 'extracted', // Phase 50-18: 'extracted' = AI complete, awaiting validation cron
                extracted_data: invoiceData, // Contains currency, due_date, line_items, etc.
                processing_notes: 'Extracted from email attachment',
                email_subject: email.subject,
              })
              .select('id')
              .single();

            if (invoiceInsertError || !newInvoice) {
              throw new Error(`Failed to insert invoice: ${invoiceInsertError?.message}`);
            }

            invoiceId = newInvoice.id;
            isNewInvoice = true;
            console.log('Invoice created:', invoiceId);
          }

          // Store token usage if available
          if (tokenUsage) {
            try {
              await supabaseAdmin
                .from('ai_token_usage')
                .upsert({
                  invoice_id: invoiceId,
                  account_id: email.account_id,
                  provider: 'gemini',
                  input_tokens: tokenUsage.input_tokens,
                  output_tokens: tokenUsage.output_tokens,
                  total_tokens: tokenUsage.total_tokens,
                  model_name: 'gemini-2.5-flash',
                  processing_timestamp: new Date().toISOString(),
                  status: 'success',
                  source: 'email',
                  uses_custom_api_key: usesCustomKey,
                }, {
                  onConflict: 'invoice_id,provider',
                });
              console.log('Token usage stored');
            } catch (tokenStoreError) {
              console.error('Error storing token usage:', tokenStoreError);
            }
          }

          // Process and insert line items (only for new invoices)
          // For existing invoices, we would need to delete old line items first
          // Note: invoice_line_items table uses:
          // - line_number (int, required) - not auto-generated
          // - unit_rate (not unit_price)
          // - total_amount (not amount)
          // - currency_id (uuid, not currency text)
          // - activity_id (not charge_code_id)
          if (isNewInvoice) {
            let lineNumber = 1;
            for (const item of invoiceData.line_items) {
              const lineCurrencyId = await resolveLineCurrencyId(item.currency_code);
              const { error: lineItemInsertError } = await supabaseAdmin
                .from('invoice_line_items')
                .insert({
                  invoice_id: invoiceId,
                  line_number: lineNumber++,
                  description: item.description,
                  quantity: item.quantity || 1,
                  unit_rate: item.rate,
                  total_amount: item.amount,
                  ...(lineCurrencyId ? { currency_id: lineCurrencyId } : {}),
                });

              if (lineItemInsertError) {
                console.error(`Failed to insert line item:`, lineItemInsertError);
              }
            }
          } else {
            // For existing invoices, delete old line items and insert new ones
            await supabaseAdmin
              .from('invoice_line_items')
              .delete()
              .eq('invoice_id', invoiceId);

            let lineNumber = 1;
            for (const item of invoiceData.line_items) {
              const lineCurrencyId = await resolveLineCurrencyId(item.currency_code);
              const { error: lineItemInsertError } = await supabaseAdmin
                .from('invoice_line_items')
                .insert({
                  invoice_id: invoiceId,
                  line_number: lineNumber++,
                  description: item.description,
                  quantity: item.quantity || 1,
                  unit_rate: item.rate,
                  total_amount: item.amount,
                  ...(lineCurrencyId ? { currency_id: lineCurrencyId } : {}),
                });

              if (lineItemInsertError) {
                console.error(`Failed to insert line item:`, lineItemInsertError);
              }
            }
          }

          // ============================================
          // AUTO-TRIGGER VALIDATION
          // Trigger validation if conditions are met:
          // - line_items exists and is non-empty
          // - vendor_account_id is set
          // ============================================
          let validationTriggered = false;
          let validationSkipReason = '';

          const hasLineItems = invoiceData.line_items &&
                               Array.isArray(invoiceData.line_items) &&
                               invoiceData.line_items.length > 0;

          if (hasLineItems && vendorAccountId) {
            console.log('Triggering auto-validation for invoice:', invoiceId);

            try {
              // Call the validation Edge Function (non-blocking)
              const validationUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/validate-invoice`;

              // Fire and forget - don't await the response
              fetch(validationUrl, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`,
                },
                body: JSON.stringify({
                  invoiceId,
                  accountId: email.account_id,
                  vendorAccountId,
                }),
              }).catch((err) => {
                console.error('Failed to trigger validation (non-blocking):', err);
              });

              validationTriggered = true;
              console.log('Validation triggered successfully');
            } catch (error) {
              console.error('Error triggering validation:', error);
              validationSkipReason = 'Failed to trigger validation endpoint';
            }
          } else {
            if (!hasLineItems) {
              validationSkipReason = 'No line items extracted';
            } else if (!vendorAccountId) {
              validationSkipReason = 'No vendor matched';
            }
            console.log('Skipping auto-validation:', validationSkipReason);
          }

          results.push({
            emailId: email.id,
            invoiceId: invoiceId,
            status: 'success',
            invoiceNumber: invoiceData.invoice_number,
            isUpdate: !isNewInvoice,
            validationTriggered,
            validationSkipReason: validationSkipReason || undefined,
          });
        }

        // Update email status to 'processed'. If any attachment was refused by the path rule
        // that is recorded in error_message, and the email is 'failed' when nothing else in
        // it was extracted, so a refusal never disappears into a clean 'processed'.
        const succeededForEmail = results.filter(
          (r: { emailId?: string; status?: string }) =>
            r.emailId === email.id && r.status === 'success',
        ).length;
        const refusalMessage =
          refusedAttachments.length > 0
            ? `Attachment(s) skipped because the stored file path is not valid: ${refusedAttachments.join(', ')}`
            : null;

        await supabaseAdmin
          .from('incoming_emails')
          .update({
            status:
              refusalMessage && succeededForEmail === 0 ? 'failed' : 'processed',
            ...(refusalMessage ? { error_message: refusalMessage } : {}),
            processed_at: new Date().toISOString(),
          })
          .eq('id', email.id);

        console.log(`Email ${email.id} processed successfully`);

      } catch (emailProcessError: unknown) {
        const errorMessage = emailProcessError instanceof Error ? emailProcessError.message : 'Unknown error';
        console.error(`Error processing email ${email.id}:`, emailProcessError);

        // Update email status to 'failed' with error message
        await supabaseAdmin
          .from('incoming_emails')
          .update({
            status: 'failed',
            error_message: errorMessage,
            processed_at: new Date().toISOString(),
          })
          .eq('id', email.id);

        results.push({
          emailId: email.id,
          status: 'failed',
          error: errorMessage,
        });
      }
    }

    return new Response(JSON.stringify({
      message: 'Emails processed',
      results,
    }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (mainError) {
    console.error('Main function error:', mainError);
    return new Response(JSON.stringify({
      error: 'Internal Server Error',
      details: mainError instanceof Error ? mainError.message : 'Unknown error',
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
