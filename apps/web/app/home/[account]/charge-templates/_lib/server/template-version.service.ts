import { SupabaseClient } from '@supabase/supabase-js';
import { Database } from '~/lib/database.types';

export interface TemplateVersion {
  id: string;
  template_id: string;
  version_number: number;
  snapshot: Record<string, unknown>;
  change_summary: string | null;
  created_at: string;
  created_by: string | null;
}

export interface VersionComparison {
  charge_code_id: string | null;
  charge_code: string | null;
  status: 'added' | 'removed' | 'modified' | 'unchanged';
  old_amount: number | null;
  new_amount: number | null;
  old_currency: string | null;
  new_currency: string | null;
}

/**
 * Service for handling template version management
 */
export class TemplateVersionService {
  constructor(private readonly client: SupabaseClient<Database>) {}

  /**
   * Create a new version of a template
   */
  async createVersion(templateId: string, changeSummary?: string): Promise<string | null> {
    const { data, error } = await this.client.rpc('create_template_version', {
      p_template_id: templateId,
      p_change_summary: changeSummary ?? (null as any),
    });

    if (error) {
      console.error('Error creating template version:', error);
      return null;
    }

    return data as string;
  }

  /**
   * Get version history for a template
   */
  async getVersionHistory(templateId: string): Promise<TemplateVersion[]> {
    const { data, error } = await this.client
      .from('charge_template_versions')
      .select(`
        id,
        template_id,
        version_number,
        snapshot,
        change_summary,
        created_at,
        created_by
      `)
      .eq('template_id', templateId)
      .order('version_number', { ascending: false });

    if (error) {
      console.error('Error fetching version history:', error);
      return [];
    }

    return (data || []) as TemplateVersion[];
  }

  /**
   * Get a specific version snapshot
   */
  async getVersionSnapshot(versionId: string): Promise<Record<string, unknown> | null> {
    const { data, error } = await this.client
      .from('charge_template_versions')
      .select('snapshot')
      .eq('id', versionId)
      .single();

    if (error || !data) {
      console.error('Error fetching version snapshot:', error);
      return null;
    }

    return data.snapshot as Record<string, unknown>;
  }

  /**
   * Get the latest version for a template
   */
  async getLatestVersion(templateId: string): Promise<TemplateVersion | null> {
    const { data, error } = await this.client
      .from('charge_template_versions')
      .select('*')
      .eq('template_id', templateId)
      .order('version_number', { ascending: false })
      .limit(1)
      .single();

    if (error || !data) {
      return null;
    }

    return data as TemplateVersion;
  }

  /**
   * Compare two versions and return differences
   */
  async compareVersions(versionId1: string, versionId2: string): Promise<VersionComparison[]> {
    const [snapshot1, snapshot2] = await Promise.all([
      this.getVersionSnapshot(versionId1),
      this.getVersionSnapshot(versionId2),
    ]);

    if (!snapshot1 || !snapshot2) {
      return [];
    }

    const charges1 = (snapshot1.charges as Array<{
      charge_code_id: string;
      amount: number;
      currency: string;
    }>) || [];

    const charges2 = (snapshot2.charges as Array<{
      charge_code_id: string;
      amount: number;
      currency: string;
    }>) || [];

    const comparisons: VersionComparison[] = [];

    // Create maps for easier lookup
    const charges1Map = new Map(charges1.map(c => [c.charge_code_id, c]));
    const charges2Map = new Map(charges2.map(c => [c.charge_code_id, c]));

    // Find removed and modified charges
    for (const charge of charges1) {
      const newCharge = charges2Map.get(charge.charge_code_id);

      if (!newCharge) {
        comparisons.push({
          charge_code_id: charge.charge_code_id,
          charge_code: null,
          status: 'removed',
          old_amount: charge.amount,
          new_amount: null,
          old_currency: charge.currency,
          new_currency: null,
        });
      } else if (
        charge.amount !== newCharge.amount ||
        charge.currency !== newCharge.currency
      ) {
        comparisons.push({
          charge_code_id: charge.charge_code_id,
          charge_code: null,
          status: 'modified',
          old_amount: charge.amount,
          new_amount: newCharge.amount,
          old_currency: charge.currency,
          new_currency: newCharge.currency,
        });
      } else {
        comparisons.push({
          charge_code_id: charge.charge_code_id,
          charge_code: null,
          status: 'unchanged',
          old_amount: charge.amount,
          new_amount: newCharge.amount,
          old_currency: charge.currency,
          new_currency: newCharge.currency,
        });
      }
    }

    // Find added charges
    for (const charge of charges2) {
      if (!charges1Map.has(charge.charge_code_id)) {
        comparisons.push({
          charge_code_id: charge.charge_code_id,
          charge_code: null,
          status: 'added',
          old_amount: null,
          new_amount: charge.amount,
          old_currency: null,
          new_currency: charge.currency,
        });
      }
    }

    return comparisons;
  }

  /**
   * Generate auto change summary based on differences
   */
  generateChangeSummary(
    oldCharges: Array<{ charge_code_id: string | null; amount: number }>,
    newCharges: Array<{ charge_code_id: string | null; amount: number }>
  ): string {
    const oldMap = new Map(
      oldCharges.filter(c => c.charge_code_id).map(c => [c.charge_code_id!, c])
    );
    const newMap = new Map(
      newCharges.filter(c => c.charge_code_id).map(c => [c.charge_code_id!, c])
    );

    let added = 0;
    let removed = 0;
    let modified = 0;

    // Count added and modified
    for (const [id, charge] of newMap) {
      const oldCharge = oldMap.get(id);
      if (!oldCharge) {
        added++;
      } else if (oldCharge.amount !== charge.amount) {
        modified++;
      }
    }

    // Count removed
    for (const id of oldMap.keys()) {
      if (!newMap.has(id)) {
        removed++;
      }
    }

    const parts = [];
    if (added > 0) parts.push(`Added ${added} charge${added > 1 ? 's' : ''}`);
    if (modified > 0) parts.push(`modified ${modified} charge${modified > 1 ? 's' : ''}`);
    if (removed > 0) parts.push(`removed ${removed} charge${removed > 1 ? 's' : ''}`);

    return parts.length > 0 ? parts.join(', ') : 'No charge changes';
  }
}

/**
 * Create a template version service instance
 */
export function createTemplateVersionService(
  client: SupabaseClient<Database>
): TemplateVersionService {
  return new TemplateVersionService(client);
}
