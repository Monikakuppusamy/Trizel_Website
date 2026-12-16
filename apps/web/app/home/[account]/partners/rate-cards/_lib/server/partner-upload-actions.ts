'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { revalidatePath } from 'next/cache';

const UploadPartnerRateCardSchema = z.object({
  fileContent: z.string(),
  fileName: z.string(),
  accountSlug: z.string(),
  accountId: z.string(),
  partnerRelationshipId: z.string(),
});

export const uploadPartnerRateCardAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    
    try {
      // Parse CSV content
      const lines = data.fileContent.split('\n').filter(line => line.trim());
      const headers = lines[0]!.split(',').map(h => h.trim().toLowerCase());
      
      if (lines.length < 2) {
        return {
          success: false,
          errors: ['No data rows found in the file'],
        };
      }
      
      // Group rate cards by name
      const rateCardGroups = new Map<string, any[]>();
      const errors: string[] = [];
      
      for (let i = 1; i < lines.length; i++) {
        const values = lines[i]!.split(',').map(v => v.trim());
        const row: any = {};
        
        headers.forEach((header, index) => {
          row[header] = values[index] || '';
        });
        
        if (!row.rate_card_name) {
          errors.push(`Row ${i + 1}: Missing rate card name`);
          continue;
        }
        
        if (!rateCardGroups.has(row.rate_card_name)) {
          rateCardGroups.set(row.rate_card_name, []);
        }
        
        rateCardGroups.get(row.rate_card_name)!.push(row);
      }
      
      if (errors.length > 0) {
        return {
          success: false,
          errors,
        };
      }
      
      // Create rate cards with partner relationship
      let successCount = 0;
      const createdRateCardIds: string[] = [];
      
      for (const [rateCardName, rows] of rateCardGroups) {
        try {
          // Get first row for rate card metadata
          const firstRow = rows[0];
          
          // Generate unique rate card ID
          const rateCardId = `RC-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
          
          // Create the rate card with partner relationship
          const { data: rateCard, error: rateCardError } = await client
            .from('rate_cards')
            .insert({
              account_id: data.accountId,
              partner_relationship_id: data.partnerRelationshipId,
              rate_card_id: rateCardId,
              rate_card_name: rateCardName,
              base_currency: firstRow.currency || 'USD',
              approval_status: 'draft',
              is_active: false,
              supplier_code: `PARTNER-${user.id.slice(0, 8)}`,
            })
            .select()
            .single();
            
          if (rateCardError) {
            errors.push(`Failed to create rate card "${rateCardName}": ${rateCardError.message}`);
            continue;
          }
          
          // Create lane pairs and charges
          const lanePairs = new Map<string, any>();
          
          for (const row of rows) {
            const laneKey = `${row.origin_location}-${row.port_of_loading}-${row.port_of_discharge}-${row.delivery_location}`;
            
            if (!lanePairs.has(laneKey)) {
              // Create lane pair
              const { data: lanePair, error: lanePairError } = await client
                .from('rate_card_lane_pairs')
                .insert({
                  rate_card_id: rateCard.id,
                  service_scope: determineServiceScope(row),
                  origin_location_code: row.origin_location || null,
                  port_of_loading_code: row.port_of_loading,
                  port_of_discharge_code: row.port_of_discharge,
                  delivery_location_code: row.delivery_location || null,
                  transit_time_days: parseInt(row.transit_time_days) || null,
                  effective_from: row.lane_valid_from || new Date().toISOString(),
                  effective_to: row.lane_valid_to || null,
                } as any)
                .select()
                .single();
                
              if (lanePairError) {
                errors.push(`Failed to create lane pair for ${rateCardName}: ${lanePairError.message}`);
                continue;
              }
              
              lanePairs.set(laneKey, lanePair);
            }
            
            const lanePair = lanePairs.get(laneKey);
            
            if (lanePair && row.charge_code) {
              // Create charge
              const { error: chargeError } = await client
                .from('rate_card_charges')
                .insert({
                  rate_card_lane_pair_id: lanePair.id,
                  charge_code: row.charge_code,
                  charge_name: row.charge_name || row.charge_code,
                  charge_description: row.description || '',
                  charge_amount: parseFloat(row.amount) || 0,
                  charge_currency: row.currency || 'USD',
                  charge_segment: mapSegment(row.segment),
                  is_mandatory: true,
                } as any);
                
              if (chargeError) {
                errors.push(`Failed to create charge for ${rateCardName}: ${chargeError.message}`);
              }
            }
          }
          
          successCount++;
          createdRateCardIds.push(rateCard.id);
          
        } catch (error) {
          errors.push(`Error processing rate card "${rateCardName}": ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
      }
      
      // Revalidate the page
      revalidatePath(`/home/${data.accountSlug}/partners/rate-cards`);
      
      if (successCount === 0) {
        return {
          success: false,
          errors: errors.length > 0 ? errors : ['No rate cards were imported'],
        };
      }
      
      return {
        success: true,
        data: {
          successCount,
          rateCardIds: createdRateCardIds,
        },
        errors: errors.length > 0 ? errors : undefined,
      };
      
    } catch (error) {
      console.error('Partner rate card upload error:', error);
      return {
        success: false,
        errors: [error instanceof Error ? error.message : 'Failed to upload rate cards'],
      };
    }
  },
  {
    auth: true,
    schema: UploadPartnerRateCardSchema,
  }
);

function determineServiceScope(row: any): string {
  const hasOrigin = row.origin_location && row.origin_location !== row.port_of_loading;
  const hasDestination = row.delivery_location && row.delivery_location !== row.port_of_discharge;
  
  if (hasOrigin && hasDestination) return 'DOOR_TO_DOOR';
  if (hasOrigin) return 'DOOR_TO_PORT';
  if (hasDestination) return 'PORT_TO_DOOR';
  return 'PORT_TO_PORT';
}

function mapSegment(segment: string): string {
  const segmentMap: Record<string, string> = {
    'org': 'ORG',
    'origin': 'ORG',
    'ptp': 'PTP',
    'port to port': 'PTP',
    'dest': 'DEST',
    'destination': 'DEST',
    'mgmt': 'MGMT',
    'management': 'MGMT',
  };
  
  return segmentMap[segment?.toLowerCase()] || 'PTP';
}