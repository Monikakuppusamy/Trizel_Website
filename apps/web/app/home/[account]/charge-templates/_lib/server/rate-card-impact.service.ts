import { SupabaseClient } from '@supabase/supabase-js';
import { Database } from '~/lib/database.types';

export interface AffectedRateCard {
  id: string;
  name: string;
  account_id: string | null;
  account_name: string | null;
  vendor_account_id: string | null;
  vendor_name: string | null;
  linked_charges_count: number;
  overridden_charges_count: number;
  is_linked: boolean; // Has any linked charges (not all overridden)
}

export interface AffectedUser {
  user_id: string;
  account_id: string;
  account_name: string;
  role: 'lsp_owner' | 'vendor_creator';
}

/**
 * Service for tracking template change impact on rate cards
 */
export class RateCardImpactService {
  constructor(private readonly client: SupabaseClient<Database>) {}

  /**
   * Get rate cards that use this template
   */
  async getAffectedRateCards(templateId: string): Promise<{
    total: number;
    linkedCount: number;
    overriddenCount: number;
    rateCards: AffectedRateCard[];
  }> {
    // First, get all charges that reference this template
    const { data: chargesData, error: chargesError } = await this.client
      .from('rate_card_charges')
      .select(`
        id,
        charge_template_id,
        original_template_id,
        lane_pair:rate_card_lane_pairs!inner(
          rate_card_id
        )
      `)
      .or(`charge_template_id.eq.${templateId},original_template_id.eq.${templateId}`);

    if (chargesError) {
      console.error('Error fetching affected charges:', chargesError);
      return { total: 0, linkedCount: 0, overriddenCount: 0, rateCards: [] };
    }

    // Extract unique rate card IDs
    const rateCardIds = [...new Set(
      (chargesData || [])
        .map(c => (c.lane_pair as any)?.rate_card_id)
        .filter((id): id is string => !!id)
    )];

    if (rateCardIds.length === 0) {
      return { total: 0, linkedCount: 0, overriddenCount: 0, rateCards: [] };
    }

    // Get rate card details with owner account name
    const { data: rateCardsData, error } = await this.client
      .from('rate_cards')
      .select(`
        id,
        account_id,
        rate_card_name,
        vendor_account_id,
        account:accounts!account_id(name)
      `)
      .in('id', rateCardIds);

    if (error) {
      console.error('Error fetching affected rate cards:', error);
      return { total: 0, linkedCount: 0, overriddenCount: 0, rateCards: [] };
    }

    // Group charges by rate card
    const chargesByRateCard = new Map<string, typeof chargesData>();
    for (const charge of chargesData || []) {
      const rateCardId = (charge.lane_pair as any)?.rate_card_id;
      if (rateCardId) {
        if (!chargesByRateCard.has(rateCardId)) {
          chargesByRateCard.set(rateCardId, []);
        }
        chargesByRateCard.get(rateCardId)!.push(charge);
      }
    }

    // Get vendor account names
    const vendorIds = [...new Set(
      (rateCardsData || [])
        .map(rc => rc.vendor_account_id)
        .filter((id): id is string => !!id)
    )];

    const { data: vendorAccounts } = await this.client
      .from('accounts')
      .select('id, name')
      .in('id', vendorIds.length > 0 ? vendorIds : ['00000000-0000-0000-0000-000000000000']);

    const vendorMap = new Map((vendorAccounts || []).map(v => [v.id, v.name]));

    // Process rate cards using the charges grouped by rate card
    const rateCards: AffectedRateCard[] = ((rateCardsData || []) as any[]).map((rc: any) => {
      const charges = chargesByRateCard.get(rc.id) || [];
      const linkedCharges = charges.filter((c) =>
        c.charge_template_id === templateId
      );
      const overriddenCharges = charges.filter((c) =>
        c.original_template_id === templateId && c.charge_template_id !== templateId
      );

      return {
        id: rc.id,
        name: rc.rate_card_name,
        account_id: rc.account_id,
        account_name: (rc.account as any)?.name || null,
        vendor_account_id: rc.vendor_account_id,
        vendor_name: rc.vendor_account_id ? vendorMap.get(rc.vendor_account_id) || null : null,
        linked_charges_count: linkedCharges.length,
        overridden_charges_count: overriddenCharges.length,
        is_linked: linkedCharges.length > 0,
      };
    });

    const linkedCount = rateCards.filter(rc => rc.is_linked).length;
    const overriddenCount = rateCards.filter(rc => rc.overridden_charges_count > 0).length;

    return {
      total: rateCards.length,
      linkedCount,
      overriddenCount,
      rateCards,
    };
  }

  /**
   * Get users who should be notified about template changes
   */
  async getAffectedUsers(templateId: string): Promise<AffectedUser[]> {
    const users: AffectedUser[] = [];

    // Get the template's LSP account owner
    const { data: template } = await this.client
      .from('charge_templates')
      .select(`
        lsp_account_id,
        lsp_account:accounts!lsp_account_id(id, name, primary_owner_user_id)
      `)
      .eq('id', templateId)
      .single();

    if (template?.lsp_account) {
      const lspAccount = template.lsp_account as {
        id: string;
        name: string;
        primary_owner_user_id: string;
      };

      users.push({
        user_id: lspAccount.primary_owner_user_id,
        account_id: lspAccount.id,
        account_name: lspAccount.name,
        role: 'lsp_owner',
      });
    }

    // Get affected rate cards and their vendor creators
    const { rateCards } = await this.getAffectedRateCards(templateId);

    // Get unique vendor account IDs
    const vendorAccountIds = [...new Set(
      rateCards
        .map(rc => rc.vendor_account_id)
        .filter((id): id is string => !!id)
    )];

    if (vendorAccountIds.length > 0) {
      // Get rate card creators (could be enhanced to track actual creators)
      const { data: vendorAccounts } = await this.client
        .from('accounts')
        .select('id, name, primary_owner_user_id')
        .in('id', vendorAccountIds);

      for (const vendor of vendorAccounts || []) {
        users.push({
          user_id: vendor.primary_owner_user_id,
          account_id: vendor.id,
          account_name: vendor.name,
          role: 'vendor_creator',
        });
      }
    }

    return users;
  }

  /**
   * Send notifications about template changes
   */
  async notifyAffectedUsers(
    templateId: string,
    templateName: string,
    changeSummary: string,
    affectedRateCardsCount: number,
    // Notifications are written by a service session: a signed-in session is not allowed to insert
    // them. The caller passes it only AFTER its own permission check, and the recipients are derived
    // below from the verified template, never from request input. Falls back to this.client.
    notificationWriter?: SupabaseClient<Database>
  ): Promise<void> {
    const users = await this.getAffectedUsers(templateId);

    if (users.length === 0) {
      return;
    }

    // Create notifications for each affected user
    const notifications = users.map(user => ({
      account_id: user.account_id,
      user_id: user.user_id,
      type: 'info' as const,
      title: 'Charge Template Updated',
      body: `Template "${templateName}" has been updated. ${changeSummary}. ${
        affectedRateCardsCount > 0
          ? `${affectedRateCardsCount} rate card${affectedRateCardsCount > 1 ? 's are' : ' is'} affected.`
          : ''
      }`,
      link: `/home/${user.account_id}/charge-templates`,
    }));

    // Insert notifications
    const { error } = await (notificationWriter ?? this.client)
      .from('notifications')
      .insert(notifications);

    if (error) {
      console.error('Error sending notifications:', error);
      // Don't throw - notification failure shouldn't block template update
    }
  }
}

/**
 * Create a rate card impact service instance
 */
export function createRateCardImpactService(
  client: SupabaseClient<Database>
): RateCardImpactService {
  return new RateCardImpactService(client);
}
