-- Add updated_at column to invoices table if it doesn't exist
-- The table currently has last_modified but some functions expect updated_at

ALTER TABLE public.invoices 
ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT current_timestamp NOT NULL;

-- Create a trigger to automatically update the updated_at column
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = current_timestamp;
    -- Also update last_modified for backward compatibility
    IF NEW.last_modified IS NOT NULL THEN
        NEW.last_modified = current_timestamp;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for invoices table
DROP TRIGGER IF EXISTS update_invoices_updated_at ON public.invoices;
CREATE TRIGGER update_invoices_updated_at
    BEFORE UPDATE ON public.invoices
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

-- Copy existing last_modified values to updated_at for consistency
UPDATE public.invoices 
SET updated_at = last_modified 
WHERE updated_at IS NULL AND last_modified IS NOT NULL;