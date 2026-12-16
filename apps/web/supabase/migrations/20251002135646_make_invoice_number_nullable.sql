-- Make invoice_number nullable to support direct uploads
-- Invoice number will be extracted by AI and populated after processing
ALTER TABLE public.invoices
ALTER COLUMN invoice_number DROP NOT NULL;

-- Update the unique constraint to handle nulls properly
-- Drop the old constraint
ALTER TABLE public.invoices
DROP CONSTRAINT IF EXISTS invoices_account_id_invoice_number_key;

-- Add new unique constraint that only applies to non-null invoice numbers
-- This allows multiple rows with null invoice_number for the same account
CREATE UNIQUE INDEX invoices_account_id_invoice_number_unique
ON public.invoices (account_id, invoice_number)
WHERE invoice_number IS NOT NULL;
