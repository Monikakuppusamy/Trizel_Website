import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '~/test/utils/render';
import { useRouter } from 'next/navigation';
import { PricingCard } from '../pricing-card';
import { createMockPricingTier } from '~/test/utils/pricing-mock';

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useRouter: vi.fn(),
}));

describe('PricingCard', () => {
  const mockPush = vi.fn();
  
  beforeEach(() => {
    vi.clearAllMocks();
    (useRouter as any).mockReturnValue({
      push: mockPush,
    });
  });

  const defaultTier = createMockPricingTier({
    name: 'Growth Plan',
    description: 'Perfect for growing businesses',
    price_monthly: 149,
    price_yearly: 1499,
    features: [
      'Up to 500 shipments/month',
      'Advanced analytics',
      'Priority support',
      'API access',
    ],
    recommended: true,
    most_popular: true,
    cta_text: 'Start Growing',
  });

  it('should render pricing tier information', () => {
    render(<PricingCard tier={defaultTier as any} />);

    expect(screen.getByText('Growth Plan')).toBeInTheDocument();
    expect(screen.getByText('Perfect for growing businesses')).toBeInTheDocument();
    expect(screen.getByText('$149')).toBeInTheDocument();
    expect(screen.getByText('/month')).toBeInTheDocument();
  });

  it('should display all features', () => {
    render(<PricingCard tier={defaultTier as any} />);

    defaultTier.features.forEach((feature: any) => {
      expect(screen.getByText(feature)).toBeInTheDocument();
    });
  });

  it('should show recommended badge', () => {
    render(<PricingCard tier={defaultTier as any} />);
    
    expect(screen.getByText('Recommended')).toBeInTheDocument();
  });

  it('should show most popular badge', () => {
    render(<PricingCard tier={defaultTier as any} />);
    
    expect(screen.getByText('Most Popular')).toBeInTheDocument();
  });

  it('should handle custom pricing', () => {
    const customTier = createMockPricingTier({
      name: 'Enterprise',
      price_monthly: null as any,
      price_yearly: null as any,
      is_custom: true,
      cta_text: 'Contact Sales',
    });

    render(<PricingCard tier={customTier as any} />);

    expect(screen.getByText('Contact Sales')).toBeInTheDocument();
    expect(screen.queryByText('/month')).not.toBeInTheDocument();
  });

  it('should toggle between monthly and yearly pricing', () => {
    render(<PricingCard tier={defaultTier as any} />);

    // Initially shows monthly
    expect(screen.getByText('$149')).toBeInTheDocument();

    // Click yearly toggle
    const yearlyButton = screen.getByRole('button', { name: /yearly/i });
    fireEvent.click(yearlyButton);

    // Should show yearly price
    expect(screen.getByText('$1,499')).toBeInTheDocument();
    expect(screen.getByText('/year')).toBeInTheDocument();
  });

  it('should show savings for yearly pricing', () => {
    render(<PricingCard tier={defaultTier as any} />);

    const yearlyButton = screen.getByRole('button', { name: /yearly/i });
    fireEvent.click(yearlyButton);

    // Calculate savings: (149 * 12) - 1499 = 289
    expect(screen.getByText(/save \$289/i)).toBeInTheDocument();
  });

  it('should navigate to billing on CTA click for authenticated users', () => {
    render(
      <PricingCard 
        tier={defaultTier} 
        isAuthenticated={true}
        userRole="customer"
      />
    );

    const ctaButton = screen.getByRole('button', { name: 'Start Growing' });
    fireEvent.click(ctaButton);

    expect(mockPush).toHaveBeenCalledWith(
      `/home/billing?plan=${defaultTier.stripe_product_id}`
    );
  });

  it('should navigate to sign up for unauthenticated users', () => {
    render(
      <PricingCard 
        tier={defaultTier} 
        isAuthenticated={false}
      />
    );

    const ctaButton = screen.getByRole('button', { name: 'Start Growing' });
    fireEvent.click(ctaButton);

    expect(mockPush).toHaveBeenCalledWith(
      `/auth/sign-up?plan=${defaultTier.stripe_product_id}`
    );
  });

  it('should disable CTA for custom pricing without link', () => {
    const customTier = createMockPricingTier({
      name: 'Enterprise',
      is_custom: true,
      price_monthly: null as any,
      cta_text: 'Contact Sales',
    });

    render(<PricingCard tier={customTier as any} />);

    const ctaButton = screen.getByRole('button', { name: 'Contact Sales' });
    expect(ctaButton).toBeDisabled();
  });

  it('should apply variant styles', () => {
    const popularTier = createMockPricingTier({
      variant: 'popular',
      most_popular: true,
    });

    const { container } = render(<PricingCard tier={popularTier as any} />);
    
    const card = container.querySelector('[data-test="pricing-card"]');
    expect(card).toHaveClass('border-primary');
  });

  it('should not show pricing toggle for custom tiers', () => {
    const customTier = createMockPricingTier({
      is_custom: true,
      price_monthly: null as any,
      price_yearly: null as any,
    });

    render(<PricingCard tier={customTier as any} />);

    expect(screen.queryByRole('button', { name: /monthly/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /yearly/i })).not.toBeInTheDocument();
  });
});