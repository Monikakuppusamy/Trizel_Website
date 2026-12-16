# LSP Account Creation Issues and Fixes

## Issue 1: Email Conflict Resolution

## Problem
When vendors try to create LSP accounts, they get this error:
```
duplicate key value violates unique constraint "accounts_email_key"
Key (email)=(vendor_email@example.com) already exists.
```

This happens because:
1. Vendor's personal account already has their email
2. The `accounts` table has a UNIQUE constraint on the email column
3. LSP accounts are trying to use the same email as the vendor's personal account

## Solution Applied

### 1. Database Schema Changes
- Made email column NULLABLE for non-personal accounts
- Replaced UNIQUE constraint with a partial unique index that only enforces uniqueness for non-NULL emails
- This allows multiple accounts to have NULL email (important for team/LSP accounts)

### 2. Function Update
Updated `create_lsp_account` function to:
- Accept email as an optional parameter
- Check if provided email already exists
- Set email to NULL if it conflicts with existing accounts
- LSP accounts don't need unique emails since they're team accounts

### 3. Migration File
Created migration: `20250714140000_fix_lsp_account_email_conflict.sql`

## Key Points to Remember
- Personal accounts MUST have unique emails
- Team accounts (LSP, shipper) can have NULL emails
- When converting vendor to LSP, don't reuse the vendor's email
- The email field is now optional for `create_lsp_account` function

## Common Error Pattern
If you see "duplicate key value violates unique constraint accounts_email_key", it means:
- You're trying to create an account with an email that already exists
- Solution: Either use a different email or pass NULL for team accounts

## Issue 2: Aggregate Functions Not Allowed in RETURNING

### Problem
When creating LSP accounts, you might see:
```
aggregate functions are not allowed in RETURNING
code: 42803
```

### Root Causes
1. **Direct RETURNING with aggregate**: Using `RETURNING count(*)` or similar aggregate functions
2. **Generated columns**: The accounts table has generated columns that might cause issues with `RETURNING *`
3. **Trigger functions**: The `update_vendor_relationships_to_lsp` trigger was using `RETURNING count(*)`

### Solutions Applied

1. **Fixed create_lsp_account function** (Migration: `20250714150000_fix_lsp_account_returning_clause.sql`):
   - Changed from `RETURNING *` to `RETURNING id`
   - Then fetch the complete record with a separate SELECT

2. **Fixed trigger function** (Migration: `20250714160000_fix_vendor_relationships_trigger_aggregate.sql`):
   - Separated the count query from the UPDATE statement
   - First SELECT count(*), then UPDATE without RETURNING

### Key Takeaways
- Never use aggregate functions (count, sum, avg, etc.) in RETURNING clauses
- Be careful with RETURNING * when tables have generated columns
- Always test trigger functions that fire during inserts/updates