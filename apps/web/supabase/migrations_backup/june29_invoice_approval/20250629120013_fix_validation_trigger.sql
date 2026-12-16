-- Fix the update_updated_at_column function to only update fields that exist
-- The previous version was trying to update last_modified which doesn't exist on all tables

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    -- Only update updated_at which exists on all tables using this trigger
    NEW.updated_at = current_timestamp;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- The invoice_validation_results table uses updated_at, not last_modified
-- So we don't need to do anything special for it

-- For the invoices table which has both columns, create a specific trigger
CREATE OR REPLACE FUNCTION public.update_invoices_timestamps()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = current_timestamp;
    NEW.last_modified = current_timestamp;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Drop and recreate the trigger for invoices table to use the specific function
DROP TRIGGER IF EXISTS update_invoices_updated_at ON public.invoices;
CREATE TRIGGER update_invoices_timestamps
    BEFORE UPDATE ON public.invoices
    FOR EACH ROW
    EXECUTE FUNCTION public.update_invoices_timestamps();