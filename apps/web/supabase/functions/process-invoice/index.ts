import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { encode as base64Encode } from 'https://deno.land/std@0.168.0/encoding/base64.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';

// Phase 50-14 Task 5 — inline FX enrichment helper. Mirrors the 4-tier rate
// strategy in `apps/web/app/home/[account]/rate-cards/_lib/server/exchange-rate-service.ts`
// for use inside the Deno edge function (Vitest covers the helper directly).
import { enrichExtractedDataFx } from './fx-enrichment.ts';

// Canonical extraction prompt shared with process-incoming-emails. Editing the
// prompt must happen in the shared module so the two flows can never drift.
import { INVOICE_EXTRACTION_PROMPT } from '../_shared/invoice-extraction-prompt.ts';

// Ownership and caller checks. The object path and the account are taken from the
// invoices ROW, never from the request body: this function downloads with the
// service role, so a caller-supplied path would be a confused deputy.
import {
  classifyStorageDownloadError,
  haltedNote,
} from '../_shared/invoice-ownership.ts';
import type { InvoiceFileRow } from '../_shared/invoice-ownership.ts';
import { guardInvoiceRequest } from '../_shared/invoice-request-guard.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

interface ProcessInvoiceRequest {
  invoiceId: string;
  // accountId and storagePath are OPTIONAL and UNTRUSTED. The function reads both
  // from the invoices row; if a caller still sends them they must match the row or
  // the request is refused. New callers send only invoiceId.
  accountId?: string;
  storagePath?: string;
  priority?: 'high' | 'normal';
  source?: 'direct_upload' | 'email' | 'retry';
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  let supabaseClient: ReturnType<typeof createClient> | null = null;
  let invoiceId: string | undefined;
  let accountId: string | undefined;
  let source: string = 'direct_upload';
  let usesCustomApiKey = false;

  // Token usage tracking - declared at wider scope to allow storage in error handlers
  let tokenUsage: {
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
  } | null = null;

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ??
                                   Deno.env.get('NEXT_SUPABASE_SERVICE_ROLE_KEY') ?? '';

    if (!supabaseUrl) {
      throw new Error('SUPABASE_URL environment variable is not set');
    }
    if (!supabaseServiceRoleKey) {
      throw new Error('SUPABASE_SERVICE_ROLE_KEY or NEXT_SUPABASE_SERVICE_ROLE_KEY environment variable is not set');
    }

    supabaseClient = createClient(
      supabaseUrl,
      supabaseServiceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    let requestData: ProcessInvoiceRequest;
    try {
      requestData = (await req.json()) as ProcessInvoiceRequest;
    } catch {
      return jsonResponse({ error: 'Request body must be JSON' }, 400);
    }

    // Who is calling, may they touch this invoice, which file may be read: all decided in
    // guardInvoiceRequest (shared/invoice-request-guard.ts), where the wiring is tested.
    const guard = await guardInvoiceRequest(req.headers.get('Authorization'), requestData, {
      serviceRoleKeys: [
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
        Deno.env.get('NEXT_SUPABASE_SERVICE_ROLE_KEY'),
      ],
      getUser: async (token) => {
        const { data, error } = await supabaseClient!.auth.getUser(token);
        return error || !data?.user ? null : data.user.id;
      },
      fetchInvoiceRow: async (id) => {
        const { data, error } = await supabaseClient!
          .from('invoices')
          .select('id, account_id, file_path')
          .eq('id', id)
          .maybeSingle();
        return { row: (data as InvoiceFileRow | null) ?? null, error };
      },
      hasProcessPermission: async (userId, account) => {
        const { data } = await supabaseClient!.rpc('has_permission', {
          user_id: userId,
          account_id: account,
          permission_name: 'invoices.process',
        });
        return data === true;
      },
    });

    if (!guard.ok) {
      if (guard.status !== 401) {
        console.warn('Refusing to process invoice:', {
          invoiceId: requestData?.invoiceId,
          status: guard.status,
          reason: guard.error,
          terminal: guard.terminalRowId !== undefined,
          caller: guard.caller.kind,
        });
      }

      // Take a row whose refusal is permanent out of the background queue, otherwise
      // process-pending-invoices re-selects it on every run and a handful of such rows
      // starve every other tenant. The caller is already authorized here.
      if (guard.terminalRowId) {
        await supabaseClient
          .from('invoices')
          .update({
            status: 'received',
            processing_notes: haltedNote(guard.error),
            last_modified: new Date().toISOString(),
          } as any)
          .eq('id', guard.terminalRowId);
      }

      return jsonResponse({ error: guard.error }, guard.status);
    }

    const requestedInvoiceId = guard.invoiceId;

    // From here on the request is authenticated and the invoice is verified. Only now
    // do the outer variables (used by the catch block to write status back) get set,
    // so a refused request can never cause a write to someone else's invoice.
    invoiceId = requestedInvoiceId;
    accountId = guard.accountId;
    const storagePath = guard.storagePath;
    const priority = requestData.priority ?? 'normal';
    source = requestData.source || 'direct_upload';

    console.log('Processing invoice:', {
      invoiceId,
      accountId,
      priority,
      source,
    });

    // Update invoice status to processing
    await supabaseClient
      .from('invoices')
      .update({
        status: 'processing',
        processing_notes: 'AI extraction started',
        last_modified: new Date().toISOString(),
      } as any)
      .eq('id', invoiceId);

    // Download file from storage
    const { data: fileData, error: downloadError } = await supabaseClient.storage
      .from('invoices')
      .download(storagePath);

    if (downloadError) {
      console.error('Error downloading file:', downloadError);

      // Halt the row ONLY for a permanent storage error: a 4xx other than 401, 408 and 429
      // (a missing object is a 404, so it IS halted). The status is read from
      // downloadError.originalError.status, because storage-js download() wraps every HTTP
      // error as StorageUnknownError. A 5xx, timeout, throttle, 401 or network failure is
      // transient: the note is written without the HALTED marker so the next background run
      // retries it. A halted row is skipped by the queue for good; it is recovered only by a
      // direct authenticated call to this function or by service-role SQL clearing the note
      // (the in-app retry is non-functional). Unverified against the deployed 2.39.3 bundle.
      const downloadFailurePermanent =
        classifyStorageDownloadError(downloadError) === 'permanent';
      const downloadFailureNote = `Failed to download file: ${downloadError.message}`;

      await supabaseClient
        .from('invoices')
        .update({
          status: 'received',
          processing_notes: downloadFailurePermanent
            ? haltedNote(downloadFailureNote)
            : downloadFailureNote,
          last_modified: new Date().toISOString(),
        } as any)
        .eq('id', invoiceId);

      return new Response(
        JSON.stringify({ error: 'Failed to download file' }),
        {
          // 422 is read by the background job as permanent; 500 as transient.
          status: downloadFailurePermanent ? 422 : 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    // Check file size to prevent memory issues
    const fileSizeBytes = fileData.size;
    const maxSizeBytes = 10 * 1024 * 1024; // 10MB

    if (fileSizeBytes > maxSizeBytes) {
      console.error('File too large:', fileSizeBytes, 'bytes');

      await supabaseClient
        .from('invoices')
        .update({
          status: 'received',
          // Permanent (the file will not shrink): HALTED, and 413 below, which the background
          // job reads as permanent.
          processing_notes: haltedNote(`File too large: ${(fileSizeBytes / 1024 / 1024).toFixed(2)}MB. Maximum is 10MB.`),
          last_modified: new Date().toISOString(),
        } as any)
        .eq('id', invoiceId);

      return new Response(
        JSON.stringify({ error: 'File too large' }),
        {
          status: 413,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    console.log('File size:', (fileSizeBytes / 1024).toFixed(2), 'KB');

    // Convert file to base64 for AI processing
    // Use Deno's standard library base64 encoding for reliable binary data handling
    let base64File: string;

    try {
      const arrayBuffer = await fileData.arrayBuffer();
      const uint8Array = new Uint8Array(arrayBuffer);

      // Use Deno's standard library base64 encoding
      // This handles binary data correctly and is more reliable than btoa()
      base64File = base64Encode(uint8Array);

      console.log('Base64 conversion complete. Length:', base64File.length);
    } catch (base64Error) {
      console.error('Error converting file to base64:', base64Error);
      throw new Error(`Failed to convert file to base64: ${base64Error instanceof Error ? base64Error.message : 'Unknown error'}`);
    }

    // Resolve API key: try account-specific key first, then platform key
    let geminiApiKey: string | null = null;

    try {
      // Try to get account-specific API key from database
      const { data: accountKey, error: keyError } = await supabaseClient.rpc('get_ai_provider_api_key', {
        p_account_id: accountId,
        p_provider: 'gemini',
      });

      if (!keyError && accountKey && typeof accountKey === 'string' && accountKey.length > 0) {
        geminiApiKey = accountKey;
        usesCustomApiKey = true; // Uses outer scope variable
        console.log('Using account-specific Gemini API key');
      }
    } catch (keyResolveError) {
      console.warn('Error resolving account API key, falling back to platform key:', keyResolveError);
    }

    // Fall back to platform key if no account-specific key
    if (!geminiApiKey) {
      geminiApiKey = Deno.env.get('NEXT_GEMINI_API_KEY') ||
                     Deno.env.get('GEMINI_API_KEY') ||
                     Deno.env.get('SUPABASE_GEMINI_API_KEY') ||
                     null;
    }

    if (!geminiApiKey) {
      console.error('Gemini API key not found. Checked:', [
        'Account-specific key',
        'NEXT_GEMINI_API_KEY',
        'GEMINI_API_KEY',
        'SUPABASE_GEMINI_API_KEY'
      ]);
      throw new Error('Gemini API key not configured. Please set environment variable or configure account-specific key.');
    }

    console.log('Gemini API key found, length:', geminiApiKey.length, 'custom:', usesCustomApiKey);

    console.log('Calling Gemini API...');

    // Retry transient Gemini errors (503 UNAVAILABLE / 429 RESOURCE_EXHAUSTED
    // / 500 INTERNAL / 502 / 504). Up to 3 attempts total with exponential
    // backoff (1s, 2s, 4s) + small jitter. Non-transient client errors
    // (400/401/403/404) short-circuit immediately — retrying them won't help.
    const TRANSIENT_STATUSES = new Set([429, 500, 502, 503, 504]);
    const MAX_ATTEMPTS = 3;
    const requestBody = JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: INVOICE_EXTRACTION_PROMPT,
                },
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
            maxOutputTokens: 32768, // Increased to handle large invoices with many line items and complex data
          },
        });

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiApiKey}`;

    let geminiResponse: Response | undefined;
    let lastErrorBody = '';
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      geminiResponse = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: requestBody,
      });

      if (geminiResponse.ok) {
        if (attempt > 1) {
          console.log(`[gemini-retry] succeeded on attempt ${attempt}/${MAX_ATTEMPTS}`);
        }
        break;
      }

      lastErrorBody = await geminiResponse.text();
      const status = geminiResponse.status;

      // Non-transient failures (400/401/403/404 — bad request, auth, etc.)
      // won't be fixed by a retry; surface them immediately.
      if (!TRANSIENT_STATUSES.has(status) || attempt === MAX_ATTEMPTS) {
        console.error(
          `[gemini-retry] attempt ${attempt}/${MAX_ATTEMPTS} failed with status ${status}; giving up (transient=${TRANSIENT_STATUSES.has(status)})`,
        );
        break;
      }

      // Exponential backoff with ±20% jitter: ~1s, ~2s, ~4s.
      const baseDelayMs = 1000 * 2 ** (attempt - 1);
      const jitterMs = baseDelayMs * (0.8 + Math.random() * 0.4);
      console.warn(
        `[gemini-retry] attempt ${attempt}/${MAX_ATTEMPTS} failed with status ${status}; retrying in ${Math.round(jitterMs)}ms`,
      );
      await new Promise((resolve) => setTimeout(resolve, jitterMs));
    }

    if (!geminiResponse || !geminiResponse.ok) {
      const errorText = lastErrorBody || 'Unknown Gemini error';
      console.error('Gemini API error after retries:', errorText);

      await supabaseClient
        .from('invoices')
        .update({
          status: 'received',
          processing_notes: 'AI extraction failed',
          last_modified: new Date().toISOString(),
        } as any)
        .eq('id', invoiceId);

      return new Response(
        JSON.stringify({ error: 'AI processing failed' }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const geminiData = await geminiResponse.json();
    console.log('Gemini API response received');

    // Extract token usage from Gemini response (uses outer scope tokenUsage variable)
    try {
      // Extract tokens from usageMetadata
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
    } catch (tokenError) {
      console.warn('Error extracting token usage:', tokenError);
      // Continue processing even if token extraction fails
    }

    const extractedText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text || '';

    if (!extractedText) {
      console.error('No text extracted from Gemini response:', JSON.stringify(geminiData, null, 2));
      throw new Error('Gemini API returned empty response');
    }

    console.log('Extracted text length:', extractedText.length);

    // Parse JSON from AI response with multiple attempts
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

      // Pattern 3: Clean up and try direct parse
      if (!jsonText) {
        // Remove markdown formatting and try again
        const cleaned = extractedText
          .replace(/```json/g, '')
          .replace(/```/g, '')
          .trim();
        const cleanedMatch = cleaned.match(/\{[\s\S]*\}/);
        if (cleanedMatch) {
          jsonText = cleanedMatch[0];
        }
      }

      if (!jsonText) {
        throw new Error('No JSON found in AI response');
      }

      // Parse and validate the JSON
      invoiceData = JSON.parse(jsonText);

      // Validate required fields
      if (!invoiceData.invoice_number) {
        console.warn('Missing invoice_number in extracted data');
      }
      if (!invoiceData.total_amount && invoiceData.total_amount !== 0) {
        console.warn('Missing total_amount in extracted data');
      }

      // Apply fallback logic for optional fields
      // Ensure line_items is an array
      if (!Array.isArray(invoiceData.line_items)) {
        invoiceData.line_items = [];
      }

      // Ensure arrays default to empty arrays if not present
      if (!invoiceData.purchase_orders) {
        invoiceData.purchase_orders = [];
      } else if (!Array.isArray(invoiceData.purchase_orders)) {
        invoiceData.purchase_orders = [];
      }

      if (!invoiceData.containers) {
        invoiceData.containers = [];
      } else if (!Array.isArray(invoiceData.containers)) {
        invoiceData.containers = [];
      }

      // Ensure nested objects default to null if not present
      if (!invoiceData.tax_breakdown) {
        invoiceData.tax_breakdown = null;
      }

      if (!invoiceData.voyage_details) {
        invoiceData.voyage_details = null;
      }

      if (!invoiceData.route_information) {
        invoiceData.route_information = null;
      }

      console.log('Successfully parsed invoice data:', {
        invoice_number: invoiceData.invoice_number,
        total_amount: invoiceData.total_amount,
        currency: invoiceData.currency,
        line_items_count: invoiceData.line_items.length,
        has_tax_breakdown: !!invoiceData.tax_breakdown,
        has_voyage_details: !!invoiceData.voyage_details,
        has_route_information: !!invoiceData.route_information,
        purchase_orders_count: invoiceData.purchase_orders?.length || 0,
        containers_count: invoiceData.containers?.length || 0,
      });

    } catch (parseError) {
      console.error('Failed to parse AI response:', parseError);
      console.log('AI response:', extractedText);

      // Check if the error is due to truncated response
      const isTruncated = extractedText.length > 5000 &&
                         (parseError instanceof SyntaxError &&
                          parseError.message.includes("Expected ',' or ']'"));

      if (isTruncated) {
        console.error('⚠️ AI response appears to be truncated. Consider increasing maxOutputTokens or simplifying the prompt.');
        console.log('Response length:', extractedText.length, 'characters');
      }

      // Store token usage even if JSON parsing fails (API call succeeded)
      if (tokenUsage) {
        try {
          await supabaseClient
            .from('ai_token_usage')
            .upsert({
              invoice_id: invoiceId,
              account_id: accountId,
              provider: 'gemini',
              input_tokens: tokenUsage.input_tokens,
              output_tokens: tokenUsage.output_tokens,
              total_tokens: tokenUsage.total_tokens,
              model_name: 'gemini-2.5-flash',
              processing_timestamp: new Date().toISOString(),
              status: 'partial', // Mark as partial since parsing failed
              source: source,
              uses_custom_api_key: usesCustomApiKey,
            }, {
              onConflict: 'invoice_id,provider',
            });
          console.log('Token usage stored (partial - parsing failed)');
        } catch (tokenStoreError) {
          console.error('Error storing token usage:', tokenStoreError);
        }
      }

      await supabaseClient
        .from('invoices')
        .update({
          status: 'received',
          processing_notes: `Failed to parse AI extraction results: ${parseError instanceof Error ? parseError.message : 'Unknown error'}`,
          last_modified: new Date().toISOString(),
        } as any)
        .eq('id', invoiceId);

      return new Response(
        JSON.stringify({ error: 'Failed to parse extraction results', details: extractedText.substring(0, 500) }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    // Store token usage if available (successful processing)
    if (tokenUsage) {
      try {
        await supabaseClient
          .from('ai_token_usage')
          .upsert({
            invoice_id: invoiceId,
            account_id: accountId,
            provider: 'gemini',
            input_tokens: tokenUsage.input_tokens,
            output_tokens: tokenUsage.output_tokens,
            total_tokens: tokenUsage.total_tokens,
            model_name: 'gemini-2.5-flash',
            processing_timestamp: new Date().toISOString(),
            status: 'success',
            source: source,
            uses_custom_api_key: usesCustomApiKey,
          }, {
            onConflict: 'invoice_id,provider',
          });
        console.log('Token usage stored successfully');
      } catch (tokenStoreError) {
        console.error('Error storing token usage:', tokenStoreError);
        // Continue processing even if token storage fails
      }
    }

    // Phase 50-14 Task 5 — Enrich foreign-currency line items with
    // converted_amount / exchange_rate / exchange_rate_formula BEFORE
    // persisting extracted_data, so the JSONB source-of-truth is
    // self-consistent (the render path's enrich-fx-line-items helper is the
    // safety net; this is the proactive write-time enrichment). Never throws.
    try {
      invoiceData = await enrichExtractedDataFx(invoiceData, {
        accountId,
        invoiceDate:
          invoiceData.invoice_date ??
          new Date().toISOString().slice(0, 10),
        deps: {
          dbClient: supabaseClient,
          fetch,
          getEnv: (key: string) => Deno.env.get(key) ?? undefined,
          logger: {
            info: (payload, message) =>
              console.log('[fx-enrich]', message ?? '', payload),
            warn: (payload, message) =>
              console.warn('[fx-enrich]', message ?? '', payload),
            error: (payload, message) =>
              console.error('[fx-enrich]', message ?? '', payload),
            debug: (payload, message) =>
              console.debug('[fx-enrich]', message ?? '', payload),
          },
        },
      });
    } catch (fxEnrichmentError) {
      console.error(
        '[fx-enrich] enrichment threw; persisting Gemini data verbatim',
        fxEnrichmentError,
      );
    }

    // Store extracted data and update invoice status to processing (ready for validation)
    console.log('Updating invoice in database with extracted data...');

    // Resolve the extracted 3-letter currency code to a `currencies.id` UUID
    // so the relational join in the detail view (`invoiceDetail.currency`)
    // returns the right code instead of falling back to USD in the UI.
    // Lookup is case-insensitive; unknown codes resolve to null (leave the
    // existing currency_id untouched rather than violate the FK).
    let resolvedCurrencyId: string | null = null;
    if (invoiceData.currency && typeof invoiceData.currency === 'string') {
      const { data: currencyRow } = await supabaseClient
        .from('currencies')
        .select('id')
        .eq('currency_code', invoiceData.currency.toUpperCase())
        .maybeSingle();
      resolvedCurrencyId = (currencyRow as { id: string } | null)?.id ?? null;
      if (!resolvedCurrencyId) {
        console.warn(
          `[currency-resolve] Unknown currency code '${invoiceData.currency}' — leaving invoices.currency_id untouched`,
        );
      }
    }

    // First, try updating with invoice_number
    let updateData, updateError;
    const updateResult = await supabaseClient
      .from('invoices')
      .update({
        invoice_number: invoiceData.invoice_number,
        invoice_date: invoiceData.invoice_date,
        due_date: invoiceData.due_date || null,
        bol_number: invoiceData.bol_number,
        booking_date: invoiceData.booking_date,
        bol_date: invoiceData.bol_date,
        total_amount: invoiceData.total_amount,
        ...(resolvedCurrencyId ? { currency_id: resolvedCurrencyId } : {}),
        status: 'extracted', // Phase 50-18: 'extracted' = AI complete, awaiting validation cron
        extracted_data: invoiceData,
        processing_notes: 'AI extraction completed successfully',
        last_modified: new Date().toISOString(),
      } as any)
      .eq('id', invoiceId)
      .select();

    updateData = updateResult.data;
    updateError = updateResult.error;

    // If duplicate invoice_number error, update without invoice_number and add note
    if (updateError && updateError.code === '23505') {
      console.log('Duplicate invoice number detected, updating without invoice_number field...');

      const retryResult = await supabaseClient
        .from('invoices')
        .update({
          invoice_date: invoiceData.invoice_date,
          due_date: invoiceData.due_date || null,
          bol_number: invoiceData.bol_number,
          booking_date: invoiceData.booking_date,
          bol_date: invoiceData.bol_date,
          total_amount: invoiceData.total_amount,
          ...(resolvedCurrencyId ? { currency_id: resolvedCurrencyId } : {}),
          status: 'extracted', // Phase 50-18: 'extracted' = AI complete, awaiting validation cron
          extracted_data: invoiceData,
          processing_notes: `AI extraction completed. Note: Invoice number ${invoiceData.invoice_number} already exists in system.`,
          last_modified: new Date().toISOString(),
        } as any)
        .eq('id', invoiceId)
        .select();

      updateData = retryResult.data;
      updateError = retryResult.error;
    }

    if (updateError) {
      console.error('Failed to update invoice in database:', updateError);
      throw new Error(`Failed to save extracted data: ${updateError.message}`);
    }

    console.log('Invoice updated successfully in database:', updateData);

    // ============================================
    // PERSIST RELATIONAL LINE ITEMS
    // The upload flow historically only wrote extracted_data.line_items
    // (JSONB) and never populated the public.invoice_line_items table.
    // Plan 50-15 made rate-validation read-only on invoice_line_items, so
    // when this table is empty the per-line validations are silently
    // dropped at the `if (lineItemId)` gate in rate-validation.service.ts
    // and discrepancies become invisible in the UI.
    //
    // Mirror the process-incoming-emails insert block (lines 476-522):
    //   - Only insert when no rows exist for this invoice yet — this
    //     preserves user edits made via updateInvoiceLineItemsAction on a
    //     re-extraction.
    //   - line_number is 1-indexed to match rate-validation.service.ts
    //     (post-PR #269) and the email-flow contract.
    //   - currency_id is resolved per-line; unknown codes leave it null
    //     rather than violate the FK.
    //   - Insert errors are logged but never block the rest of the flow
    //     (matches the email path's non-fatal behaviour).
    // ============================================
    try {
      const { count: existingLineCount } = await supabaseClient
        .from('invoice_line_items')
        .select('id', { head: true, count: 'exact' })
        .eq('invoice_id', invoiceId);

      const lineItems = Array.isArray(invoiceData.line_items)
        ? invoiceData.line_items
        : [];

      if ((existingLineCount ?? 0) === 0 && lineItems.length > 0) {
        console.log(
          `Persisting ${lineItems.length} extracted line items to invoice_line_items for invoice ${invoiceId}...`,
        );

        const lineCurrencyCache = new Map<string, string | null>();
        const resolveLineCurrencyId = async (
          code: unknown,
        ): Promise<string | null> => {
          if (typeof code !== 'string' || code.trim().length === 0) {
            return resolvedCurrencyId;
          }
          const key = code.trim().toUpperCase();
          if (lineCurrencyCache.has(key)) {
            return lineCurrencyCache.get(key) ?? null;
          }
          const { data: row } = await supabaseClient
            .from('currencies')
            .select('id')
            .eq('currency_code', key)
            .maybeSingle();
          const id = (row as { id: string } | null)?.id ?? null;
          lineCurrencyCache.set(key, id);
          return id;
        };

        // Build all rows up front (resolving currencies in parallel through
        // the per-line cache) and issue ONE batch INSERT. Codex review of
        // the per-row loop variant flagged a partial-state risk: if row 2
        // failed, row 1 would remain, the count===0 guard would skip future
        // re-extractions, and the invoice would be stuck partially mirrored
        // forever. A single batch insert is atomic — either every row lands
        // or none do, preserving the guard's invariant.
        const rows = await Promise.all(
          lineItems.map(async (item, index) => {
            const itemRecord = (item ?? {}) as Record<string, unknown>;
            const lineCurrencyId = await resolveLineCurrencyId(
              itemRecord.currency_code,
            );
            return {
              invoice_id: invoiceId,
              line_number: index + 1,
              description:
                typeof itemRecord.description === 'string'
                  ? itemRecord.description
                  : '',
              quantity:
                typeof itemRecord.quantity === 'number'
                  ? itemRecord.quantity
                  : 1,
              unit_rate:
                typeof itemRecord.rate === 'number' ? itemRecord.rate : null,
              total_amount:
                typeof itemRecord.amount === 'number'
                  ? itemRecord.amount
                  : null,
              ...(lineCurrencyId ? { currency_id: lineCurrencyId } : {}),
            };
          }),
        );

        const { error: lineInsertError } = await supabaseClient
          .from('invoice_line_items')
          .insert(rows as any);

        if (lineInsertError) {
          console.error(
            `Failed to batch-insert invoice_line_items for invoice ${invoiceId}:`,
            lineInsertError,
          );
        }
      } else if (
        (existingLineCount ?? 0) > 0 &&
        (existingLineCount ?? 0) !== lineItems.length
      ) {
        // Drift detector: existing count is non-zero but does not match the
        // extracted count. Either a previous insert was partial (pre-fix
        // bug) or the user edited the line count after extraction. Surface
        // loudly so ops can decide whether to repair.
        console.error(
          `[invoice_line_items drift] invoice ${invoiceId}: existing rows=${existingLineCount}, extracted lines=${lineItems.length}. Skipping insert (re-extraction over edited or partially-populated invoice); manual repair may be required.`,
        );
      } else if ((existingLineCount ?? 0) > 0) {
        console.log(
          `Skipping invoice_line_items insert: ${existingLineCount} row(s) already match for invoice ${invoiceId} (likely a re-extraction over a user-edited invoice).`,
        );
      }
    } catch (lineItemsPersistError) {
      console.error(
        'Failed to persist invoice_line_items (non-fatal):',
        lineItemsPersistError,
      );
    }

    // ============================================
    // VENDOR MATCHING - Find and link vendor account
    // ============================================
    let vendorAccountId: string | null = null;

    if (invoiceData.vendor_abn || invoiceData.vendor_name) {
      console.log('Attempting to match vendor...', {
        vendor_abn: invoiceData.vendor_abn,
        vendor_name: invoiceData.vendor_name,
      });

      // Normalize ABN (remove spaces and dashes)
      const normalizedAbn = invoiceData.vendor_abn
        ? invoiceData.vendor_abn.replace(/[\s-]/g, '')
        : null;

      // Strategy 1: Use find_lsp_by_tax_id function (searches vendor_relationships, lsp_profiles, tax_identifiers)
      // This handles ABN, GST, VAT, and other tax identifiers
      if (normalizedAbn) {
        try {
          const { data: taxIdMatches, error: taxIdError } = await supabaseClient
            .rpc('find_lsp_by_tax_id', {
              p_tax_id: normalizedAbn,
              p_shipper_account_id: accountId,
            });

          if (!taxIdError && taxIdMatches && taxIdMatches.length > 0) {
            // Prefer vendor_relationship match, then lsp_profile
            const vendorRelMatch = taxIdMatches.find((m: any) => m.match_type === 'vendor_relationship');
            const lspProfileMatch = taxIdMatches.find((m: any) => m.match_type === 'lsp_profile' || m.match_type === 'lsp_profile_identifiers');

            if (vendorRelMatch) {
              vendorAccountId = vendorRelMatch.lsp_account_id;
              console.log('Vendor matched by tax ID (vendor_relationship):', vendorRelMatch.lsp_name);
            } else if (lspProfileMatch) {
              // Verify this LSP is a vendor for this shipper
              const { data: relationship } = await supabaseClient
                .from('vendor_relationships')
                .select('id')
                .eq('shipper_account_id', accountId)
                .eq('vendor_account_id', lspProfileMatch.lsp_account_id)
                .eq('vendor_status', 'active')
                .limit(1)
                .single();

              if (relationship) {
                vendorAccountId = lspProfileMatch.lsp_account_id;
                console.log('Vendor matched by tax ID (lsp_profile):', lspProfileMatch.lsp_name);
              }
            }
          }
        } catch (e) {
          // Function may not exist yet - continue to next strategy
          console.log('find_lsp_by_tax_id function not available, trying fallback strategies');
        }
      }

      // Strategy 2: Fuzzy match by vendor name in vendor_relationships (fallback)
      if (!vendorAccountId && invoiceData.vendor_name) {
        const { data: vendorByName, error: nameError } = await supabaseClient
          .from('vendor_relationships')
          .select('vendor_account_id, vendor_name')
          .eq('shipper_account_id', accountId)
          .eq('vendor_status', 'active')
          .ilike('vendor_name', `%${invoiceData.vendor_name}%`)
          .limit(1)
          .single();

        if (!nameError && vendorByName) {
          vendorAccountId = vendorByName.vendor_account_id;
          console.log('Vendor matched by name in relationships:', vendorByName.vendor_name);
        }
      }

      // Strategy 4: Fuzzy match by account name (LSP accounts)
      if (!vendorAccountId && invoiceData.vendor_name) {
        const { data: accountByName, error: accNameError } = await supabaseClient
          .from('accounts')
          .select('id, name')
          .eq('account_type', 'lsp')
          .ilike('name', `%${invoiceData.vendor_name}%`)
          .limit(1)
          .single();

        if (!accNameError && accountByName) {
          // Verify this LSP is a vendor for this shipper
          const { data: relationship } = await supabaseClient
            .from('vendor_relationships')
            .select('id')
            .eq('shipper_account_id', accountId)
            .eq('vendor_account_id', accountByName.id)
            .eq('vendor_status', 'active')
            .limit(1)
            .single();

          if (relationship) {
            vendorAccountId = accountByName.id;
            console.log('Vendor matched by name in accounts:', accountByName.name);
          }
        }
      }

      // Update invoice with vendor_account_id if found
      if (vendorAccountId) {
        const { error: vendorUpdateError } = await supabaseClient
          .from('invoices')
          .update({
            vendor_account_id: vendorAccountId,
            last_modified: new Date().toISOString(),
          } as any)
          .eq('id', invoiceId);

        if (vendorUpdateError) {
          console.error('Failed to update vendor_account_id:', vendorUpdateError);
        } else {
          console.log('Invoice linked to vendor:', vendorAccountId);
        }
      } else {
        console.log('No matching vendor found for this invoice');
      }
    }

    // ============================================
    // AUTO-TRIGGER VALIDATION
    // Trigger validation if conditions are met:
    // - extracted_data.line_items exists and is non-empty
    // - vendor_account_id is set
    // ============================================
    let validationTriggered = false;
    let validationStatus: 'queued' | 'skipped' = 'skipped';
    let validationSkipReason = '';

    const hasLineItems = invoiceData.line_items &&
                         Array.isArray(invoiceData.line_items) &&
                         invoiceData.line_items.length > 0;

    if (hasLineItems && vendorAccountId) {
      console.log('Triggering auto-validation for invoice:', invoiceId);

      try {
        // Call the validation API endpoint (non-blocking)
        // In Edge Functions, we use the internal URL or the public URL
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
            accountId,
            vendorAccountId,
          }),
        }).catch((err) => {
          console.error('Failed to trigger validation (non-blocking):', err);
        });

        validationTriggered = true;
        validationStatus = 'queued';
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

    console.log('Invoice processed successfully:', invoiceId);

    return new Response(
      JSON.stringify({
        success: true,
        invoiceId,
        extractedData: invoiceData,
        validationTriggered,
        validationStatus,
        ...(validationSkipReason && { validationSkipReason }),
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    const errorStack = error instanceof Error ? error.stack : undefined;

    console.error('Error processing invoice:', {
      error: errorMessage,
      stack: errorStack,
      invoiceId: invoiceId || 'unknown',
      accountId: accountId || 'unknown',
    });

    // Try to update invoice status with error details (only if we have the client and invoiceId)
    if (supabaseClient && invoiceId) {
      try {
        await supabaseClient
          .from('invoices')
          .update({
            status: 'received',
            processing_notes: `Processing error: ${errorMessage}`,
            last_modified: new Date().toISOString(),
          } as any)
          .eq('id', invoiceId);
      } catch (updateError) {
        console.error('Failed to update invoice status:', updateError);
      }

      // Store token usage if available (even on error - API call may have succeeded)
      if (tokenUsage && accountId) {
        try {
          await supabaseClient
            .from('ai_token_usage')
            .upsert({
              invoice_id: invoiceId,
              account_id: accountId,
              provider: 'gemini',
              input_tokens: tokenUsage.input_tokens,
              output_tokens: tokenUsage.output_tokens,
              total_tokens: tokenUsage.total_tokens,
              model_name: 'gemini-2.5-flash',
              processing_timestamp: new Date().toISOString(),
              status: 'error',
              source: source,
              uses_custom_api_key: usesCustomApiKey,
            }, {
              onConflict: 'invoice_id,provider',
            });
          console.log('Token usage stored (error state)');
        } catch (tokenStoreError) {
          console.error('Error storing token usage:', tokenStoreError);
        }
      }
    }

    return new Response(
      JSON.stringify({
        error: errorMessage,
        invoiceId: invoiceId || 'unknown',
        details: errorStack ? errorStack.split('\n').slice(0, 5).join('\n') : undefined,
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
