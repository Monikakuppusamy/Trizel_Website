'use server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getLogger } from '@kit/shared/logger';

import { RateCardImpactService, type AffectedRateCard } from './rate-card-impact.service';
import { TemplateVersionService } from './template-version.service';

export interface PropagationImpact {
  templateId: string;
  templateName: string;
  totalRateCards: number;
  linkedRateCards: number;
  overriddenChargesCount: number;
  rateCards: AffectedRateCard[];
}

export interface PropagationResult {
  success: boolean;
  batchId: string | null;
  totalAffected: number;
  versionsCreated: number;
  chargesUpdated: number;
  overridesPreserved: number;
  errors: Array<{ rateCardId: string; error: string }>;
}

/**
 * Phase 5: Template Change Propagation Service
 *
 * Orchestrates the cascade flow (Section 8 of the brief):
 *   1. LSP updates template
 *   2. LSP explicitly publishes
 *   3. System identifies in-scope rate cards
 *   4. System creates v+1 per affected rate card (preserving overrides)
 *   5. Customer notified with structured diff
 */

/**
 * Get the impact preview of publishing a template change.
 * Called before publish to show the LSP what will be affected.
 */
export async function getTemplatePublishImpact(
  templateId: string,
): Promise<PropagationImpact> {
  const client = getSupabaseServerClient();

  const { data: template } = await client
    .from('charge_templates')
    .select('id, name')
    .eq('id', templateId)
    .single();

  if (!template) {
    return {
      templateId,
      templateName: '',
      totalRateCards: 0,
      linkedRateCards: 0,
      overriddenChargesCount: 0,
      rateCards: [],
    };
  }

  const impactService = new RateCardImpactService(client);
  const impact = await impactService.getAffectedRateCards(templateId);

  return {
    templateId,
    templateName: template.name,
    totalRateCards: impact.total,
    linkedRateCards: impact.linkedCount,
    overriddenChargesCount: impact.overriddenCount,
    rateCards: impact.rateCards,
  };
}

/**
 * Publish a template and propagate changes to all linked rate cards.
 *
 * This is the explicit publish action (Section 8 rule: NO auto-apply).
 * Creates a batch record for tracking, then processes each affected
 * rate card via the propagate_template_to_rate_card() DB function.
 */
export async function publishAndPropagateTemplate(
  templateId: string,
  publishNotes?: string,
  selectedRateCardIds?: string[],
): Promise<PropagationResult> {
  const logger = await getLogger();
  const client = getSupabaseServerClient();
  const ctx = { name: 'template-propagation', templateId };

  logger.info(ctx, 'Starting template publish and propagation');

  const result: PropagationResult = {
    success: false,
    batchId: null,
    totalAffected: 0,
    versionsCreated: 0,
    chargesUpdated: 0,
    overridesPreserved: 0,
    errors: [],
  };

  // 1. Mark template as published
  const { error: publishError } = await client
    .from('charge_templates')
    .update({
      publish_status: 'propagating',
      published_at: new Date().toISOString(),
    } as any)
    .eq('id', templateId);

  if (publishError) {
    logger.error({ ...ctx, error: publishError }, 'Failed to mark template as published');
    return result;
  }

  // 2. Create a version snapshot
  const versionService = new TemplateVersionService(client);
  await versionService.createVersion(templateId, publishNotes || 'Published with propagation');

  // 3. Create batch record for tracking
  const { data: batch, error: batchError } = await client
    .from('template_update_batches')
    .insert({
      template_id: templateId,
      update_notes: publishNotes || 'Template published',
      status: 'processing',
    } as any)
    .select()
    .single();

  if (batchError || !batch) {
    logger.error({ ...ctx, error: batchError }, 'Failed to create update batch');
    return result;
  }

  result.batchId = (batch as any).id;

  // 4. Get affected rate cards (only those with active template linkage)
  const impactService = new RateCardImpactService(client);
  const impact = await impactService.getAffectedRateCards(templateId);
  let linkedRateCards = impact.rateCards.filter((rc) => rc.is_linked);

  // If specific rate cards selected, only propagate to those
  if (selectedRateCardIds?.length) {
    const selectedSet = new Set(selectedRateCardIds);
    linkedRateCards = linkedRateCards.filter((rc) => selectedSet.has(rc.id));
  }

  result.totalAffected = linkedRateCards.length;
  logger.info({ ...ctx, affectedCount: linkedRateCards.length }, 'Found affected rate cards');

  // 5. Process each affected rate card
  for (const rc of linkedRateCards) {
    try {
      // Record affected card
      await client
        .from('template_update_affected_cards')
        .insert({
          batch_id: (batch as any).id,
          rate_card_id: rc.id,
          original_version_id: rc.id,
          status: 'pending',
        } as any);

      // Call the propagation function
      const { data: propResult, error: propError } = await (client as any).rpc(
        'propagate_template_to_rate_card',
        { p_template_id: templateId, p_rate_card_id: rc.id },
      );

      if (propError) {
        throw new Error(propError.message);
      }

      const propData = propResult as any;
      if (!propData?.success) {
        throw new Error(propData?.error || 'Propagation failed');
      }

      result.versionsCreated += propData.versions_created || 0;
      result.chargesUpdated += propData.charges_updated || 0;
      result.overridesPreserved += propData.overrides_preserved || 0;

      // Update affected card record
      await client
        .from('template_update_affected_cards')
        .update({
          status: 'versioned',
          new_version_id: propData.new_rate_card_id || null,
        } as any)
        .eq('batch_id', (batch as any).id)
        .eq('rate_card_id', rc.id);

      logger.info(
        { ...ctx, rateCardId: rc.id, versionsCreated: propData.versions_created, overridesPreserved: propData.overrides_preserved },
        'Rate card propagation complete',
      );
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      result.errors.push({ rateCardId: rc.id, error: errorMsg });

      await client
        .from('template_update_affected_cards')
        .update({ status: 'failed', skip_reason: errorMsg } as any)
        .eq('batch_id', (batch as any).id)
        .eq('rate_card_id', rc.id);

      logger.error({ ...ctx, rateCardId: rc.id, error }, 'Rate card propagation failed');
    }
  }

  // 6. Finalize batch and template status
  const finalStatus = result.errors.length === 0 ? 'completed' : 'completed';
  await client
    .from('template_update_batches')
    .update({
      status: finalStatus,
      processed_at: new Date().toISOString(),
    } as any)
    .eq('id', (batch as any).id);

  await client
    .from('charge_templates')
    .update({ publish_status: 'propagated' } as any)
    .eq('id', templateId);

  result.success = result.errors.length === 0;

  logger.info(
    {
      ...ctx,
      totalAffected: result.totalAffected,
      versionsCreated: result.versionsCreated,
      chargesUpdated: result.chargesUpdated,
      overridesPreserved: result.overridesPreserved,
      errors: result.errors.length,
    },
    'Template propagation completed',
  );

  return result;
}
