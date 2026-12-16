# Technical Specification

This is the technical specification for the spec detailed in @agent-os/specs/2025-09-02-partner-approval-db-fix/spec.md

> Created: 2025-09-02
> Version: 1.0.0

## Technical Requirements

- **Database Function Update**: Modify the fix_lane_pair_ownership_after_update trigger function to include proper search_path configuration
- **Schema Qualification**: Ensure all table references use explicit public.table_name format for security definer functions  
- **Security Permissions**: Add SECURITY DEFINER and proper search_path = public to match codebase patterns
- **Error Handling**: Maintain existing error handling and transaction safety
- **Backward Compatibility**: Ensure existing partner approval workflows continue functioning without changes
- **Migration Safety**: Use CREATE OR REPLACE to update function without dropping existing triggers

## Root Cause Analysis

The trigger function fix_lane_pair_ownership_after_update fires when rate_cards table is updated during approval submission. The function lacks:
1. SECURITY DEFINER permissions
2. SET search_path = public configuration  
3. Explicit schema qualification for table references

This causes "relation does not exist" errors when the function attempts to access rate_card_lane_pairs and rate_card_charges tables during the ownership fix process.

## Implementation Details

**Current Problem Function:**
```sql
CREATE OR REPLACE FUNCTION public.fix_lane_pair_ownership_after_update()
RETURNS trigger
LANGUAGE plpgsql  -- Missing SECURITY DEFINER and search_path
AS $function$
BEGIN
    UPDATE rate_card_lane_pairs  -- Unqualified table reference
```

**Fixed Function:**
```sql
CREATE OR REPLACE FUNCTION public.fix_lane_pair_ownership_after_update()
RETURNS trigger 
LANGUAGE plpgsql
SECURITY DEFINER                -- Added
SET search_path = public        -- Added  
AS $$
BEGIN
    UPDATE public.rate_card_lane_pairs  -- Qualified table reference
```

## External Dependencies

- Supabase database trigger system
- Existing rate_cards, rate_card_lane_pairs, and rate_card_charges tables
- Partner approval workflow functions
- Database migration system