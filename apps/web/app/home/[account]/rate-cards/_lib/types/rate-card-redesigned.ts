// =====================================================
// TYPESCRIPT INTERFACES FOR REDESIGNED RATE CARD SCHEMA
// Update existing type definitions to match new structure
// =====================================================

// Core enums matching database types
export type ServiceScope = 'DOOR_TO_DOOR' | 'DOOR_TO_PORT' | 'PORT_TO_PORT' | 'PORT_TO_DOOR';
export type ChargeSegment = 'ORG' | 'PTP' | 'DEST' | 'MGMT';

// Rate Card main entity
export interface RateCard {
  id: string;
  account_id: string;
  rate_card_id: string;
  rate_card_name?: string;
  carrier_id?: string;
  transport_mode_id?: string; // Added for form prepopulation
  effective_from?: Date;
  effective_to?: Date;
  base_currency?: string;
  is_active: boolean;
  comments?: string;
  created_at: Date;
  updated_at: Date;
  created_by?: string;
  updated_by?: string;
  
  // Additional fields for vendor and approval
  vendor_account_id?: string;
  vendor_relationship_id?: string;
  approval_status?: string;
  approved_at?: string;
  last_modified?: string;

  // Relationships
  carrier?: Carrier;
  transport_mode?: TransportMode;
  lane_pairs?: RateCardLanePair[];
  customer?: {
    id: string;
    name: string;
    slug: string;
  };
  vendor_relationship?: {
    id: string;
    vendor_name: string;
    vendor_code?: string;
    shipper_account?: {
      id: string;
      name: string;
    };
  };
}

// Rate Card Lane Pair with service scope logic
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
  container_type_id?: string;
  container_size_id?: string;
  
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
  created_at: Date;
  updated_at: Date;
  created_by?: string;
  updated_by?: string;
  
  // Lane validity fields
  lane_valid_from?: string;
  lane_valid_to?: string;
  incoterms_id?: string;

  // Relationships
  rate_card?: RateCard;
  carrier?: Carrier;
  service_type?: ServiceType;
  transport_mode?: TransportMode;
  container_type?: ContainerType;
  container_size?: ContainerSize;
  charges?: RateCardCharge[];
  summary?: RateCardSummary;
}

// Individual charges linked to lane pairs
export interface RateCardCharge {
  id: string;
  account_id: string;
  lane_pair_id: string;
  
  // Charge details
  charge_code_id?: string;
  charge_name: string;
  charge_description?: string;
  
  // Pricing
  charge_amount: number;
  charge_currency: string;
  unit_of_measurement_id?: string;
  
  // Classification
  charge_segment: ChargeSegment;
  
  // Currency conversion
  exchange_rate_to_base?: number;
  base_currency_amount?: number;
  
  // Conditional application
  minimum_charge?: number;
  maximum_charge?: number;
  apply_per_container?: boolean;
  
  // Status and ordering
  is_active: boolean;
  is_mandatory?: boolean;
  sort_order?: number;
  
  created_at: Date;
  updated_at: Date;
  created_by?: string;
  updated_by?: string;

  // Relationships
  lane_pair?: RateCardLanePair;
  charge_code?: ChargeCode;
  unit_of_measurement?: UnitOfMeasurement;
}

// Pre-calculated summaries for performance
export interface RateCardSummary {
  id: string;
  account_id: string;
  lane_pair_id: string;
  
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
  last_calculated: Date;
  created_at: Date;
  updated_at: Date;

  // Relationships
  lane_pair?: RateCardLanePair;
}

// Form data interfaces for creating/editing
export interface RateCardFormData {
  rate_card_id: string;
  rate_card_name: string;
  transport_mode_id: string; // Made required
  effective_from: Date;
  effective_to?: Date;
  base_currency: string;
  comments?: string;
  vendor_relationship_id?: string; // For vendor assignments
  lane_pairs: RateCardLanePairFormData[];
}

export interface RateCardLanePairFormData {
  service_scope: ServiceScope;
  origin_location_code?: string;
  port_of_loading_code: string;
  port_of_discharge_code: string;
  delivery_location_code?: string;
  carrier_id?: string;
  service_type_id?: string;
  transport_mode_id?: string;
  container_type_id: string;
  container_size_id: string;
  effective_from: Date;
  effective_to?: Date;
  transit_time_days?: number;
  frequency?: string;
  demurrage_origin_days?: number;
  detention_origin_days?: number;
  demurrage_destination_days?: number;
  detention_destination_days?: number;
  notes?: string;
  charges: RateCardChargeFormData[];
}

export interface RateCardChargeFormData {
  id?: string; // Temporary ID for form management
  charge_code_id?: string;
  charge_name: string;
  charge_description?: string;
  charge_amount: number;
  charge_currency: string;
  unit_of_measurement_id?: string;
  charge_segment: ChargeSegment;
  exchange_rate_to_base?: number;
  minimum_charge?: number | null;
  maximum_charge?: number | null;
  apply_per_container?: boolean;
  is_mandatory?: boolean;
  sort_order?: number;
}

// Validation interfaces
export interface ServiceScopeValidation {
  scope: ServiceScope;
  requiredFields: string[];
  disabledFields: string[];
  description: string;
}

export interface RateCardValidationResult {
  isValid: boolean;
  errors: RateCardValidationError[];
}

export interface RateCardValidationError {
  field: string;
  message: string;
  type: 'required' | 'invalid' | 'conflict';
}

// API response interfaces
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
      summary: RateCardSummary;
    })[];
  };
}

// Service scope configuration
export const SERVICE_SCOPE_CONFIG: Record<ServiceScope, ServiceScopeValidation> = {
  DOOR_TO_DOOR: {
    scope: 'DOOR_TO_DOOR',
    requiredFields: ['origin_location_code', 'port_of_loading_code', 'port_of_discharge_code', 'delivery_location_code'],
    disabledFields: [],
    description: 'Complete door-to-door service including pickup and delivery'
  },
  DOOR_TO_PORT: {
    scope: 'DOOR_TO_PORT',
    requiredFields: ['origin_location_code', 'port_of_loading_code', 'port_of_discharge_code'],
    disabledFields: ['delivery_location_code'],
    description: 'Pickup from origin to destination port'
  },
  PORT_TO_PORT: {
    scope: 'PORT_TO_PORT',
    requiredFields: ['port_of_loading_code', 'port_of_discharge_code'],
    disabledFields: ['origin_location_code', 'delivery_location_code'],
    description: 'Port-to-port ocean freight only'
  },
  PORT_TO_DOOR: {
    scope: 'PORT_TO_DOOR',
    requiredFields: ['port_of_loading_code', 'port_of_discharge_code', 'delivery_location_code'],
    disabledFields: ['origin_location_code'],
    description: 'Port pickup to final delivery'
  }
};

// Charge segment configuration
export const CHARGE_SEGMENT_CONFIG: Record<ChargeSegment, { name: string; description: string; color: string }> = {
  ORG: {
    name: 'Origin',
    description: 'Origin-related charges (pickup, export formalities)',
    color: 'blue'
  },
  PTP: {
    name: 'Port-to-Port',
    description: 'Main transportation charges (ocean freight, fuel)',
    color: 'green'
  },
  DEST: {
    name: 'Destination',
    description: 'Destination charges (delivery, import formalities)',
    color: 'orange'
  },
  MGMT: {
    name: 'Management',
    description: 'Management and administrative fees',
    color: 'purple'
  }
};

// Utility functions for validation
export const validateServiceScope = (data: RateCardLanePairFormData): RateCardValidationResult => {
  const config = SERVICE_SCOPE_CONFIG[data.service_scope];
  const errors: RateCardValidationError[] = [];

  // Check required fields
  config.requiredFields.forEach(field => {
    if (!data[field as keyof RateCardLanePairFormData]) {
      errors.push({
        field,
        message: `${field} is required for ${data.service_scope} service scope`,
        type: 'required'
      });
    }
  });

  // Check disabled fields
  config.disabledFields.forEach(field => {
    if (data[field as keyof RateCardLanePairFormData]) {
      errors.push({
        field,
        message: `${field} should not be specified for ${data.service_scope} service scope`,
        type: 'invalid'
      });
    }
  });

  return {
    isValid: errors.length === 0,
    errors
  };
};

export const getEnabledFields = (serviceScope: ServiceScope): { enabled: string[]; disabled: string[] } => {
  const config = SERVICE_SCOPE_CONFIG[serviceScope];
  const allLocationFields = ['origin_location_code', 'port_of_loading_code', 'port_of_discharge_code', 'delivery_location_code'];
  
  return {
    enabled: allLocationFields.filter(field => !config.disabledFields.includes(field)),
    disabled: config.disabledFields
  };
};

// Helper function for creating new lane pair version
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

// Reference types (assumed to exist from other parts of the system)
export interface Carrier {
  id: string;
  carrier_name: string;
  carrier_code?: string;
  description?: string;
}

export interface ServiceType {
  id: string;
  service_type: string;
  description?: string;
}

export interface TransportMode {
  id: string;
  transport_mode: string;
  description?: string;
}

export interface ContainerType {
  id: string;
  container_type: string;
  description?: string;
}

export interface ContainerSize {
  id: string;
  container_size: string;
  description?: string;
}

export interface ChargeCode {
  id: string;
  charge_code: number;
  charge_name: string;
  charge_display_name?: string;
  description?: string;
  segment: ChargeSegment;
}

export interface UnitOfMeasurement {
  id: string;
  unit_of_measurement: string;
  description?: string;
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


