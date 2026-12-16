-- Script to create sample invoice data for testing
-- Run this after creating a team account to populate with test data

-- Replace 'YOUR_ACCOUNT_ID' with the actual account ID from your team
-- You can find this in the Supabase dashboard under the accounts table

-- Example usage:
-- SELECT public.create_sample_invoice_data('YOUR_ACCOUNT_ID_HERE'::uuid);

-- To find your account ID, run:
-- SELECT id, name FROM public.accounts WHERE account_type = 'team';

-- Then use that ID in the function call:
-- SELECT public.create_sample_invoice_data('12345678-1234-1234-1234-123456789012'::uuid);

-- This will create:
-- - 1 sample carrier (Ocean Freight Inc.)
-- - 1 sample organization (Acme Shipping Co.)
-- - 3 sample activities (Ocean Freight, Documentation Fee, Terminal Handling)
-- - 1 sample invoice with 3 line items
-- - Sample validations with discrepancies
-- - Sample audit trail entries

-- The sample invoice will have:
-- - Invoice Number: INV-2024-001
-- - BOL Number: BOL7824692
-- - Status: discrepancy_found
-- - Total Amount: $4,850.75
-- - 2 discrepancies totaling $150.00

-- After running this, you can:
-- 1. Visit the invoices page to see the sample invoice
-- 2. Click on the invoice to see the detail page
-- 3. Test the audit trail, comments, and resolution features
-- 4. Use this data to develop and test rate card functionality 