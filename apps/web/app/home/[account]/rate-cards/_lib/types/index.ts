// Re-export everything from the redesigned types
export * from './rate-card-redesigned';

// Additional interface definitions for backwards compatibility
export interface RateCardFilters {
  search?: string;
  status?: string;
  customer?: string;
  carrier_id?: string;
  service_type_id?: string;
  currency_id?: string;
  date_from?: string;
  date_to?: string;
  page?: number;
  page_size?: number;
}

// Location interface
export interface Location {
  location_code: string;
  location_name?: string;
  description?: string;
  country_code?: string;
  port_type?: string;
}

// Currency interface
export interface Currency {
  id?: string;
  currency_code: string;
  currency_name?: string;
  description?: string;
  is_active?: boolean;
}

// Bulk import interfaces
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
  [key: string]: any; // Add index signature for dynamic access
}

export interface BulkImportResult {
  success: boolean;
  imported: number;
  errors: string[];
  error?: string;
}
