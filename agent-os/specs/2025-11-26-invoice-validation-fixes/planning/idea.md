# Invoice Validation System Fixes

## Issues to Address:

### Issue 1: Due Date Not Picking Up from Uploaded Invoice
- Currently due_date defaults to invoice_date + 30 days
- Need to extract actual payment terms from invoice PDF
- Update AI extraction prompt to capture payment_terms field
- Calculate due_date based on extracted terms

### Issue 2: Inline Editing Should Create Tasks for Vendor/LSP
- When shipper edits charge code or description on invoice line item
- Auto-create a task assigned to the vendor who submitted the invoice
- Task should track: what was changed, by whom, when, and require vendor acknowledgment

### Issue 3: Audit Info Too Generic
- Current audit trail only shows "UPDATE" with full record diff
- Need human-readable audit entries like:
  - "John Smith changed status from 'processing' to 'validated' on Nov 26, 2025"
  - "System matched vendor to 'CEVA Logistics' based on ABN 12345678901"
  - "Rate validation completed: 5 matched, 2 discrepancies found"

### Issue 4: Invoice Line Items Validation Against Rate Cards
The current validation is not correctly matching against vendor's approved rate cards.

**Correct Flow:**
1. Invoice uploaded → Extract vendor info (ABN/tax ID)
2. Match vendor → Find vendor in vendor_relationships or lsp_profiles
3. Find APPROVED rate cards from matched vendor for this shipper account
4. Match lane pairs based on:
   - Origin/POL matching invoice's origin/POL
   - POD/Destination matching invoice's POD/destination
   - Invoice departure date within lane pair validity period (lane_valid_from to lane_valid_to)
5. If multiple lane pairs match → Apply priority:
   - Spot rates (is_spot_rate = true) take precedence
   - Contract rates as fallback
   - Most specific date range wins
6. From matched lane pair → Get charges and match by charge_code
7. Compare invoiced amount vs rate card expected amount
8. If amounts match within tolerance → Mark as validated (no human needed)
9. If discrepancy found OR no match found → Require manual review

**Key Tables Involved:**
- invoices (has vendor_account_id after matching)
- vendor_relationships (links vendor to shipper)
- rate_cards (must be approval_status = 'approved')
- rate_card_lane_pairs (has lane_valid_from, lane_valid_to, origin/destination)
- rate_card_charges (has charge_code, charge_rate)
- invoice_line_items (has charge_code, invoiced amount)
- line_item_validations (stores comparison results)

**If No Vendor Match:**
- Allow manual rate card selection
- User can choose which approved rate card to validate against
