# Schema Overview

## Schema File Organization

All database schema definitions live in `apps/web/supabase/schemas/`. Files are numbered to control dependency ordering -- Supabase processes them in alphabetical/numerical order.

Migrations live in `apps/web/supabase/migrations/` and are applied via `supabase db push`.

Seed data (test data, local webhooks) lives in `apps/web/supabase/seed.sql` and `apps/web/supabase/seeds/*.sql`. Seed data is never applied in production.

---

## Schema Files Reference

### Foundation Layer (00-17)

These files come from the MakerKit starter kit with Trizel customizations.

| File | Purpose |
|------|---------|
| `00-privileges.sql` | Database role setup, grants, and base privileges for `authenticated`, `service_role`, and `anon` roles |
| `01-enums.sql` | Core enums: `app_permissions`, `subscription_status`, `payment_status`, `billing_provider`, `subscription_item_type` |
| `02-config.sql` | `config` table for application settings, trigger functions: `trigger_set_timestamps()` (auto-sets `created_at`/`updated_at`), `trigger_set_user_tracking()` (auto-sets `created_by`/`updated_by`) |
| `03-accounts.sql` | `accounts` table (the central tenant entity), `create_team_account()` function, `kit.slugify()` for slug generation, `kit.setup_new_user()` trigger that creates personal accounts on user signup |
| `04-roles.sql` | `roles` table with `name` (PK) and `hierarchy_level` (lower = more privileged) |
| `05-memberships.sql` | `accounts_memberships` table (composite PK: user_id + account_id), `has_role_on_account()`, `is_team_member()`, `can_action_account_member()` functions |
| `06-roles-permissions.sql` | `role_permissions` table linking roles to `app_permissions` enum values, `has_permission()`, `has_more_elevated_role()`, `has_same_role_hierarchy_level()` functions |
| `07-invitations.sql` | `invitations` table for team account invites with `invite_token`, `expires_at`, `role`, `invitation_type`, `metadata` (JSONB) |
| `08-billing-customers.sql` | `billing_customers` table mapping accounts to external billing provider customer IDs |
| `09-subscriptions.sql` | `subscriptions` and `subscription_items` tables, `subscription_status` tracking, `billing_provider` reference |
| `10-orders.sql` | `orders` and `order_items` tables for one-time purchases |
| `11-notifications.sql` | `notifications` table with `account_id`, `type`, `body` (JSONB), `link`, `read` flag, `dismissed` flag |
| `12-one-time-tokens.sql` | OTP tokens for sensitive operations (account deletion, email change) |
| `13-mfa.sql` | Multi-factor authentication configuration and factors |
| `14-super-admin.sql` | `is_super_admin()` function checking `user_metadata.role = 'super-admin'` |
| `15-account-views.sql` | Database views: `user_account_workspace` (personal dashboard data), `user_accounts` (all accounts a user belongs to), `team_account_workspace` (team dashboard data via RPC function) |
| `16-storage.sql` | Storage bucket definitions (`account_image`) and RLS policies for file access |
| `17-roles-seed.sql` | Seed data for default roles: `owner` (level 1), `admin` (level 2), `member` (level 3) |

### Extension Layer: Subcontractor Markups (29-30)

| File | Purpose |
|------|---------|
| `29-subcontractor-charge-code-markups.sql` | Charge code markup tables for subcontractor pricing |
| `30-update-subcontractor-aggregation-with-charge-markups.sql` | Aggregation updates for subcontractor charge markups |

### InAudit Core (50-56)

These files define the freight invoice management domain.

| File | Purpose |
|------|---------|
| `50-inaudit-core.sql` | Core business tables: `invoices`, `invoice_line_items`, `invoice_validations`, `rate_cards`, `rate_card_lane_pairs`, `charge_codes`, `carriers`, `countries`, `locations`, `organizations`, `service_types`, `vendor_relationships`, `customer_relationships`, `partner_relationships`, `subscription_requests`, and related enums (`transport_mode`, `container_type`, `invoice_status`, `discrepancy_type`, `agreement_type`) |
| `51-inaudit-permissions.sql` | Additional `app_permissions` enum values: `invoices.view`, `invoices.process`, `invoices.approve`, `invoices.admin`, `rate_cards.view`, `rate_cards.manage`, `carriers.view`, `carriers.manage`, `organizations.view`, `organizations.manage`, `email_settings.view`, `email_settings.manage`, `reports.view`, `reports.export` |
| `52-inaudit-rls-policies.sql` | RLS policies for all InAudit tables (invoices, rate cards, carriers, etc.) |
| `53-inaudit-roles-seed.sql` | Permission assignments for roles: which roles get which InAudit permissions |
| `54-inaudit-functions.sql` | Database functions for invoice operations (aggregations, status updates, validation triggers) |
| `55-inaudit-seed-data.sql` | Reference data: countries, locations, default charge codes |
| `56-super-admin-setup.sql` | Super admin specific configuration for InAudit features |

### Feature Extensions (60-75)

| File | Purpose |
|------|---------|
| `60-add-incoterms-to-lane-pairs.sql` | Adds incoterm support to rate card lane pairs (FOB, CIF, EXW, etc.) |
| `61-rate-card-approval-workflow.sql` | Rate card approval states: draft, submitted, under_review, approved, rejected, expired |
| `62-ai-token-tracking.sql` | Tracks AI/LLM token usage per account for cost monitoring |
| `63-shipment-tracking-core.sql` | Shipment tables: `shipments`, `shipment_events`, `shipment_containers`, routing and milestone tracking |
| `64-shipment-tracking-permissions.sql` | Additional permissions for shipment features |
| `65-shipment-tracking-rls-policies.sql` | RLS policies for shipment tables |
| `66-master-bills.sql` | Master bill of lading tables for consolidation tracking |
| `67-shipment-documents-core.sql` | Document metadata tables for shipment-attached files |
| `68-shipment-documents-rls.sql` | RLS policies for shipment documents |
| `69-shipment-documents-storage.sql` | Storage bucket and policies for shipment document files |
| `70-purchase-orders-core.sql` | Purchase order tables: `purchase_orders`, `po_line_items`, status workflow |
| `71-purchase-orders-permissions.sql` | Permissions for purchase order management |
| `72-purchase-orders-rls.sql` | RLS policies for purchase order tables |
| `73-po-documents-storage.sql` | Storage bucket for PO-attached documents |
| `74-po-shipment-links.sql` | Junction table linking purchase orders to shipments |
| `75-purchase-orders-permission-seeding.sql` | Role-permission seed data for PO features |

---

## Migration Workflow

### Creating a New Migration

```bash
# 1. Create the migration file (generates timestamped file)
pnpm --filter web supabase migration new <descriptive_name>
# Example: pnpm --filter web supabase migration new add_shipment_notes_table

# 2. Write SQL into the generated file at:
#    apps/web/supabase/migrations/<timestamp>_<name>.sql

# 3. Apply the migration to the local database
pnpm --filter web supabase db push

# 4. Regenerate TypeScript types
pnpm supabase:web:typegen
```

### Important Rules

- **Migrations contain schema changes only** (CREATE TABLE, ALTER TABLE, CREATE FUNCTION) -- never insert test data
- **Seed data** goes in `seed.sql` or `seeds/*.sql` -- these never run in production
- **Never run `supabase:web:reset`** -- it destroys all data including user accounts
- **Schema files** (`schemas/*.sql`) are the source of truth for the full schema; migrations are incremental changes

### Type Generation

After any schema change, regenerate types:

```bash
pnpm supabase:web:typegen
```

This produces TypeScript types at the `@kit/supabase/database` import path. Use them via:

```typescript
import { Tables } from '@kit/supabase/database';

type Invoice = Tables<'invoices'>;
type Account = Tables<'accounts'>;
```

---

## Database Configuration

The local Supabase configuration lives in `apps/web/supabase/config.toml`:

- **PostgreSQL**: Port 54322, major version 17
- **API (PostgREST)**: Port 54321, max 1000 rows per request
- **Studio**: Port 54323 (database GUI)
- **Inbucket** (email testing): Port 54324 (web UI), 54325 (SMTP)
- **Auth**: Site URL `http://localhost:3000`, JWT expiry 3600s, email confirmations enabled, TOTP MFA enabled
- **Analytics**: Enabled on port 54327, PostgreSQL backend

### Email Templates

Custom email templates are stored in `apps/web/supabase/templates/`:
- `invite-user.html` -- Team invitation email
- `confirm-email.html` -- Email confirmation
- `reset-password.html` -- Password reset
- `change-email-address.html` -- Email change confirmation
- `magic-link.html` -- Magic link sign-in

---

## Schema Dependency Graph

```mermaid
graph TD
    A[00-privileges] --> B[01-enums]
    B --> C[02-config]
    C --> D[03-accounts]
    B --> E[04-roles]
    D --> F[05-memberships]
    E --> F
    F --> G[06-roles-permissions]
    D --> H[07-invitations]
    D --> I[08-10: billing]
    D --> J[11: notifications]
    F --> K[15: account views]
    D --> L[16: storage]
    E --> M[17: roles seed]

    D --> N[50: inaudit core]
    B --> N
    G --> O[51: inaudit permissions]
    N --> P[52: inaudit RLS]
    O --> Q[53: inaudit roles seed]
    N --> R[54: inaudit functions]

    N --> S[60-62: extensions]
    N --> T[63-69: shipments]
    N --> U[70-75: purchase orders]
```
