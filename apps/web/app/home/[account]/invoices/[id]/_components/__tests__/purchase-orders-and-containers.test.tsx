/**
 * Tests for Purchase Orders and Container Details Components
 * Task Group 6.1: 2-8 focused tests for PO/container components
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import userEvent from '@testing-library/user-event';

import { PurchaseOrdersList } from '../purchase-orders-list';
import { ContainerDetailsGrid } from '../container-details-grid';

describe('PurchaseOrdersList Component', () => {
  it('should render multiple purchase order badges', () => {
    const poNumbers = ['PO-123456', 'PO-789012', 'PO-345678'];

    render(<PurchaseOrdersList poNumbers={poNumbers} />);

    // Check all PO numbers are displayed
    expect(screen.getByText('PO-123456')).toBeInTheDocument();
    expect(screen.getByText('PO-789012')).toBeInTheDocument();
    expect(screen.getByText('PO-345678')).toBeInTheDocument();

    // Check header shows count
    expect(screen.getByText(/3 Purchase Orders/i)).toBeInTheDocument();
  });

  it('should display empty state when no PO numbers provided', () => {
    render(<PurchaseOrdersList poNumbers={[]} />);

    expect(screen.getByText(/No purchase order numbers found/i)).toBeInTheDocument();
  });

  it('should copy PO number to clipboard when badge is clicked', async () => {
    const user = userEvent.setup();
    const poNumbers = ['PO-123456'];

    // Mock clipboard API
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn(() => Promise.resolve()),
      },
    });

    render(<PurchaseOrdersList poNumbers={poNumbers} />);

    const badge = screen.getByText('PO-123456');
    await user.click(badge);

    // Verify clipboard was called
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('PO-123456');
  });

  it('should handle null/undefined poNumbers gracefully', () => {
    // Should not throw error
    const { container } = render(<PurchaseOrdersList poNumbers={undefined as any} />);

    expect(container).toBeInTheDocument();
    expect(screen.getByText(/No purchase order numbers found/i)).toBeInTheDocument();
  });
});

describe('ContainerDetailsGrid Component', () => {
  const mockContainers = [
    {
      container_number: 'ABCU1234567',
      seal_number: 'SEAL001',
      container_type: '40HC',
      container_size: '40',
    },
    {
      container_number: 'MSCU7654321',
      seal_number: 'SEAL002',
      container_type: '20ft',
      container_size: '20',
    },
  ];

  it('should render container details in grid format', () => {
    render(<ContainerDetailsGrid containers={mockContainers} />);

    // Check headers
    expect(screen.getByText(/Container Number/i)).toBeInTheDocument();
    expect(screen.getByText(/Seal Number/i)).toBeInTheDocument();
    expect(screen.getByText(/Type\/Size/i)).toBeInTheDocument();

    // Check container data
    expect(screen.getByText('ABCU1234567')).toBeInTheDocument();
    expect(screen.getByText('SEAL001')).toBeInTheDocument();
    expect(screen.getByText('40HC')).toBeInTheDocument();

    expect(screen.getByText('MSCU7654321')).toBeInTheDocument();
    expect(screen.getByText('SEAL002')).toBeInTheDocument();
    expect(screen.getByText('20ft')).toBeInTheDocument();
  });

  it('should display container count badge in header', () => {
    render(<ContainerDetailsGrid containers={mockContainers} />);

    // Should show count of 2 containers
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('should display empty state when no containers provided', () => {
    render(<ContainerDetailsGrid containers={[]} />);

    expect(screen.getByText(/No container details found/i)).toBeInTheDocument();
  });

  it('should handle partial container data gracefully', () => {
    const partialContainers = [
      {
        container_number: 'ABCU1234567',
        seal_number: null,
        container_type: null,
        container_size: '40',
      },
    ];

    render(<ContainerDetailsGrid containers={partialContainers} />);

    // Should show container number
    expect(screen.getByText('ABCU1234567')).toBeInTheDocument();

    // Should show N/A for null fields
    const naTexts = screen.getAllByText('N/A');
    expect(naTexts.length).toBeGreaterThan(0);
  });
});
