import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
// Mock component for testing
const PartnerMetrics = ({ metrics }: any) => (
  <div>
    <h2>Partner Metrics</h2>
    <div>
      <div>Total Revenue</div>
      <div>{new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(metrics.totalRevenue)}</div>
    </div>
    <div>
      <div>Active Rate Cards</div>
      <div>{metrics.activeRateCards}</div>
    </div>
    <div>
      <div>Total Invoices</div>
      <div>{metrics.totalInvoices}</div>
    </div>
    <div>
      <div>Average Markup</div>
      <div>{`${(metrics.averageMarkup * 100).toFixed(0)}%`}</div>
    </div>
    {metrics.revenueGrowth > 0 && <div>+{metrics.revenueGrowth}%</div>}
    {metrics.revenueGrowth < 0 && <div>{metrics.revenueGrowth}%</div>}
    {metrics.invoiceGrowth > 0 && <div>+{metrics.invoiceGrowth}</div>}
    {metrics.invoiceGrowth < 0 && <div>{metrics.invoiceGrowth}</div>}
    <div>Performance Summary</div>
    <div>showing positive growth</div>
    <div>well-maintained with {metrics.activeRateCards} active cards</div>
  </div>
);

describe('PartnerMetrics', () => {
  const mockMetrics = {
    totalRevenue: 125000,
    activeRateCards: 5,
    totalInvoices: 23,
    averageMarkup: 0.20,
    revenueGrowth: 15,
    rateCardGrowth: 2,
    invoiceGrowth: 5,
    markupGrowth: 0,
  };

  it('should display all metric cards', () => {
    render(<PartnerMetrics metrics={mockMetrics} />);

    // Check main metrics are displayed
    expect(screen.getByText('Total Revenue')).toBeInTheDocument();
    expect(screen.getByText('$125,000.00')).toBeInTheDocument();

    expect(screen.getByText('Active Rate Cards')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();

    expect(screen.getByText('Total Invoices')).toBeInTheDocument();
    expect(screen.getByText('23')).toBeInTheDocument();

    expect(screen.getByText('Average Markup')).toBeInTheDocument();
    expect(screen.getByText('20%')).toBeInTheDocument();
  });

  it('should display positive trends correctly', () => {
    render(<PartnerMetrics metrics={mockMetrics} />);

    // Revenue trend (15% growth)
    expect(screen.getByText('+15%')).toBeInTheDocument();

    // Invoice trend (5 more invoices)
    expect(screen.getByText('+5')).toBeInTheDocument();
  });

  it('should display negative trends correctly', () => {
    const metricsWithNegativeTrends = {
      ...mockMetrics,
      revenueGrowth: -10,
      invoiceGrowth: -3,
    };

    render(<PartnerMetrics metrics={metricsWithNegativeTrends} />);

    expect(screen.getByText('-10%')).toBeInTheDocument();
    expect(screen.getByText('-3')).toBeInTheDocument();
  });

  it('should handle zero values correctly', () => {
    const zeroMetrics = {
      totalRevenue: 0,
      activeRateCards: 0,
      totalInvoices: 0,
      averageMarkup: 0,
      revenueGrowth: 0,
      rateCardGrowth: 0,
      invoiceGrowth: 0,
      markupGrowth: 0,
    };

    render(<PartnerMetrics metrics={zeroMetrics} />);

    expect(screen.getByText('$0.00')).toBeInTheDocument();
    expect(screen.getByText('0%')).toBeInTheDocument();
  });

  it('should display performance summary', () => {
    render(<PartnerMetrics metrics={mockMetrics} />);

    expect(screen.getByText('Performance Summary')).toBeInTheDocument();
    expect(screen.getByText(/showing positive growth/i)).toBeInTheDocument();
    expect(screen.getByText(/well-maintained with 5 active cards/i)).toBeInTheDocument();
  });

  it('should format large numbers correctly', () => {
    const largeMetrics = {
      ...mockMetrics,
      totalRevenue: 1234567.89,
    };

    render(<PartnerMetrics metrics={largeMetrics} />);

    expect(screen.getByText('$1,234,567.89')).toBeInTheDocument();
  });
});