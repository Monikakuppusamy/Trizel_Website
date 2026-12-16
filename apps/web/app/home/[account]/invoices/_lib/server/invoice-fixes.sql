-- =====================================================
-- FIXES FOR INVOICE VALIDATION ISSUES
-- =====================================================

-- 1. FIX CHARGE CODE DISPLAY IN VALIDATION RESULTS
-- Update the validation action to join with charge_codes table
-- This is handled in the TypeScript code update

-- 2. CREATE VIEW FOR VALIDATION RESULTS WITH CHARGE CODES
-- This view will include the actual charge codes instead of UUIDs
CREATE OR REPLACE VIEW invoice_validation_details AS
SELECT 
    lv.*,
    ili.description as line_description,
    ili.quantity,
    ili.uom,
    ili.rate as invoiced_rate,
    ili.total_amount as invoiced_amount,
    cc.charge_code as charge_code_number,
    cc.charge_name as charge_code_name,
    rcc.charge_code as matched_charge_code_number,
    rcc.charge_name as matched_charge_code_name
FROM line_item_validations lv
LEFT JOIN invoice_line_items ili ON lv.line_item_id = ili.id
LEFT JOIN charge_codes cc ON ili.charge_code_id = cc.id
LEFT JOIN rate_card_charges rc ON lv.matched_charge_id = rc.id
LEFT JOIN charge_codes rcc ON rc.charge_code_id = rcc.id;

-- Grant access to authenticated users
GRANT SELECT ON invoice_validation_details TO authenticated;