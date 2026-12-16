/**
 * Tests for Voyage and Route Information Components
 *
 * Task Group 5 - Test Suite
 * Tests voyage details display and route timeline components
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VoyageDetailsCard } from '../voyage-details-card';
import { RouteTimelineCard } from '../route-timeline-card';
import type { VoyageDetails, RouteInformation } from '../../../_lib/schemas/enhanced-extracted-data.schema';

describe('VoyageDetailsCard', () => {
  it('should render with complete voyage details for sea freight', () => {
    const voyageDetails: VoyageDetails = {
      vessel_name: 'MSC MEDITERRANEAN',
      voyage_number: 'V123ABC',
      hbl: 'HBL-987654',
      mbl: 'MBL-123456',
      hawb: null,
      mawb: null,
    };

    render(<VoyageDetailsCard voyageDetails={voyageDetails} />);

    expect(screen.getByText('Voyage Details')).toBeInTheDocument();
    expect(screen.getByText('MSC MEDITERRANEAN')).toBeInTheDocument();
    expect(screen.getByText('V123ABC')).toBeInTheDocument();
    expect(screen.getByText('HBL-987654')).toBeInTheDocument();
    expect(screen.getByText('MBL-123456')).toBeInTheDocument();
  });

  it('should render with complete voyage details for air freight', () => {
    const voyageDetails: VoyageDetails = {
      vessel_name: 'Flight QF123',
      voyage_number: 'QF123-2025',
      hawb: 'HAWB-456789',
      mawb: 'MAWB-789012',
      hbl: null,
      mbl: null,
    };

    render(<VoyageDetailsCard voyageDetails={voyageDetails} />);

    expect(screen.getByText('Flight QF123')).toBeInTheDocument();
    expect(screen.getByText('QF123-2025')).toBeInTheDocument();
    expect(screen.getByText('HAWB-456789')).toBeInTheDocument();
    expect(screen.getByText('MAWB-789012')).toBeInTheDocument();
  });

  it('should handle null/missing voyage details gracefully', () => {
    render(<VoyageDetailsCard voyageDetails={null} />);

    // Should not crash and should show appropriate fallback
    expect(screen.queryByText('Voyage Details')).not.toBeInTheDocument();
  });

  it('should display N/A for partial voyage data', () => {
    const partialVoyage: VoyageDetails = {
      vessel_name: 'MSC PACIFIC',
      voyage_number: null,
      hawb: null,
      mawb: null,
      hbl: null,
      mbl: null,
    };

    render(<VoyageDetailsCard voyageDetails={partialVoyage} />);

    expect(screen.getByText('MSC PACIFIC')).toBeInTheDocument();
    // N/A should appear for missing fields
    const naElements = screen.getAllByText('N/A');
    expect(naElements.length).toBeGreaterThan(0);
  });
});

describe('RouteTimelineCard', () => {
  it('should render complete route information with dates', () => {
    const routeInfo: RouteInformation = {
      origin_port: 'Sydney',
      origin_location_code: 'AUSYD',
      destination_port: 'Los Angeles',
      destination_location_code: 'USLAX',
      departure_date: '2025-11-15',
      arrival_date: '2025-11-29',
      service_scope: 'PORT_TO_PORT',
    };

    render(<RouteTimelineCard routeInfo={routeInfo} />);

    expect(screen.getByText('Route Timeline')).toBeInTheDocument();
    expect(screen.getByText('Sydney')).toBeInTheDocument();
    expect(screen.getByText('AUSYD')).toBeInTheDocument();
    expect(screen.getByText('Los Angeles')).toBeInTheDocument();
    expect(screen.getByText('USLAX')).toBeInTheDocument();
    expect(screen.getByText('PORT_TO_PORT')).toBeInTheDocument();
  });

  it('should render door-to-door service scope correctly', () => {
    const routeInfo: RouteInformation = {
      origin_port: 'Melbourne',
      origin_location_code: 'AUMEL',
      destination_port: 'Singapore',
      destination_location_code: 'SGSIN',
      departure_date: '2025-11-20',
      arrival_date: '2025-11-25',
      service_scope: 'DOOR_TO_DOOR',
    };

    render(<RouteTimelineCard routeInfo={routeInfo} />);

    expect(screen.getByText('DOOR_TO_DOOR')).toBeInTheDocument();
    expect(screen.getByText('Melbourne')).toBeInTheDocument();
    expect(screen.getByText('Singapore')).toBeInTheDocument();
  });

  it('should handle null route information gracefully', () => {
    render(<RouteTimelineCard routeInfo={null} />);

    // Should not crash and should show appropriate fallback
    expect(screen.queryByText('Route Timeline')).not.toBeInTheDocument();
  });

  it('should display formatted dates correctly', () => {
    const routeInfo: RouteInformation = {
      origin_port: 'Brisbane',
      origin_location_code: 'AUBNE',
      destination_port: 'Auckland',
      destination_location_code: 'NZAKL',
      departure_date: '2025-12-01',
      arrival_date: '2025-12-05',
      service_scope: 'PORT_TO_PORT',
    };

    render(<RouteTimelineCard routeInfo={routeInfo} />);

    // Check that dates are formatted (exact format depends on formatDate utility)
    expect(screen.getByText(/Dec|12|2025/)).toBeInTheDocument();
  });
});
