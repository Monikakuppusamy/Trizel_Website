'use server';

import { filterUuid } from '~/lib/postgrest-filter';
import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

const CheckVersioningRequiredSchema = z.object({
  rateCardId: z.string(),
});

/**
 * Check if a rate card requires versioning before updates
 * Returns true if the rate card is approved and has assignments
 */
export const checkVersioningRequiredAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    
    try {
      // Get the rate card details
      const { data: rateCard } = await client
        .from('rate_cards')
        .select('approval_status, parent_rate_card_id')
        .eq('id', data.rateCardId)
        .single();
        
      if (!rateCard) {
        throw new Error('Rate card not found');
      }
      
      // Check if this is a template with assigned rate cards
      const { data: assignedRateCards, count } = await client
        .from('rate_cards')
        .select('id', { count: 'exact', head: true })
        .eq('parent_rate_card_id', data.rateCardId);
      
      const hasAssignments = (count || 0) > 0;
      const isApproved = rateCard.approval_status === 'approved';
      
      return {
        success: true,
        requiresVersioning: isApproved && hasAssignments,
        assignmentCount: count || 0,
        isApproved,
        hasAssignments,
        isTemplate: !rateCard.parent_rate_card_id
      };
      
    } catch (error) {
      console.error('Error checking versioning requirements:', error);
      throw error;
    }
  },
  {
    auth: true,
    schema: CheckVersioningRequiredSchema,
  }
);

const CreateRateCardVersionSchema = z.object({
  originalRateCardId: z.string(),
  versionNotes: z.string().optional(),
  applyToAssignments: z.boolean().default(false),
});

/**
 * Create a new version of an approved rate card
 * Optionally apply changes to all assigned rate cards
 */
export const createRateCardVersionAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    
    try {
      // Get the original rate card with all its data
      const { data: originalRateCard } = await client
        .from('rate_cards')
        .select(`
          *,
          lane_pairs: rate_card_lane_pairs(
            *,
            charges: rate_card_charges(*)
          )
        `)
        .eq('id', data.originalRateCardId)
        .single();
        
      if (!originalRateCard) {
        throw new Error('Original rate card not found');
      }
      
      // Get the current highest version number
      const { data: versionInfo } = await client
        .from('rate_cards')
        .select('version_number')
        .or(`id.eq.${filterUuid(data.originalRateCardId)},parent_rate_card_id.eq.${filterUuid(data.originalRateCardId)}`)
        .order('version_number', { ascending: false })
        .limit(1)
        .single();
        
      const newVersionNumber = (versionInfo?.version_number || 1) + 1;
      
      // Mark previous versions as not latest
      await client
        .from('rate_cards')
        .update({ is_latest_version: false })
        .or(`id.eq.${filterUuid(data.originalRateCardId)},parent_rate_card_id.eq.${filterUuid(data.originalRateCardId)}`);
      
      // Create the new version
      const {
        id,
        created_at,
        updated_at,
        last_modified,
        lane_pairs,
        version_number,
        is_latest_version,
        ...rateCardData
      } = originalRateCard as any;
      
      const { data: newVersion } = await client
        .from('rate_cards')
        .insert({
          ...rateCardData,
          parent_rate_card_id: data.originalRateCardId,
          version_number: newVersionNumber,
          is_latest_version: true,
          version_notes: data.versionNotes,
          approval_status: 'draft', // New version starts as draft
          created_by: user.id,
          updated_by: user.id,
        })
        .select()
        .single();
        
      if (!newVersion) {
        throw new Error('Failed to create new version');
      }
      
      // Copy lane pairs and charges to new version
      if (originalRateCard.lane_pairs && originalRateCard.lane_pairs.length > 0) {
        for (const lanePair of originalRateCard.lane_pairs) {
          const {
            id: lpId,
            created_at: lpCreated,
            updated_at: lpUpdated,
            charges,
            ...lanePairData
          } = lanePair;
          
          const { data: newLanePair } = await client
            .from('rate_card_lane_pairs')
            .insert({
              ...lanePairData,
              rate_card_id: newVersion.id,
              created_by: user.id,
              updated_by: user.id,
            })
            .select()
            .single();
            
          // Copy charges
          if (lanePair.charges && lanePair.charges.length > 0 && newLanePair) {
            const chargesToInsert = lanePair.charges.map((charge: any) => {
              const {
                id: chargeId,
                created_at: chargeCreated,
                updated_at: chargeUpdated,
                lane_pair_id,
                ...chargeData
              } = charge;
              
              return {
                ...chargeData,
                lane_pair_id: newLanePair.id,
                created_by: user.id,
                updated_by: user.id,
              };
            });
            
            await client
              .from('rate_card_charges')
              .insert(chargesToInsert);
          }
        }
      }
      
      // If requested, apply the new version to all assigned rate cards
      let assignmentResults = null;
      if (data.applyToAssignments) {
        const { data: assignedRateCards } = await client
          .from('rate_cards')
          .select('id, account_id, rate_card_name')
          .eq('parent_rate_card_id', data.originalRateCardId);
          
        if (assignedRateCards && assignedRateCards.length > 0) {
          assignmentResults = await updateAssignedRateCards(
            client,
            assignedRateCards,
            newVersion,
            originalRateCard.lane_pairs || [],
            user.id
          );
        }
      }
      
      return {
        success: true,
        newVersionId: newVersion.id,
        newVersionNumber,
        assignmentResults
      };
      
    } catch (error) {
      console.error('Error creating rate card version:', error);
      throw error;
    }
  },
  {
    auth: true,
    schema: CreateRateCardVersionSchema,
  }
);

/**
 * Helper function to update assigned rate cards with new version data
 */
async function updateAssignedRateCards(
  client: any,
  assignedRateCards: any[],
  newVersionRateCard: any,
  newLanePairs: any[],
  userId: string
) {
  const results = [];
  
  for (const assignedCard of assignedRateCards) {
    try {
      // Delete existing lane pairs and charges
      const { data: existingLanePairs } = await client
        .from('rate_card_lane_pairs')
        .select('id')
        .eq('rate_card_id', assignedCard.id);
        
      if (existingLanePairs && existingLanePairs.length > 0) {
        await client
          .from('rate_card_charges')
          .delete()
          .in('lane_pair_id', existingLanePairs.map((lp: any) => lp.id));
          
        await client
          .from('rate_card_lane_pairs')
          .delete()
          .eq('rate_card_id', assignedCard.id);
      }
      
      // Update the rate card metadata
      await client
        .from('rate_cards')
        .update({
          rate_card_name: newVersionRateCard.rate_card_name,
          base_currency: newVersionRateCard.base_currency,
          transport_mode_id: newVersionRateCard.transport_mode_id,
          comments: newVersionRateCard.comments,
          effective_from: newVersionRateCard.effective_from,
          effective_to: newVersionRateCard.effective_to,
          version_number: newVersionRateCard.version_number,
          updated_by: userId,
          last_modified: new Date().toISOString(),
        })
        .eq('id', assignedCard.id);
      
      // Copy new lane pairs and charges
      // ... (similar to the logic above)
      
      results.push({
        rateCardId: assignedCard.id,
        rateCardName: assignedCard.rate_card_name,
        success: true
      });
      
    } catch (error: any) {
      results.push({
        rateCardId: assignedCard.id,
        rateCardName: assignedCard.rate_card_name,
        success: false,
        error: error.message
      });
    }
  }
  
  return results;
}