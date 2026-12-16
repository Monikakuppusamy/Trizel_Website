-- Simplify rate card version ID generation
-- Instead of appending date + version to an already long ID, just append the version number
-- Old format: LSP-1764663956-20251202-ZC8HF2-251202-V2 (too long, duplicate dates)
-- New format: LSP-1764663956-20251202-ZC8HF2-V2 (clean, just appends version)

CREATE OR REPLACE FUNCTION public.generate_rate_card_version_id(
    p_base_rate_card_id TEXT,
    p_version_number INTEGER
)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
    v_clean_id TEXT;
BEGIN
    -- Remove any existing version suffix (e.g., -V1, -V2, etc.)
    v_clean_id := regexp_replace(p_base_rate_card_id, '-V\d+$', '');

    -- Simply append the version number
    -- The base ID already contains the date, no need to add another
    RETURN v_clean_id || '-V' || p_version_number;
END;
$$;

GRANT EXECUTE ON FUNCTION public.generate_rate_card_version_id(TEXT, INTEGER) TO authenticated, service_role;
