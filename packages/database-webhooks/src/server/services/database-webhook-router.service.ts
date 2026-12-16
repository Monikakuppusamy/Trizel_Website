import { SupabaseClient } from '@supabase/supabase-js';

import { Database } from '@kit/supabase/database';

import { RecordChange, Tables } from '../record-change.type';

export function createDatabaseWebhookRouterService(
  adminClient: SupabaseClient<Database>,
) {
  return new DatabaseWebhookRouterService(adminClient);
}

/**
 * @name DatabaseWebhookRouterService
 * @description Service that routes the webhook event to the appropriate service
 */
class DatabaseWebhookRouterService {
  constructor(private readonly adminClient: SupabaseClient<Database>) {}

  /**
   * @name handleWebhook
   * @description Handle the webhook event
   * @param body
   */
  async handleWebhook(body: RecordChange<keyof Tables>) {
    switch (body.table) {
      case 'subscriptions': {
        const payload = body as RecordChange<typeof body.table>;

        return this.handleSubscriptionsWebhook(payload);
      }

      case 'accounts': {
        const payload = body as RecordChange<typeof body.table>;

        return this.handleAccountsWebhook(payload);
      }

      case 'subcontractor_invitations': {
        const payload = body as RecordChange<typeof body.table>;

        return this.handleSubcontractorInvitationsWebhook(payload);
      }

      case 'partner_invitations': {
        const payload = body as RecordChange<typeof body.table>;

        return this.handlePartnerInvitationsWebhook(payload);
      }

      // VENDOR INVITATIONS WEBHOOK - DISABLED
      // Email is now sent directly in inviteVendorAction via send-vendor-invitation-email-simple.ts
      // The webhook was causing duplicate emails to be sent
      // case 'vendor_invitations': {
      //   const payload = body as RecordChange<typeof body.table>;
      //   return this.handleVendorInvitationsWebhook(payload);
      // }

      case 'subscription_requests': {
        const payload = body as RecordChange<typeof body.table>;

        return this.handleSubscriptionRequestsWebhook(payload);
      }

      case 'billing_usage_events': {
        const payload = body as RecordChange<typeof body.table>;

        return this.handleBillingUsageEventsWebhook(payload);
      }

      default: {
        return;
      }
    }
  }

  private async handleSubscriptionsWebhook(
    body: RecordChange<'subscriptions'>,
  ) {
    if (body.type === 'DELETE' && body.old_record) {
      const { createBillingWebhooksService } =
        await import('@kit/billing-gateway');

      const service = createBillingWebhooksService();

      return service.handleSubscriptionDeletedWebhook(body.old_record);
    }
  }

  private async handleAccountsWebhook(body: RecordChange<'accounts'>) {
    if (body.type === 'DELETE' && body.old_record) {
      const { createAccountWebhooksService } = await import(
        '@kit/team-accounts/webhooks'
      );

      const service = createAccountWebhooksService();

      return service.handleAccountDeletedWebhook(body.old_record);
    }
  }

  private async handleSubcontractorInvitationsWebhook(
    body: RecordChange<'subcontractor_invitations'>,
  ) {
    if (body.type === 'INSERT') {
      const { createSubcontractorInvitationsWebhookService } = await import(
        '@kit/team-accounts/webhooks/subcontractor-invitations-webhook.service'
      );

      const service = createSubcontractorInvitationsWebhookService(this.adminClient);

      return service.handleSubcontractorInvitationWebhook(body.record);
    }
  }

  private async handlePartnerInvitationsWebhook(
    body: RecordChange<'partner_invitations'>,
  ) {
    console.log('handlePartnerInvitationsWebhook called:', {
      type: body.type,
      recordId: body.record?.id,
    });

    if (body.type === 'INSERT') {
      console.log('Processing partner invitation INSERT event');

      const { createPartnerInvitationsWebhookService } = await import(
        '@kit/team-accounts/webhooks'
      );

      const service = createPartnerInvitationsWebhookService(this.adminClient);

      return service.handlePartnerInvitationWebhook(body.record);
    }
  }

  // VENDOR INVITATIONS WEBHOOK HANDLER - DISABLED
  // Email is now sent directly in inviteVendorAction via send-vendor-invitation-email-simple.ts
  // The webhook was causing duplicate emails to be sent
  // private async handleVendorInvitationsWebhook(
  //   body: RecordChange<'vendor_invitations'>,
  // ) {
  //   if (body.type === 'INSERT') {
  //     const { createVendorInvitationsWebhookService } = await import(
  //       '@kit/team-accounts/webhooks'
  //     );
  //     const service = createVendorInvitationsWebhookService(this.adminClient);
  //     return service.handleVendorInvitationWebhook(body.record);
  //   }
  // }

  private async handleSubscriptionRequestsWebhook(
    body: RecordChange<'subscription_requests'>,
  ) {
    // Subscription creation is handled by the admin Activate action
    // (activateSubscriptionRequest in subscription-request-actions.ts).
    // The webhook previously created a duplicate subscription on approval.
    // Now we only log status changes for auditing.
    if (body.type === 'UPDATE' && body.record) {
      const oldStatus = body.old_record?.status;
      const newStatus = body.record.status;

      if (oldStatus !== newStatus) {
        console.log(
          `[subscription-request-webhook] Status changed from '${oldStatus}' to '${newStatus}' for request ${body.record.id}`,
        );
      }
    }
  }

  private async handleBillingUsageEventsWebhook(body: RecordChange<'billing_usage_events'>) {
    // Only handle inserts of unprocessed events
    if (body.type === 'INSERT' && body.record) {
      const { createUsageEventsWebhookService } = await import(
        '../../usage/usage-events-webhook.service'
      );

      // Get mailer service
      const { getMailer } = await import('@kit/mailers');
      const mailer = await getMailer();

      const service = createUsageEventsWebhookService(this.adminClient, mailer);

      return service.handleEvent(body.record);
    }
  }
}
