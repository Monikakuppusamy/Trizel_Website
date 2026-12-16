import { NextResponse } from 'next/server';

import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { createRateValidationService } from '@kit/team-accounts/server/services';
import { z } from 'zod';

// Schema for validation request
const ValidateInvoiceRequestSchema = z.object({
  invoiceId: z.string().uuid(),
  accountId: z.string().uuid(),
  immediate: z.boolean().optional().default(false), // Whether to validate immediately or queue
});

// This endpoint can be called after invoice ingestion to trigger validation
export const POST = enhanceRouteHandler(
  async function ({ body }) {
    const client = getSupabaseServerClient();
    
    if (body.immediate) {
      // Perform immediate validation
      const validationService = createRateValidationService(client);
      
      try {
        const result = await validationService.validateInvoice(
          body.invoiceId,
          body.accountId
        );
        
        return NextResponse.json({
          success: true,
          validationId: result.id,
          status: result.validation_status,
        });
      } catch (error) {
        console.error('Immediate validation failed:', error);
        return NextResponse.json(
          { error: 'Validation failed' },
          { status: 500 }
        );
      }
    } else {
      // Queue validation for background processing
      const { data, error } = await client
        .from('invoice_validation_results')
        .insert({
          invoice_id: body.invoiceId,
          account_id: body.accountId,
          validation_status: 'pending',
          validation_method: 'automatic',
        })
        .select()
        .single();
      
      if (error) {
        // Check if validation already exists
        if (error.code === '23505') {
          return NextResponse.json({
            success: true,
            message: 'Validation already queued or completed',
          });
        }
        
        console.error('Failed to queue validation:', error);
        return NextResponse.json(
          { error: 'Failed to queue validation' },
          { status: 500 }
        );
      }
      
      return NextResponse.json({
        success: true,
        validationId: data.id,
        status: 'pending',
        message: 'Validation queued for processing',
      });
    }
  },
  {
    schema: ValidateInvoiceRequestSchema,
    auth: true,
  }
);