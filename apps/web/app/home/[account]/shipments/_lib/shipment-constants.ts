// shipment-constants.ts
// Pure constants — safe for both server and client components.
// NO server-only imports allowed in this file.

/**
 * Number of days ETA is allowed to trail the target delivery date before a
 * shipment flips from "On Time" to "At Risk" in the At Risk column.
 * Hardcoded for now; matches the old shipment_lead_time_config.risk_threshold_days
 * default (see apps/web/supabase/schemas/63-shipment-tracking-core.sql).
 * A future enhancement may make this account-configurable again.
 */
export const AT_RISK_THRESHOLD_DAYS = 7;
