-- Add received_date and due_date columns to invoices table
ALTER TABLE public.invoices 
ADD COLUMN IF NOT EXISTS received_date DATE,
ADD COLUMN IF NOT EXISTS due_date DATE;

-- Add comments
COMMENT ON COLUMN public.invoices.received_date IS 'Date when the invoice was received';
COMMENT ON COLUMN public.invoices.due_date IS 'Payment due date for the invoice';

-- Update existing invoices to have reasonable defaults
UPDATE public.invoices 
SET 
  received_date = COALESCE(invoice_date, created_at::date),
  due_date = COALESCE(invoice_date, created_at::date) + INTERVAL '30 days'
WHERE received_date IS NULL OR due_date IS NULL;