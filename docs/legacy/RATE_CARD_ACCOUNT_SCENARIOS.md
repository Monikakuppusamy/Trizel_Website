# Rate Card Account Scenarios

## Overview
There are two main scenarios for rate card creation and management:

### Scenario 1: Vendor Creating Rate Cards (No LSP Account)
- Vendor is invited by shipper
- Vendor creates rate cards for that specific shipper
- Rate card structure:
  - `account_id` = Shipper's account ID
  - `vendor_relationship_id` = Links vendor to shipper
  - `vendor_account_id` = NULL (initially)
- Lane pairs have `account_id` = Shipper's account ID

### Scenario 2: After Vendor Converts to LSP
- Vendor creates LSP account
- Existing rate cards are updated:
  - `vendor_account_id` = LSP account ID (transferred)
  - `account_id` = Still the Shipper's account ID (unchanged)
  - `vendor_relationship_id` = Still present (unchanged)
- Lane pairs still have `account_id` = Shipper's account ID
- Customer assignments are created to link rate cards to shippers

## Key Principle
**Lane pairs are ALWAYS associated with the shipper/customer account ID**, regardless of:
- Who created the rate card (vendor or LSP)
- Who owns the rate card (`vendor_account_id`)
- Who is viewing the rate card

## Why This Matters
1. **Consistency**: Lane pairs represent routes for a specific customer
2. **RLS Policies**: Security policies are based on the shipper's account
3. **Billing**: Charges are associated with the customer who will pay
4. **Migration**: When vendor becomes LSP, lane pairs don't need to change

## Code Implementation
```typescript
// In getRateCardById function:
// Always use the rate card's account_id for lane pairs
lanePairsQuery = lanePairsQuery.eq('account_id', rateCardData.account_id);
```

This ensures that:
- Vendors see their lane pairs before becoming LSP
- LSPs see the same lane pairs after conversion
- No data migration needed for lane pairs