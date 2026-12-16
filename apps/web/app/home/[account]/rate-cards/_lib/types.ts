// Database types for Rate Card Management System - REDESIGNED STRUCTURE
// Based on the redesigned database schema with proper service scope logic

export interface Carrier {
  id: string;
  carrier_code: string;
  carrier_name: string;
  description?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * TRZ-524 · the carrier fields the rate-card pickers and filters show. The lists read only these columns, so the
 * audit and review columns of `carriers` are not sent to the browser.
 */
export type PickerCarrier = Pick<Carrier, 'id' | 'carrier_code' | 'carrier_name' | 'description'>;

export interface ServiceType {
  id: string;
  service_type: string;
  description?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Currency {
  id: string;
  currency_code: string;
  description: string;
  is_active: boolean;
}

export interface ContainerType {
  id: string;
  container_type: string;
  description?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ContainerSize {
  id: string;
  container_size: string;
  description?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ChargeCode {
  id: string;
  charge_code: number;
  charge_name: string;
  segment: 'ORG' | 'PTP' | 'DEST' | 'MGMT';
  description?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface Location {
  id: string;
  location_code: string;
  description: string;
  country_id: string;
  location_type: 'PORT' | 'AIRPORT' | 'RAIL' | 'CITY' | 'BORDER' | 'DEPOT' | 'WAREHOUSE' | 'FACTORY';
  city_name?: string;
  state_province?: string;
  latitude?: number;
  longitude?: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Incoterm {
  id: string;
  incoterm_code: string;
  description: string | null;
  last_modified: string;
}

// Core enums and types
export type ServiceScope = 'DOOR_TO_DOOR' | 'DOOR_TO_PORT' | 'PORT_TO_PORT' | 'PORT_TO_DOOR';
export type ChargeSegment = 'ORG' | 'PTP' | 'DEST' | 'MGMT';

// Rate Card main entity - simplified to focus on card-level metadata
export interface RateCard {
  id: string;
  account_id: string;
  rate_card_id: string;
  rate_card_name?: string;
  effective_from?: Date;
  effective_to?: Date;
  base_currency?: string;
  is_active: boolean;
  comments?: string;
  created_at: string;
  updated_at: string;
  created_by?: string;
  updated_by?: string;
  
  // Vendor/LSP fields
  vendor_account_id?: string;
  vendor_relationship_id?: string;
  vendor_name?: string;
  vendor_relationship?: {
    id: string;
    vendor_name: string;
    vendor_code?: string;
    vendor_account_id?: string;
    shipper_account_id?: string;
    vendor_account?: {
      id: string;
      name: string;
      picture_url?: string;
    };
  };
  
  // Account data
  accounts?: {
    id: string;
    name: string;
    slug: string;
    picture_url?: string;
  };
  
  // Vendor account (for LSP-created cards)
  vendor_account?: {
    id: string;
    name: string;
    slug: string;
    picture_url?: string;
  };
  
  // Customer assignments
  customer?: Array<{
    customer_account?: {
      id: string;
      name: string;
      slug: string;
      picture_url?: string;
    };
  }>;
  
  // Joined data
  lane_pairs?: RateCardLanePair[];
  lane_pairs_count?: number;
  transport_mode?: { id: string; transport_mode: string; description?: string | null };
}

// Lane Pairs with service scope logic and container info
export interface RateCardLanePair {
  id: string;
  account_id: string;
  rate_card_id: string;
  service_scope: ServiceScope;
  
  // Location fields - conditional based on service_scope
  origin_location_code?: string;
  port_of_loading_code: string;
  port_of_discharge_code: string;
  delivery_location_code?: string;
  
  // Transport and service details
  carrier_id?: string;
  service_type_id?: string;
  transport_mode_id?: string;
  
  // Container details (static per lane pair)
  container_type_id: string;
  container_size_id: string;
  
  // Effective dating for versioning
  effective_from: Date;
  effective_to?: Date;
  
  // Operational details
  transit_time_days?: number;
  cutoff_time?: string;
  frequency?: string;
  
  // Demurrage and detention
  demurrage_origin_days?: number;
  detention_origin_days?: number;
  demurrage_destination_days?: number;
  detention_destination_days?: number;
  
  // Status and metadata
  is_active: boolean;
  notes?: string;
  created_at: string;
  updated_at: string;
  created_by?: string;
  updated_by?: string;

  // Incoterms
  incoterms_id?: string | null;
  incoterm?: Incoterm;

  // Joined location data
  origin_location?: Location;
  port_of_loading?: Location;
  port_of_discharge?: Location;
  delivery_location?: Location;
  carrier?: Carrier;
  service_type?: ServiceType;
  transport_mode?: { id: string; transport_mode: string; description?: string | null };
  container_type?: ContainerType;
  container_size?: ContainerSize;
  charges?: RateCardCharge[];
  summary?: RateCardSummary;
}

// Individual charges linked to specific lane pairs
export interface RateCardCharge {
  id: string;
  account_id: string;
  lane_pair_id: string; // MANDATORY - all charges belong to a lane pair
  
  // Charge details
  charge_code_id?: string;
  charge_name: string; // Always populated - from charge_codes for standard, custom for "Other"
  charge_description?: string; // Additional notes/description
  
  // Pricing
  charge_amount: number;
  charge_currency: string;
  unit_of_measurement_id?: string;
  uom?: string; // Unit of measurement text (e.g., 'per container', 'per kg')
  
  // Classification
  charge_segment: ChargeSegment;
  
  // Currency conversion
  exchange_rate_to_base?: number;
  base_currency_amount?: number;
  /** Set by the detail page when base_currency_amount was filled at today's rate, not stored (fillMissingBaseCurrencyAmounts). */
  base_currency_amount_is_today_rate?: boolean;
  
  // Conditional application
  minimum_charge?: number;
  maximum_charge?: number;
  apply_per_container?: boolean;
  
  // Status and ordering
  is_active: boolean;
  is_mandatory?: boolean;
  sort_order?: number;
  
  created_at: string;
  updated_at: string;
  created_by?: string;
  updated_by?: string;

  // Joined data
  lane_pair?: RateCardLanePair;
  charge_code?: ChargeCode;
}

// Pre-calculated summaries for performance
export interface RateCardSummary {
  id: string;
  account_id: string;
  lane_pair_id: string; // Each summary is for a specific lane pair
  
  // Segment totals
  origin_charges_total: number;
  ptp_charges_total: number;
  destination_charges_total: number;
  management_charges_total: number;
  
  // Grand total
  grand_total_amount: number;
  base_currency: string;
  
  // Metadata
  total_charges_count: number;
  last_calculated: string;
  created_at: string;
  updated_at: string;

  // Relationships
  lane_pair?: RateCardLanePair;
}

// Service scope configuration and validation
export interface ServiceScopeValidation {
  scope: ServiceScope;
  requiredFields: string[];
  disabledFields: string[];
  description: string;
}

export const SERVICE_SCOPE_CONFIG: Record<ServiceScope, ServiceScopeValidation> = {
  DOOR_TO_DOOR: {
    scope: 'DOOR_TO_DOOR',
    requiredFields: ['origin_location_code', 'port_of_loading_code', 'port_of_discharge_code', 'delivery_location_code'],
    disabledFields: [],
    description: 'Complete service from origin door to destination door'
  },
  DOOR_TO_PORT: {
    scope: 'DOOR_TO_PORT',
    requiredFields: ['origin_location_code', 'port_of_loading_code', 'port_of_discharge_code'],
    disabledFields: ['delivery_location_code'],
    description: 'Service from origin door to port of discharge'
  },
  PORT_TO_PORT: {
    scope: 'PORT_TO_PORT',
    requiredFields: ['port_of_loading_code', 'port_of_discharge_code'],
    disabledFields: ['origin_location_code', 'delivery_location_code'],
    description: 'Service between port of loading and port of discharge'
  },
  PORT_TO_DOOR: {
    scope: 'PORT_TO_DOOR',
    requiredFields: ['port_of_loading_code', 'port_of_discharge_code', 'delivery_location_code'],
    disabledFields: ['origin_location_code'],
    description: 'Service from port of loading to destination door'
  }
};

// Form data interfaces
export interface RateCardFormData {
  rate_card_id: string;
  rate_card_name: string;
  transport_mode_id: string;
  carrier_id?: string;
  base_currency: string;
  comments?: string;
  vendor_relationship_id?: string;
  agreement_type?: 'spot_rate' | 'contract' | 'tender' | 'master_agreement';
  lane_pairs: RateCardLanePairFormData[];
}

export interface RateCardLanePairFormData {
  id?: string;
  service_scope: ServiceScope;
  origin_location_code?: string;
  port_of_loading_code: string;
  port_of_discharge_code: string;
  delivery_location_code?: string;
  carrier_id?: string;
  selected_carrier_ids?: string[]; // For multi-carrier selection
  service_type_id?: string;
  transport_mode_id?: string;
  container_type_id: string;
  container_size_id: string;
  effective_from: Date;
  effective_to?: Date;
  lane_valid_from?: Date;
  lane_valid_to?: Date;
  transit_time_days?: number;
  frequency?: string;
  demurrage_origin_days?: number;
  detention_origin_days?: number;
  demurrage_destination_days?: number;
  detention_destination_days?: number;
  notes?: string;
  charges: RateCardChargeFormData[];
  incoterms_id?: string;
}

export interface RateCardChargeFormData {
  id?: string;
  charge_code_id?: string;
  charge_name: string; // Always saved to DB - standard or custom name
  charge_description?: string; // Additional description/notes
  charge_amount: number;
  charge_currency: string;
  unit_of_measurement_id?: string;
  uom?: string; // Unit of measurement text
  charge_segment: ChargeSegment;
  exchange_rate_to_base?: number;
  minimum_charge?: number;
  maximum_charge?: number;
  apply_per_container?: boolean;
  is_mandatory?: boolean;
  sort_order?: number;
  // PCT applies-to: Trizel charge code UUIDs this percentage charge
  // is based on. Only populated when uom === 'PCT'.
  base_charge_code_ids?: string[] | null;
  // Charge template fields
  charge_code?: string;
  charge_template_id?: string;
  original_template_id?: string;
  is_template_linked?: boolean;
  template_snapshot?: {
    template_name?: string;
    template_id?: string;
    charge_code_id?: string;
    charge_code?: number;
    charge_name?: string;
    amount?: number;
    currency?: string;
    uom?: string;
    applied_at?: string;
    match_score?: number;
    match_details?: {
      origin?: boolean;
      pol?: boolean;
      pod?: boolean;
      destination?: boolean;
      container?: boolean;
    };
  };
}

// Validation interfaces
export interface RateCardValidationResult {
  isValid: boolean;
  errors: RateCardValidationError[];
}

export interface RateCardValidationError {
  field: string;
  message: string;
  type: 'required' | 'invalid' | 'conflict';
}

// Helper functions for service scope validation
export const validateServiceScope = (data: RateCardLanePairFormData): RateCardValidationResult => {
  const config = SERVICE_SCOPE_CONFIG[data.service_scope];
  const errors: RateCardValidationError[] = [];

  // Check required fields
  config.requiredFields.forEach(field => {
    const value = (data as any)[field];
    if (!value || (typeof value === 'string' && value.trim() === '')) {
      errors.push({
        field,
        message: `${field.replace('_', ' ')} is required for ${config.scope}`,
        type: 'required'
      });
    }
  });

  // Check that disabled fields are not set
  config.disabledFields.forEach(field => {
    const value = (data as any)[field];
    if (value && typeof value === 'string' && value.trim() !== '') {
      errors.push({
        field,
        message: `${field.replace('_', ' ')} should not be set for ${config.scope}`,
        type: 'invalid'
      });
    }
  });

  return {
    isValid: errors.length === 0,
    errors
  };
};

export function getEnabledFields(serviceScope: ServiceScope): string[] {
  switch (serviceScope) {
    case 'DOOR_TO_DOOR':
      return [
        'origin_location_code',
        'port_of_loading_code',
        'port_of_discharge_code',
        'delivery_location_code',
      ];
    case 'DOOR_TO_PORT':
      return [
        'origin_location_code',
        'port_of_loading_code',
        'port_of_discharge_code',
      ];
    case 'PORT_TO_DOOR':
      return [
        'port_of_loading_code',
        'port_of_discharge_code',
        'delivery_location_code',
      ];
    case 'PORT_TO_PORT':
      return [
        'port_of_loading_code',
        'port_of_discharge_code',
      ];
    default:
      return [];
  }
}

// Versioning interfaces
export interface CreateLanePairVersionRequest {
  original_lane_pair_id: string;
  new_effective_from: Date;
  new_effective_to?: Date;
}

export interface CreateLanePairVersionResponse {
  new_lane_pair_id: string;
  original_effective_to: Date;
  success: boolean;
}

// API response types
export interface RateCardListResponse {
  rate_cards: RateCard[];
  total_count: number;
  page: number;
  page_size: number;
}

export interface RateCardDetailResponse {
  rate_card: RateCard & {
    lane_pairs: (RateCardLanePair & {
      charges: RateCardCharge[];
      summary?: RateCardSummary;
    })[];
  };
}

// Statistics types
export interface RateCardStats {
  total_cards: number;
  active_cards: number;
  pending_cards: number;
  expired_cards: number;
  total_value: number;
  currency: string;
}

// Filter and search types
export interface RateCardFilters {
  carrier_id?: string;
  service_type_id?: string;
  currency_id?: string;
  status?: 'active' | 'pending' | 'expired' | 'draft';
  search?: string;
  page?: number;
  page_size?: number;
}

// Legacy compatibility - remove after migration
export type RateCardChargeMapping = RateCardCharge;
export type RateCardChargeMappingFormData = RateCardChargeFormData;

// Types for Bulk Import functionality
export interface BulkImportRow {
  rate_card_name: string;
  carrier_name: string;
  service_type: string;
  currency: string;
  origin_location: string;
  port_of_loading: string;
  port_of_discharge: string;
  delivery_location: string;
  charge_code: string;
  charge_name: string;
  amount: number;
  segment: string;
  transit_time_days?: number;
  description?: string;
}

export interface BulkImportResult {
  success: boolean;
  imported: number;
  errors: string[];
  error?: string;
} 