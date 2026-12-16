# Developer FAQ

Common operations and quick answers for working with the Trizel platform.

---

## Account & User Management

### How do I add a new charge code?

1. Go to **Super Admin** → **Charge Codes** (`/admin/charge-codes`)
2. Click "Add Charge Code"
3. Fill in: charge_code (numeric), charge_name, segment (ORG/PTP/DEST/MGMT), category, unit_of_measurement
4. Save

Or via SQL:
```sql
INSERT INTO charge_codes (charge_code, charge_name, segment, category, unit_of_measurement, is_active)
VALUES (999001, 'New Charge', 'DEST', 'WH', 'CNT', true);
```

### How do I create a test LSP account?

1. **Via Super Admin:** Go to `/admin/accounts/create` → select LSP → fill form → sends invitation email
2. **Via SQL (faster for testing):**
```sql
-- Find your admin user ID
SELECT id FROM auth.users WHERE email = 'your-admin@email.com';

-- Create the account
SELECT * FROM public.create_team_account('Test LSP', '<admin-user-id>', 'test-lsp');

-- Set account type
UPDATE accounts SET account_type = 'lsp' WHERE slug = 'test-lsp';
```

### How do I create a test Shipper account?

Same as LSP but set `account_type = 'shipper'`.

### How do I make someone a Super Admin?

```sql
UPDATE auth.users
SET raw_app_meta_data = raw_app_meta_data || '{"role": "super-admin"}'
WHERE email = 'user@example.com';
```
Then the user must enable MFA at `/home/settings`.

### How do I check what role a user has on an account?

```sql
SELECT am.account_role, a.name as account_name, a.account_type
FROM accounts_memberships am
JOIN accounts a ON a.id = am.account_id
JOIN auth.users u ON u.id = am.user_id
WHERE u.email = 'user@example.com';
```

### How do I add a user to a team with a specific role?

```sql
INSERT INTO accounts_memberships (user_id, account_id, account_role)
VALUES ('<user-id>', '<account-id>', 'shipper_operations_coordinator');
```

---

## Rate Cards

### How do I manually approve a rate card?

```sql
UPDATE rate_cards
SET approval_status = 'approved', approved_at = now()
WHERE id = '<rate-card-id>';
```

Note: This skips the approval chain. For proper approval, use the UI or call `process_rate_card_approval()` RPC.

### How do I fix a stuck approval?

Check the approval chain status:
```sql
SELECT approval_sequence, approver_email, approval_status, approved_at
FROM rate_card_approvals
WHERE rate_card_id = '<rate-card-id>'
ORDER BY approval_sequence;
```

If an approver is stuck on 'pending', either:
- Resend the approval email from the UI
- Manually approve: `UPDATE rate_card_approvals SET approval_status = 'approved', approved_at = now() WHERE id = '<approval-id>';`

### How do I assign a rate card to a customer?

```sql
INSERT INTO rate_card_customer_assignments (rate_card_id, customer_account_id, is_active, assigned_at)
VALUES ('<rate-card-id>', '<customer-account-id>', true, now())
ON CONFLICT (rate_card_id, customer_account_id) DO UPDATE SET is_active = true;
```

### How do I re-run invoice validation?

```sql
-- Set invoice back to processing
UPDATE invoices SET status = 'processing' WHERE id = '<invoice-id>';
```
The validation cron/webhook will pick it up, or trigger manually via the invoice detail page.

---

## Relationships

### How do I check if an LSP is connected to a Shipper?

```sql
-- Vendor relationship (shipper invited LSP)
SELECT * FROM vendor_relationships
WHERE shipper_account_id = '<shipper-id>' AND vendor_account_id = '<lsp-id>';

-- Customer relationship (LSP's view of the shipper)
SELECT * FROM customer_relationships
WHERE lsp_account_id = '<lsp-id>' AND customer_account_id = '<shipper-id>';
```

### How do I manually create a vendor relationship?

```sql
INSERT INTO vendor_relationships (shipper_account_id, vendor_account_id, vendor_name, vendor_code, vendor_status, primary_contact_email)
VALUES ('<shipper-id>', '<lsp-id>', 'LSP Name', 'VND-0401-abc1', 'active', 'lsp@example.com');
```

The `sync_vendor_to_customer_relationship` trigger will automatically create the corresponding `customer_relationships` record.

### How do I check why a shipper doesn't appear in the rate card dropdown?

```sql
-- Check customer_relationships exists
SELECT * FROM customer_relationships
WHERE lsp_account_id = '<lsp-id>' AND customer_account_id = '<shipper-id>';

-- Check lsp_customers_view
SELECT * FROM lsp_customers_view
WHERE lsp_account_id = '<lsp-id>' AND customer_status = 'active';

-- If missing, check vendor_relationships (the sync trigger should have created it)
SELECT * FROM vendor_relationships
WHERE vendor_account_id = '<lsp-id>' AND shipper_account_id = '<shipper-id>';
```

---

## Invitations

### How do I check pending invitations for an account?

```sql
SELECT email, role, invite_token, expires_at
FROM invitations
WHERE account_id = '<account-id>' AND expires_at > now();
```

### How do I resend a business invitation?

Go to Super Admin → Accounts → find the account → click "Resend Invitation". Or use the API:
```
POST /api/admin/accounts/resend-invitation
{ "accountId": "<account-id>" }
```

### How do I clean up stale invitation data for re-testing?

```sql
-- Delete all relationship data for a specific shipper↔LSP pair
DELETE FROM vendor_relationships WHERE shipper_account_id = '<shipper>' AND vendor_account_id = '<lsp>';
DELETE FROM customer_relationships WHERE lsp_account_id = '<lsp>' AND customer_account_id = '<shipper>';
DELETE FROM vendor_invitations WHERE shipper_account_id = '<shipper>' AND vendor_email = '<email>';
DELETE FROM accounts_memberships WHERE user_id = '<user-id>' AND account_id = '<account-id>';
DELETE FROM invitations WHERE email = '<email>' AND account_id = '<account-id>';
```

---

## Subscriptions & Billing

### How do I activate a subscription for an account?

```sql
-- Check current subscription request
SELECT * FROM subscription_requests
WHERE account_id = '<account-id>' ORDER BY created_at DESC LIMIT 1;

-- If approved but not activated, the admin needs to activate from /admin/accounts/<id>/billing
```

Or via Super Admin → Accounts → select account → Billing → Assign Pricing Tier.

### How do I check subscription access for an account?

```sql
SELECT * FROM check_subscription_access('<account-id>');
```

Returns: `has_access` (boolean), `subscription_status` (none/pending_approval/pending_activation/active), `message`.

---

## Migrations

### How do I create a new migration?

```bash
cd apps/web
pnpm supabase migration new descriptive_name
# Edit the created file in supabase/migrations/
# Then push:
pnpm supabase db push
# Then regenerate types:
cd ../.. && pnpm supabase:web:typegen
```

### How do I fix "remote migration versions not found locally"?

```bash
# Mark the unknown remote migrations as reverted (metadata only, no schema changes)
supabase migration repair --status reverted <timestamp1> <timestamp2>
# Then push your migrations
supabase db push
```

### How do I check what migrations are applied on remote?

```bash
cd apps/web && supabase migration list
```

---

## Debugging

### Where are the logs?

- **Vercel logs:** Vercel Dashboard → project → Deployments → select deployment → Functions tab
- **Supabase logs:** Supabase Dashboard → project → Logs → select service (postgres, auth, edge functions)
- **Local:** Terminal output from `pnpm dev`

### How do I check if a trigger fired?

Supabase triggers use `RAISE LOG` statements. Check Supabase Dashboard → Logs → Postgres for entries like:
```
[sync_vendor_to_customer] New vendor_relationship created: shipper=xxx, vendor=xxx
```

### How do I test an edge function locally?

```bash
cd apps/web
pnpm supabase functions serve process-invoice --env-file .env.local
```

---

## Environment

### What's the site URL for each environment?

| Environment | URL | Branch | Supabase Project |
|-------------|-----|--------|------------------|
| Dev | dev.trizel.ai | develop | fdzlhlgcytfcmgyelgme |
| QA | qa.trizel.ai | qa | TBD |
| Production | app.trizel.ai | main | TBD |

### How do I trigger a deployment?

- **Auto:** Push/merge to develop (dev), qa (qa), or main (prod)
- **Manual:** GitHub Actions → "Deploy to Vercel" → Run workflow → select environment
- **Redeploy:** Vercel Dashboard → Deployments → find latest → Redeploy from menu
