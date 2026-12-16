export function calculateAnnualDiscount(monthlyPrice: number, yearlyPrice: number): number {
  if (monthlyPrice <= 0) return 0;
  const fullYearPrice = monthlyPrice * 12;
  const discount = ((fullYearPrice - yearlyPrice) / fullYearPrice) * 100;
  return Math.round(discount);
}

export function filterPricingByRole(
  tiers: Array<{ target_roles: string[]; is_active: boolean }>,
  role: string
): Array<{ target_roles: string[]; is_active: boolean }> {
  return tiers.filter(tier => 
    tier.is_active && tier.target_roles.includes(role)
  );
}

export function formatPricingDisplay(
  price: number | null,
  currency: string = 'USD'
): string {
  if (price === null || price === undefined) {
    return 'Contact Sales';
  }
  
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(price);
}

export function sortPricingTiers(
  tiers: Array<{ sort_order: number; price_monthly: number | null }>
): Array<{ sort_order: number; price_monthly: number | null }> {
  return [...tiers].sort((a, b) => {
    // First sort by sort_order
    if (a.sort_order !== b.sort_order) {
      return a.sort_order - b.sort_order;
    }
    // Then by price (nulls last)
    if (a.price_monthly === null) return 1;
    if (b.price_monthly === null) return -1;
    return a.price_monthly - b.price_monthly;
  });
}