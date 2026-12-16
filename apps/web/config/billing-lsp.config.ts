/**
 * Billing configuration for LSP (Logistics Service Provider) accounts
 * These are the pricing plans specific to LSPs
 * 
 * IMPORTANT: Update the price IDs (e.g., 'price_lsp_starter_monthly') 
 * with actual Stripe Price IDs from your Stripe dashboard before deploying
 */
import { BillingProviderSchema, createBillingSchema } from '@kit/billing';

const provider = BillingProviderSchema.parse(
  process.env.NEXT_PUBLIC_BILLING_PROVIDER,
);

export default createBillingSchema({
  provider,
  products: [
    {
      id: 'lsp-starter',
      name: 'LSP Starter',
      description: 'Perfect for independent freight forwarders',
      currency: 'USD',
      badge: 'Best Value',
      plans: [
        {
          name: 'LSP Starter Monthly',
          id: 'lsp-starter-monthly',
          paymentType: 'recurring',
          interval: 'month',
          lineItems: [
            {
              id: 'price_lsp_starter_monthly',
              name: 'Base',
              cost: 29.99,
              type: 'flat' as const,
            },
          ],
        },
        {
          name: 'LSP Starter Yearly',
          id: 'lsp-starter-yearly',
          paymentType: 'recurring',
          interval: 'year',
          lineItems: [
            {
              id: 'price_lsp_starter_yearly',
              name: 'Base',
              cost: 299.99,
              type: 'flat' as const,
            },
          ],
        },
      ],
      features: [
        'Up to 50 customers',
        'Up to 10 partners',
        'Basic rate card management',
        'Standard RFQ handling',
        'Email support',
        'Basic reporting',
      ],
    },
    {
      id: 'lsp-growth',
      name: 'LSP Growth',
      description: 'For growing logistics providers',
      currency: 'USD',
      highlighted: true,
      badge: 'Most Popular',
      plans: [
        {
          name: 'LSP Growth Monthly',
          id: 'lsp-growth-monthly',
          paymentType: 'recurring',
          interval: 'month',
          lineItems: [
            {
              id: 'price_lsp_growth_monthly',
              name: 'Base',
              cost: 79.99,
              type: 'flat',
            },
          ],
        },
        {
          name: 'LSP Growth Yearly',
          id: 'lsp-growth-yearly',
          paymentType: 'recurring',
          interval: 'year',
          lineItems: [
            {
              id: 'price_lsp_growth_yearly',
              name: 'Base',
              cost: 799.99,
              type: 'flat',
            },
          ],
        },
      ],
      features: [
        'Up to 200 customers',
        'Up to 50 partners',
        'Advanced rate card management',
        'Automated RFQ distribution',
        'Priority support',
        'Advanced analytics',
        'API access',
        'Multi-currency support',
        'Custom branding',
      ],
    },
    {
      id: 'lsp-enterprise',
      name: 'LSP Enterprise',
      description: 'For established freight forwarders & NVOCCs',
      currency: 'USD',
      plans: [
        {
          name: 'LSP Enterprise Monthly',
          id: 'lsp-enterprise-monthly',
          paymentType: 'recurring',
          interval: 'month',
          lineItems: [
            {
              id: 'price_lsp_enterprise_monthly',
              name: 'Base',
              cost: 199.99,
              type: 'flat',
            },
          ],
        },
        {
          name: 'LSP Enterprise Yearly',
          id: 'lsp-enterprise-yearly',
          paymentType: 'recurring',
          interval: 'year',
          lineItems: [
            {
              id: 'price_lsp_enterprise_yearly',
              name: 'Base',
              cost: 1999.99,
              type: 'flat',
            },
          ],
        },
      ],
      features: [
        'Unlimited customers',
        'Unlimited partners',
        'Enterprise rate management',
        'Smart RFQ routing & automation',
        'Dedicated support team',
        'Custom integrations',
        'Advanced API & webhooks',
        'White-label options',
        'SLA guarantee',
        'Compliance reporting',
        'Multi-office support',
      ],
    },
  ],
});