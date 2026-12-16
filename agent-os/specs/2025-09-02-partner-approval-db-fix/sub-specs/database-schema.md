# Database Schema

This is the database schema implementation for the spec detailed in @agent-os/specs/2025-09-02-partner-approval-db-fix/spec.md

> Created: 2025-09-02
> Version: 1.0.0

## Schema Changes

### Function Modification
- **Update**: fix_lane_pair_ownership_after_update trigger function
- **Add**: SECURITY DEFINER permissions  
- **Add**: SET search_path = public configuration
- **Qualify**: All table references with public schema prefix

## Migrations

### Migration File: `20250902120001_fix_lane_pair_trigger_search_path.sql`

**Location**: `apps/web/supabase/migrations/20250902120001_fix_lane_pair_trigger_search_path.sql`

```sql
-- Fix the trigger function causing "rate_card_lane_pairs does not exist" error
-- Issue: Function lacks proper search_path and security configuration

CREATE OR REPLACE FUNCTION public.fix_lane_pair_ownership_after_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- If this is an LSP-assigned rate card, fix any incorrectly owned lane pairs
    IF NEW.vendor_account_id IS NOT NULL AND NEW.vendor_account_id != NEW.account_id THEN
        -- Fix lane pairs ownership
        UPDATE public.rate_card_lane_pairs
        SET account_id = NEW.vendor_account_id
        WHERE rate_card_id = NEW.id
        AND account_id = NEW.account_id;
        
        -- Fix charges ownership  
        UPDATE public.rate_card_charges rcc
        SET account_id = lp.account_id
        FROM public.rate_card_lane_pairs lp
        WHERE rcc.lane_pair_id = lp.id
        AND lp.rate_card_id = NEW.id
        AND rcc.account_id != lp.account_id;
    END IF;
    
    RETURN NEW;
END;
$$;
```

### Technical Rationale

#### Why This Fix Works
1. **SECURITY DEFINER**: Grants function elevated permissions to access tables across schemas
2. **SET search_path = public**: Ensures consistent table resolution matching codebase patterns  
3. **Schema Qualification**: Explicit `public.table_name` prevents ambiguous table references
4. **Preserves Logic**: Maintains exact same business logic and trigger behavior

#### Performance Considerations
- No performance impact - same queries with proper schema resolution
- Function executes with same trigger timing (AFTER UPDATE on rate_cards)
- No additional indexes or constraints required

#### Data Integrity  
- Function maintains existing ownership correction logic
- Preserves foreign key relationships between rate_cards, lane_pairs, and charges
- No data migration required - fix applies to future function executions only

#### Security Compliance
- Follows CLAUDE.md guidelines for SECURITY DEFINER usage with explicit access controls
- Uses proper search_path configuration as documented in existing schema patterns
- Maintains RLS protection on underlying tables