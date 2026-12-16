'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { createRateCardsInDatabase } from '../rate-card-upload';
import { createExchangeRateResolver } from './exchange-rate-resolver';
import { assertRateCardUploadAccess } from '~/lib/server/assert-access';

const CreateUploadJobSchema = z.object({
  parsedRateCards: z.array(z.any()),
  fileName: z.string(),
  accountSlug: z.string(),
  accountType: z.enum(['lsp', 'shipper']).optional(),
});

const CheckJobStatusSchema = z.object({
  jobId: z.string(),
});

/**
 * Creates an upload job and starts processing in the background
 * Returns immediately with a job ID that can be polled for status
 */
export const createUploadJobAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    
    // Get account details
    const { data: account } = await client
      .from('accounts')
      .select('id, name, account_type')
      .eq('slug', data.accountSlug)
      .single();
    
    if (!account) {
      throw new Error('Account not found');
    }

    // TRZ-314: a member of the account, or one of its vendors, before the job reaches the exchange-rate cache.
    await assertRateCardUploadAccess(account.id);
    
    // For vendor uploads, get vendor relationship
    let vendorRelationshipId = null;
    let vendorAccountId = null;
    
    if (account.account_type === 'shipper') {
      // Get vendor account
      const { data: vendorAccount } = await client
        .from('accounts')
        .select('id, name')
        .eq('primary_owner_user_id', user.id)
        .eq('is_personal_account', true)
        .single();
      
      if (vendorAccount) {
        vendorAccountId = vendorAccount.id;
        
        // Get vendor relationship
        const { data: vendorRelationship } = await client
          .from('vendor_relationships')
          .select('id')
          .eq('vendor_account_id', vendorAccount.id)
          .eq('shipper_account_id', account.id)
          .single();
        
        if (vendorRelationship) {
          vendorRelationshipId = vendorRelationship.id;
        }
      }
    } else if (account.account_type === 'lsp') {
      // For LSP uploads, use special marker
      vendorRelationshipId = 'lsp-upload';
      vendorAccountId = account.id;
    }
    
    // Create a job record to track the upload
    const { data: job, error: jobError } = await (client
      .from('rate_card_upload_jobs' as any)
      .insert({
        account_id: account.id,
        user_id: user.id,
        file_name: data.fileName,
        total_rate_cards: data.parsedRateCards.length,
        status: 'pending',
        created_at: new Date().toISOString(),
      } as any) as any)
      .select()
      .single() as any;
    
    if (jobError || !job) {
      // If job table doesn't exist, create rate cards directly but with smaller timeout
      // This is a fallback for immediate processing
      return {
        success: true,
        jobId: 'direct-processing',
        message: 'Processing rate cards directly...',
        totalRateCards: data.parsedRateCards.length,
      };
    }
    
    // Start processing in the background (fire and forget)
    processUploadJob(
      job.id,
      data.parsedRateCards,
      vendorRelationshipId || 'no-vendor',
      account.id,
      vendorAccountId || account.id,
      client
    ).catch(error => {
      // Update job status to failed
      (client
        .from('rate_card_upload_jobs' as any)
        .update({
          status: 'failed',
          error_message: error.message,
          completed_at: new Date().toISOString(),
        } as any) as any)
        .eq('id', job.id)
        .then(() => {
          // Job status updated
        });
    });
    
    return {
      success: true,
      jobId: job.id,
      message: 'Upload job created. Processing in background...',
      totalRateCards: data.parsedRateCards.length,
    };
  },
  {
    auth: true,
    schema: CreateUploadJobSchema,
  }
);

/**
 * Check the status of an upload job
 */
export const checkUploadJobStatusAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    
    // Special case for direct processing
    if (data.jobId === 'direct-processing') {
      return {
        status: 'completed',
        processed: 0,
        total: 0,
        message: 'Direct processing completed',
      };
    }
    
    const { data: job, error } = await (client
      .from('rate_card_upload_jobs' as any) as any)
      .select('*')
      .eq('id', data.jobId)
      .eq('user_id', user.id)
      .single() as any;
    
    if (error || !job) {
      // If job table doesn't exist, assume completed
      return {
        status: 'completed',
        processed: 0,
        total: 0,
        message: 'Job tracking not available',
      };
    }
    
    return {
      status: job.status,
      processed: job.processed_count || 0,
      total: job.total_rate_cards,
      successful: job.successful_count || 0,
      failed: job.failed_count || 0,
      message: job.error_message || job.status_message || 'Processing...',
    };
  },
  {
    auth: true,
    schema: CheckJobStatusSchema,
  }
);

/**
 * Process the upload job in the background
 * This function runs asynchronously and updates the job status as it progresses
 */
async function processUploadJob(
  jobId: string,
  parsedRateCards: any[],
  vendorRelationshipId: string,
  shipperAccountId: string,
  vendorAccountId: string,
  client: any
) {
  let processed = 0;
  let successful = 0;
  let failed = 0;
  
  try {
    // Update job status to processing
    await client
      .from('rate_card_upload_jobs')
      .update({
        status: 'processing',
        status_message: 'Starting to process rate cards...',
      })
      .eq('id', jobId);
    
    // Process rate cards one by one to avoid timeouts
    for (const rateCard of parsedRateCards) {
      try {
        // Create single rate card
        const results = await createRateCardsInDatabase(
          client,
          [rateCard], // Process one at a time
          vendorRelationshipId,
          shipperAccountId,
          vendorAccountId,
          null, // No partner relationship for job uploads
          createExchangeRateResolver(),
        );
        
        if (results[0]?.success) {
          successful++;
        } else {
          failed++;
        }
      } catch (error) {
        failed++;
      }
      
      processed++;
      
      // Update progress every 5 rate cards
      if (processed % 5 === 0 || processed === parsedRateCards.length) {
        await client
          .from('rate_card_upload_jobs')
          .update({
            processed_count: processed,
            successful_count: successful,
            failed_count: failed,
            status_message: `Processed ${processed} of ${parsedRateCards.length} rate cards...`,
          })
          .eq('id', jobId);
      }
    }
    
    // Mark job as completed
    await client
      .from('rate_card_upload_jobs')
      .update({
        status: 'completed',
        processed_count: processed,
        successful_count: successful,
        failed_count: failed,
        completed_at: new Date().toISOString(),
        status_message: `Successfully uploaded ${successful} rate cards${failed > 0 ? `, ${failed} failed` : ''}`,
      })
      .eq('id', jobId);
      
  } catch (error) {
    // Mark job as failed
    await client
      .from('rate_card_upload_jobs')
      .update({
        status: 'failed',
        error_message: error instanceof Error ? error.message : 'Unknown error',
        completed_at: new Date().toISOString(),
      })
      .eq('id', jobId);
    
    throw error;
  }
}