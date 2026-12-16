export interface PricingTier {
  id: string;
  name: string;
  description: string;
  price_monthly: number;
  price_yearly: number;
  features: string[];
  is_custom: boolean;
  is_active: boolean;
  sort_order: number;
  recommended: boolean;
  most_popular: boolean;
  target_roles: string[];
  cta_text: string;
  variant: string;
  stripe_product_id: string;
  stripe_price_id_monthly: string;
  stripe_price_id_yearly: string;
  created_at: string;
  updated_at: string;
  [key: string]: any;
}

export function createMockPricingTier(
  overrides?: Partial<PricingTier>,
): PricingTier {
  return {
    id: 'test-pricing-tier-id',
    name: 'Test Tier',
    description: 'Test pricing tier',
    price_monthly: 99,
    price_yearly: 999,
    features: ['Feature 1', 'Feature 2', 'Feature 3'],
    is_custom: false,
    is_active: true,
    sort_order: 1,
    recommended: false,
    most_popular: false,
    target_roles: ['customer'],
    cta_text: 'Get Started',
    variant: 'default',
    stripe_product_id: 'prod_test123',
    stripe_price_id_monthly: 'price_test_monthly',
    stripe_price_id_yearly: 'price_test_yearly',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

export function createMockEnterpriseTier(
  overrides?: Partial<PricingTier>,
): PricingTier {
  return createMockPricingTier({
    name: 'Enterprise',
    description: 'Custom enterprise solution',
    is_custom: true,
    target_roles: ['shipper', 'lsp'],
    cta_text: 'Contact Sales',
    variant: 'custom',
    ...overrides,
  });
}