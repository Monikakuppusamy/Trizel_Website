# Section 12: Troubleshooting

## Overview

This section covers common errors, their root causes, and proven fixes. It also includes debugging tools and useful database queries for diagnosing issues.

## Common Errors and Fixes

### 1. "PKCE code verifier not found"

**Symptom:** User clicks the invitation email link and gets a PKCE error instead of being authenticated.

**Root cause:** Supabase Auth with PKCE flow stores a code verifier in the browser. When the email link is opened in a different browser, device, or email client preview pane, the verifier is missing.

**Fix:** The system now uses `admin.generateLink()` to bypass PKCE. The generated link contains a `token_hash` that is verified client-side at `/auth/verify-email`.

**Key file:** `apps/web/app/auth/verify-email/page.tsx`

**If this recurs:** Check that the email template sends users to `/auth/verify-email?token_hash=xxx&type=signup&next=/claim-business/xxx` instead of directly to `/auth/confirm`.

---

### 2. "Email link is invalid or expired"

**Symptom:** User clicks the email verification link but the token has already been consumed.

**Root cause:** Email security scanners (Microsoft Defender, Outlook Safe Links, etc.) pre-fetch URLs in emails for malware scanning. This consumes single-use tokens before the actual user clicks the link.

**Fix:** The `/auth/verify-email` page is a client-side page that requires JavaScript execution. Pre-fetchers do not execute JavaScript, so they cannot consume the token. The page calls `supabase.auth.verifyOtp({ token_hash, type })` only when the real user loads it.

**If this recurs:**
1. Verify the email template routes through `/auth/verify-email`, not `/auth/confirm`
2. Check the Supabase auth logs for the token consumption event
3. If the user took too long, the token may have genuinely expired (default: 1 hour in config.toml via `jwt_expiry = 3600`)

---

### 3. "Invalid URL" in /auth/confirm

**Symptom:** Server error in the `/auth/confirm` route when constructing redirect URLs.

**Root cause:** Using a relative path without a base URL when constructing `new URL(path)`. The `URL` constructor requires an absolute URL or a base.

**Fix:** Always use `request.url` as the base:

```typescript
// WRONG - throws "Invalid URL"
const url = new URL('/claim-business');

// CORRECT
const url = new URL('/claim-business', request.url);
```

**Key file:** `apps/web/app/auth/confirm/route.ts`

---

### 4. Vendor relationship not synced to customer

**Symptom:** After creating a vendor relationship, the corresponding customer relationship does not appear.

**Root cause:** The `sync_vendor_to_customer_relationship` trigger may fail silently if there is a `customer_code` collision (duplicate code generated).

**Diagnosis:**
```sql
-- Check if vendor relationship exists
SELECT * FROM vendor_relationships
WHERE vendor_account_id = '<lsp_account_id>'
  AND shipper_account_id = '<shipper_account_id>';

-- Check if customer relationship was created
SELECT * FROM customer_relationships
WHERE lsp_account_id = '<lsp_account_id>'
  AND customer_account_id = '<shipper_account_id>';

-- Check for customer_code collisions
SELECT customer_code, COUNT(*)
FROM customer_relationships
GROUP BY customer_code
HAVING COUNT(*) > 1;
```

**Fix:** The collision fix is in migration `20260331100355_fix_customer_code_collision_in_sync_trigger.sql`. If the trigger still fails, manually create the customer relationship.

---

### 5. Rate card not showing in dropdown

**Symptom:** A shipper/customer cannot see rate cards in the selection dropdown when creating or viewing invoices.

**Root cause:** Missing `customer_relationships` record or the rate card is not associated with the correct customer account.

**Diagnosis:**
```sql
-- Check customer relationship exists
SELECT * FROM customer_relationships
WHERE lsp_account_id = '<lsp_id>'
  AND customer_account_id = '<shipper_id>';

-- Check the unified customers view
SELECT * FROM lsp_customers_view
WHERE lsp_account_id = '<lsp_id>';

-- Check rate card assignment
SELECT id, rate_card_name, customer_account_id, is_active
FROM rate_cards
WHERE account_id = '<lsp_id>'
  AND (customer_account_id = '<shipper_id>' OR customer_account_id IS NULL);
```

**Fix:** Ensure the customer relationship exists and the rate card's `customer_account_id` matches the shipper's account ID (or is NULL for shared rate cards).

---

### 6. Shipper-to-shipper invite blocked

**Symptom:** An LSP user tries to invite a shipper, but the invitation is rejected with a message about the user already owning a shipper account.

**Root cause:** The guard function was checking `accounts_memberships` instead of `primary_owner_user_id` to determine if a user owns a shipper account. If user A is a member of shipper B's account, user A could be incorrectly flagged.

**Fix:** Commit `91e2c62d` updated the guard to check `accounts.primary_owner_user_id` specifically:

```sql
-- Check if invited user OWNS (not just is a member of) a shipper account
SELECT EXISTS (
  SELECT 1 FROM accounts
  WHERE primary_owner_user_id = invited_user_id
    AND account_type = 'shipper'
    AND is_personal_account = false
);
```

---

### 7. Migration conflicts between developers

**Symptom:** `supabase db push` fails because a migration timestamp conflicts with another developer's migration.

**Root cause:** Two developers created migrations around the same time with overlapping timestamps, or a migration was applied locally but not committed.

**Fix:**
```bash
# Mark the conflicting migration as reverted (metadata only)
supabase migration repair --status reverted <timestamp>

# Recreate the migration with a new timestamp
pnpm --filter web supabase migration new corrected_name

# Copy the SQL content to the new file
# Then push
pnpm --filter web supabase db push
```

**Important:** `migration repair --status reverted` only updates the migration tracking metadata. It does NOT revert the actual schema changes. If the schema was partially applied, you may need to write a corrective migration.

---

### 8. Team invite dialog missing owner role

**Symptom:** When inviting a team member, the "owner" role does not appear in the role dropdown.

**Root cause:** The roles data provider filters roles by account type. If the role list is not correctly configured, some roles may be excluded.

**Diagnosis:** Check the role filtering logic in the invite member components. The roles should be filtered based on `account_type` from the workspace context.

**Fix:** Ensure the roles data provider includes the `owner` role for the appropriate account types. Check `apps/web/app/home/[account]/members/` components.

---

### 9. Missing team membership after accepting invitation

**Symptom:** User accepts an invitation but does not appear in the team members list.

**Root cause:** The `accept_received_customer_invitation` or standard invitation acceptance may not create the `accounts_memberships` record in all code paths.

**Fix:** Commit `a4006cc0` added membership creation when accepting received invitations. The migration `20260331000002_add_membership_on_received_invitation_accept.sql` ensures the RPC creates the membership.

**Diagnosis:**
```sql
-- Check if membership exists
SELECT * FROM accounts_memberships
WHERE user_id = '<user_id>'
  AND account_id = '<account_id>';

-- Check invitation status
SELECT * FROM invitations
WHERE email = '<user_email>'
  AND account_id = '<account_id>';

-- Check customer invitation status
SELECT * FROM customer_invitations
WHERE customer_email = '<user_email>'
  AND lsp_account_id = '<lsp_account_id>';
```

---

### 10. LSP user redirected to wrong page after login

**Symptom:** LSP account owner logs in but is redirected to the personal dashboard instead of their LSP workspace.

**Root cause:** The login redirect logic did not account for LSP account types. Fixed in commit `01afde43`.

**Diagnosis:** Check the user's account type and the redirect logic in the auth callback:
```sql
-- Find user's team accounts
SELECT a.slug, a.account_type, am.account_role
FROM accounts_memberships am
JOIN accounts a ON a.id = am.account_id
WHERE am.user_id = '<user_id>'
  AND a.is_personal_account = false;
```

## Debugging Tools

### Supabase Studio (Local)

Access at `http://localhost:54323` when local Supabase is running. Provides:
- Table editor with inline editing
- SQL editor for custom queries
- Auth management (view/edit users)
- Storage bucket management
- Log viewer

### Supabase SQL Editor (Remote)

Access via the Supabase Dashboard for the project (`fdzlhlgcytfcmgyelgme`). Run diagnostic queries directly against the production/staging database.

### Vercel Logs

Access via the Vercel Dashboard. Shows:
- Server-side function logs
- Build logs
- Edge function logs
- Error traces

### Browser Console

For client-side debugging:
- Supabase client errors appear in the console
- React Query devtools (if enabled) show cache state
- Network tab shows Supabase API calls with full request/response

### Email Inbox (Local)

Access Inbucket at `http://localhost:54324` to view emails sent during local development. All emails are captured here instead of being sent to real addresses.

## Useful Database Debug Queries

### Check user's full account context

```sql
SELECT
  a.id AS account_id,
  a.name AS account_name,
  a.slug,
  a.account_type,
  a.is_personal_account,
  am.account_role,
  am.created_at AS membership_created
FROM accounts_memberships am
JOIN accounts a ON a.id = am.account_id
WHERE am.user_id = '<user_id>'
ORDER BY a.is_personal_account DESC, am.created_at;
```

### Check all relationships for an account

```sql
-- Vendor relationships (who supplies to this account)
SELECT vr.*, a.name AS vendor_name
FROM vendor_relationships vr
JOIN accounts a ON a.id = vr.vendor_account_id
WHERE vr.shipper_account_id = '<account_id>';

-- Customer relationships (who buys from this LSP)
SELECT cr.*, a.name AS customer_name
FROM customer_relationships cr
JOIN accounts a ON a.id = cr.customer_account_id
WHERE cr.lsp_account_id = '<account_id>';
```

### Check pending invitations

```sql
-- Team invitations
SELECT i.*, a.name AS account_name
FROM invitations i
JOIN accounts a ON a.id = i.account_id
WHERE i.email = '<email>'
  AND i.expires_at > NOW();

-- Customer invitations
SELECT ci.*, a.name AS lsp_name
FROM customer_invitations ci
JOIN accounts a ON a.id = ci.lsp_account_id
WHERE ci.customer_email = '<email>'
  AND ci.status = 'pending';
```

### Check subscription status

```sql
SELECT
  sr.status,
  sr.plan_interval,
  pt.name AS tier_name,
  sr.created_at,
  sr.reviewed_at
FROM subscription_requests sr
LEFT JOIN pricing_tiers pt ON pt.id = sr.pricing_tier_id
WHERE sr.account_id = '<account_id>'
ORDER BY sr.created_at DESC
LIMIT 1;
```

### Verify user's permissions on an account

```sql
SELECT
  am.account_role,
  rp.permission
FROM accounts_memberships am
JOIN role_permissions rp ON rp.role = am.account_role
WHERE am.user_id = '<user_id>'
  AND am.account_id = '<account_id>'
ORDER BY rp.permission;
```

### Check if super admin

```sql
SELECT
  id,
  email,
  raw_app_meta_data->>'role' AS role
FROM auth.users
WHERE raw_app_meta_data->>'role' = 'super-admin';
```

## Escalation Path

If an issue cannot be resolved with the above:

1. Check the Supabase logs for database-level errors
2. Check Vercel function logs for server-side errors
3. Review recent migrations for unintended side effects
4. Check the `apps/web/supabase/migrations/` directory for related fixes
5. Search the codebase for similar error handling patterns
