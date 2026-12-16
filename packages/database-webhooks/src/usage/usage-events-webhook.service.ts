import type { SupabaseClient } from '@supabase/supabase-js';
import { getLogger } from '@kit/shared/logger';
import { Database, Json } from '@kit/supabase/database';
import { Mailer } from '@kit/mailers-shared';
import Handlebars from 'handlebars';

type BillingUsageEvent = Database['public']['Tables']['billing_usage_events']['Row'];

interface EmailTemplate {
  email_subject: string;
  email_template: string;
  additional_recipients: string[];
  reply_to_email: string;
  is_enabled: boolean;
}

export class UsageEventsWebhookService {
  private readonly namespace = 'usage.events.webhook';

  constructor(
    private readonly client: SupabaseClient<Database>,
    private readonly mailer: Mailer,
  ) {}

  async handleEvent(event: BillingUsageEvent) {
    const logger = await getLogger();
    const ctx = {
      namespace: this.namespace,
      eventId: event.id,
      eventType: event.event_type,
      accountId: event.account_id,
    };

    logger.info(ctx, 'Processing usage event');

    try {
      switch (event.event_type) {
        case 'usage_threshold_reached':
          await this.handleUsageThreshold(event);
          break;
        case 'billing_cycle_end':
          await this.handleBillingCycleEnd(event);
          break;
        case 'overage_detected':
          await this.handleOverageDetected(event);
          break;
        default:
          logger.warn(ctx, `Unknown event type: ${event.event_type}`);
      }

      // Mark event as processed
      await this.client
        .from('billing_usage_events')
        .update({ processed_at: new Date().toISOString() })
        .eq('id', event.id);

      logger.info(ctx, 'Usage event processed successfully');
    } catch (error) {
      logger.error({ ...ctx, error }, 'Failed to process usage event');
      throw error;
    }
  }

  private async handleUsageThreshold(event: BillingUsageEvent) {
    const logger = await getLogger();
    const eventData = event.event_data as Record<string, unknown>;
    const threshold = eventData.threshold_percentage;

    // Find matching email sequence
    const { data: emailSequence } = await this.client
      .from('usage_email_sequences')
      .select('*')
      .eq('trigger_type', 'usage_threshold')
      .eq('threshold_percentage', threshold as number)
      .eq('is_active', true)
      .single();

    if (!emailSequence) {
      logger.info(
        { threshold, accountId: event.account_id },
        'No active email sequence found for threshold',
      );
      return;
    }

    // Get customized template
    const { data: templateData } = await this.client.rpc('get_customized_email_template', {
      p_account_id: event.account_id,
      p_email_sequence_id: emailSequence.id,
    });

    // Handle RPC return type - may be array or single object
    const template = (Array.isArray(templateData) ? templateData[0] : templateData) as EmailTemplate | null;

    if (!template || !template.is_enabled) {
      logger.info(
        { accountId: event.account_id, sequenceId: emailSequence.id },
        'Email sequence disabled for account',
      );
      return;
    }

    // Check if already sent for this billing period
    const billingPeriodStart = new Date(eventData.period_start as string);
    const { data: existingLog } = await this.client
      .from('usage_email_log')
      .select('id')
      .eq('account_id', event.account_id)
      .eq('email_sequence_id', emailSequence.id)
      .eq('billing_period_start', billingPeriodStart.toISOString())
      .eq('metric_type', eventData.metric_type as string)
      .single();

    if (existingLog) {
      logger.info(
        { accountId: event.account_id, sequenceId: emailSequence.id },
        'Email already sent for this billing period',
      );
      return;
    }

    // Prepare template variables
    const templateVars = {
      customer_name: eventData.account_name,
      metric: eventData.metric_display_name,
      current_usage: eventData.current_usage,
      limit: eventData.limit,
      unit: eventData.unit,
      usage_percentage: eventData.usage_percentage,
      overage_rate: eventData.overage_rate
        ? `$${eventData.overage_rate}`
        : 'your plan rate',
    };

    // Compile templates
    const subjectTemplate = Handlebars.compile(template.email_subject);
    const bodyTemplate = Handlebars.compile(template.email_template);

    const emailSubject = subjectTemplate(templateVars);
    const emailBody = bodyTemplate(templateVars);

    // Prepare recipients
    const recipients = [eventData.account_email as string];
    if (template.additional_recipients?.length > 0) {
      recipients.push(...template.additional_recipients);
    }

    // Send email
    await this.mailer.sendEmail({
      to: recipients.join(', '),
      from: process.env.EMAIL_SENDER ?? 'noreply@example.com',
      subject: emailSubject,
      html: emailBody.replace(/\n/g, '<br>'),
    });

    // Log email sent
    await this.client.from('usage_email_log').insert({
      account_id: event.account_id,
      email_sequence_id: emailSequence.id,
      metric_type: eventData.metric_type as string,
      threshold_percentage: threshold as number,
      billing_period_start: billingPeriodStart.toISOString(),
      email_sent_to: recipients.join(', '),
      email_subject: emailSubject,
      email_body: emailBody,
      metadata: {
        event_id: event.id,
        template_vars: templateVars as Record<string, string | number | null>,
      } as Json,
    });

    logger.info(
      {
        accountId: event.account_id,
        sequenceId: emailSequence.id,
        recipients,
      },
      'Usage threshold email sent',
    );
  }

  private async handleBillingCycleEnd(event: BillingUsageEvent) {
    const logger = await getLogger();
    const eventData = event.event_data as Record<string, unknown>;

    // Find billing cycle email sequence
    const { data: emailSequence } = await this.client
      .from('usage_email_sequences')
      .select('*')
      .eq('trigger_type', 'billing_cycle')
      .eq('is_active', true)
      .single();

    if (!emailSequence) {
      logger.info('No active billing cycle email sequence found');
      return;
    }

    // Get customized template
    const { data: templateData } = await this.client.rpc('get_customized_email_template', {
      p_account_id: event.account_id,
      p_email_sequence_id: emailSequence.id,
    });

    // Handle RPC return type - may be array or single object
    const template = (Array.isArray(templateData) ? templateData[0] : templateData) as EmailTemplate | null;

    if (!template || !template.is_enabled) {
      return;
    }

    // Prepare template variables
    const templateVars = {
      customer_name: eventData.account_name,
      month: eventData.month,
      plan_name: eventData.plan_name,
      base_amount: `$${eventData.base_amount}`,
      has_overages: eventData.has_overages,
      overages: eventData.overages,
      total_amount: `$${eventData.total_amount}`,
    };

    // Register Handlebars helpers
    Handlebars.registerHelper('if', function (this: unknown, conditional: unknown, options: Handlebars.HelperOptions) {
      if (conditional) {
        return options.fn(this);
      } else {
        return options.inverse(this);
      }
    });

    Handlebars.registerHelper('each', function (context: unknown[], options: Handlebars.HelperOptions) {
      let ret = '';
      for (let i = 0, j = context.length; i < j; i++) {
        ret = ret + options.fn(context[i]);
      }
      return ret;
    });

    // Compile and send
    const subjectTemplate = Handlebars.compile(template.email_subject);
    const bodyTemplate = Handlebars.compile(template.email_template);

    const emailSubject = subjectTemplate(templateVars);
    const emailBody = bodyTemplate(templateVars);

    const recipients = [eventData.account_email as string];
    if (template.additional_recipients?.length > 0) {
      recipients.push(...template.additional_recipients);
    }

    await this.mailer.sendEmail({
      to: recipients.join(', '),
      from: process.env.EMAIL_SENDER ?? 'noreply@example.com',
      subject: emailSubject,
      html: emailBody.replace(/\n/g, '<br>'),
    });

    // Log email sent
    await this.client.from('usage_email_log').insert({
      account_id: event.account_id,
      email_sequence_id: emailSequence.id,
      metric_type: 'billing_cycle',
      billing_period_start: eventData.period_start as string,
      email_sent_to: recipients.join(', '),
      email_subject: emailSubject,
      email_body: emailBody,
      metadata: {
        event_id: event.id,
        billing_cycle_id: eventData.billing_cycle_id as string,
      } as Json,
    });
  }

  private async handleOverageDetected(_event: BillingUsageEvent) {
    // Similar implementation for overage notifications
    // This would be triggered when usage exceeds limits
  }
}

// Factory function
export function createUsageEventsWebhookService(
  client: SupabaseClient<Database>,
  mailer: Mailer,
) {
  return new UsageEventsWebhookService(client, mailer);
}
