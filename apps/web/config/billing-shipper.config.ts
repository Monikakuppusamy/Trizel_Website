/**
 * Billing configuration for SHIPPER accounts
 * These are the pricing plans specific to shippers
 * 
 * IMPORTANT: Update the price IDs (e.g., 'price_shipper_starter_monthly') 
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
      id: 'shipper-starter',
      name: 'Shipper Starter',
      description: 'Perfect for small to medium shippers',
      currency: 'USD',
      badge: 'Most Popular',
      highlighted: true,
      plans: [
        {
          name: 'Shipper Starter Monthly',
          id: 'shipper-starter-monthly',
          paymentType: 'recurring',
          interval: 'month',
          lineItems: [
            {
              id: 'price_shipper_starter_monthly',
              name: 'Base',
              cost: 49.99,
              type: 'flat' as const,
            },
          ],
        },
        {
          name: 'Shipper Starter Yearly',
          id: 'shipper-starter-yearly',
          paymentType: 'recurring',
          interval: 'year',
          lineItems: [
            {
              id: 'price_shipper_starter_yearly',
              name: 'Base',
              cost: 499.99,
              type: 'flat' as const,
            },
          ],
        },
      ],
      features: [
        'Up to 100 vendors',
        'Unlimited rate cards',
        'Basic invoice validation',
        'Email support',
        'Standard analytics dashboard',
        'Export to CSV/Excel',
      ],
    },
    {
      id: 'shipper-professional',
      name: 'Shipper Professional',
      description: 'For growing shipping operations',
      currency: 'USD',
      plans: [
        {
          name: 'Shipper Professional Monthly',
          id: 'shipper-pro-monthly',
          paymentType: 'recurring',
          interval: 'month',
          lineItems: [
            {
              id: 'price_shipper_pro_monthly',
              name: 'Base',
              cost: 99.99,
              type: 'flat',
            },
          ],
        },
        {
          name: 'Shipper Professional Yearly',
          id: 'shipper-pro-yearly',
          paymentType: 'recurring',
          interval: 'year',
          lineItems: [
            {
              id: 'price_shipper_pro_yearly',
              name: 'Base',
              cost: 999.99,
              type: 'flat',
            },
          ],
        },
      ],
      features: [
        'Up to 500 vendors',
        'Unlimited rate cards',
        'Advanced invoice validation with AI',
        'Priority email & chat support',
        'Advanced analytics & reporting',
        'API access',
        'Custom fields & workflows',
        'Bulk operations',
      ],
    },
    {
      id: 'shipper-enterprise',
      name: 'Shipper Enterprise',
      description: 'For large-scale shipping operations',
      currency: 'USD',
      plans: [
        {
          name: 'Shipper Enterprise Monthly',
          id: 'shipper-enterprise-monthly',
          paymentType: 'recurring',
          interval: 'month',
          lineItems: [
            {
              id: 'price_shipper_enterprise_monthly',
              name: 'Base',
              cost: 299.99,
              type: 'flat',
            },
          ],
        },
        {
          name: 'Shipper Enterprise Yearly',
          id: 'shipper-enterprise-yearly',
          paymentType: 'recurring',
          interval: 'year',
          lineItems: [
            {
              id: 'price_shipper_enterprise_yearly',
              name: 'Base',
              cost: 2999.99,
              type: 'flat',
            },
          ],
        },
      ],
      features: [
        'Unlimited vendors',
        'Unlimited rate cards',
        'AI-powered invoice validation',
        'Dedicated account manager',
        'Phone, email & chat support',
        'Custom integrations',
        'Advanced API with webhooks',
        'Custom reporting & dashboards',
        'SLA guarantee',
        'Multi-region support',
      ],
    },
  ],
});