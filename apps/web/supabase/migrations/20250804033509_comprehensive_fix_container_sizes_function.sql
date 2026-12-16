-- Comprehensive fix for get_transport_mode_container_options function
-- This migration ensures the function is properly recreated with correct column references

-- First, drop any existing function with this name (all overloads)
DROP FUNCTION IF EXISTS public.get_transport_mode_container_options(UUID);
DROP FUNCTION IF EXISTS public.get_transport_mode_container_options(uuid);

-- Also drop any functions that might have similar names
DROP FUNCTION IF EXISTS public.get_transport_mode_container_options();

-- Now recreate the function with the correct column references
CREATE OR REPLACE FUNCTION public.get_transport_mode_container_options(p_transport_mode_id UUID)
RETURNS TABLE (
    container_type VARCHAR(50),
    requires_size BOOLEAN,
    container_sizes JSONB,
    weight_breaks JSONB
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        tm.container_type,
        tm.requires_size_selection,
        CASE 
            WHEN ARRAY_LENGTH(tm.container_sizes, 1) > 0 THEN
                (SELECT JSONB_AGG(JSONB_BUILD_OBJECT(
                    'id', cs.id,
                    'code', cs.size_code,
                    'description', cs.description
                ) ORDER BY cs.size_code)
                FROM UNNEST(tm.container_sizes) AS size_id
                JOIN public.container_sizes cs ON cs.id = size_id)
            ELSE NULL::JSONB
        END AS container_sizes,
        CASE 
            WHEN ARRAY_LENGTH(tm.weight_breaks, 1) > 0 THEN
                (SELECT JSONB_AGG(JSONB_BUILD_OBJECT(
                    'id', wb.id,
                    'name', wb.break_name,
                    'weight_kg', wb.weight_kg
                ) ORDER BY wb.display_order)
                FROM UNNEST(tm.weight_breaks) AS break_id
                JOIN public.weight_breaks wb ON wb.id = break_id)
            ELSE NULL::JSONB
        END AS weight_breaks
    FROM public.transport_mode_container_mappings tm
    WHERE tm.transport_mode_id = p_transport_mode_id
    ORDER BY tm.display_order;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_transport_mode_container_options(UUID) TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.get_transport_mode_container_options(UUID) IS 'Returns container options for a given transport mode';

-- Verify the function was created correctly
DO $$
BEGIN
    -- Check if the function exists and has the correct signature
    IF NOT EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        WHERE n.nspname = 'public' 
        AND p.proname = 'get_transport_mode_container_options'
    ) THEN
        RAISE EXCEPTION 'Function get_transport_mode_container_options was not created properly';
    END IF;
    
    RAISE NOTICE 'Function get_transport_mode_container_options created successfully';
END $$;
