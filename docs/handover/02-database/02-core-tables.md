# Core Tables

This document details the key database tables, their columns, types, constraints, and relationships.

---

## Entity Relationship Diagram

```mermaid
erDiagram
    auth_users ||--|| accounts : "personal account (id=id)"
    accounts ||--o{ accounts_memberships : "has members"
    auth_users ||--o{ accounts_memberships : "belongs to"
    roles ||--o{ accounts_memberships : "defines role"
    roles ||--o{ role_permissions : "has permissions"
    accounts ||--o{ invitations : "has invitations"
    accounts ||--o{ subscriptions : "has subscription"
    accounts ||--o{ billing_customers : "has billing customer"
    accounts ||--o{ notifications : "receives notifications"

    accounts ||--o{ vendor_relationships : "shipper has vendors"
    accounts ||--o{ vendor_relationships : "LSP is vendor"
    accounts ||--o{ customer_relationships : "LSP has customers"
    accounts ||--o{ customer_relationships : "shipper is customer"
    accounts ||--o{ partner_relationships : "primary LSP"
    accounts ||--o{ partner_relationships : "partner LSP"

    accounts ||--o{ invoices : "owns invoices"
    accounts ||--o{ rate_cards : "owns rate cards"
    accounts ||--o{ organizations : "owns orgs"
    accounts ||--o{ shipments : "owns shipments"
    accounts ||--o{ purchase_orders : "owns POs"

    invoices ||--o{ invoice_line_items : "has line items"
    invoices ||--o{ invoice_validations : "has validations"
    rate_cards ||--o{ rate_card_lane_pairs : "has lane pairs"
    shipments ||--o{ shipment_events : "has events"
    purchase_orders ||--o{ po_line_items : "has line items"
```

---

## accounts

The central tenant entity. Every user and business is an account.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | `uuid` | PK, unique, default `uuid_generate_v4()` | Account identifier |
| `primary_owner_user_id` | `uuid` | FK -> `auth.users`, NOT NULL, default `auth.uid()` | Owner user |
| `name` | `varchar(255)` | NOT NULL | Display name |
| `slug` | `text` | UNIQUE, nullable | URL slug (null for personal accounts) |
| `email` | `varchar(320)` | UNIQUE, nullable | Account email |
| `is_personal_account` | `boolean` | NOT NULL, default `false` | Personal vs team |
| `account_type` | `text` | nullable | `'shipper'` or `'lsp'` (null for personal) |
| `picture_url` | `varchar(1000)` | nullable | Profile image URL |
| `public_data` | `jsonb` | NOT NULL, default `'{}'` | Public metadata |
| `created_at` | `timestamptz` | auto-set by trigger | Creation timestamp |
| `updated_at` | `timestamptz` | auto-set by trigger | Last update timestamp |
| `created_by` | `uuid` | FK -> `auth.users` | Creator |
| `updated_by` | `uuid` | FK -> `auth.users` | Last updater |

**Key constraints**:
- `accounts_slug_null_if_personal_account_true`: personal accounts must have `slug = null`; team accounts must have `slug != null`
- `unique_personal_account`: only one personal account per `primary_owner_user_id`

**Triggers**:
- `accounts_set_timestamps` -- auto-sets `created_at`/`updated_at`
- `accounts_set_user_tracking` -- auto-sets `created_by`/`updated_by`
- `set_slug_from_account_name` -- generates slug on INSERT when `slug` is null and `is_personal_account = false`
- `update_slug_from_account_name` -- regenerates slug on name change
- `protect_account_fields` -- prevents authenticated users from changing `id`, `is_personal_account`, `primary_owner_user_id`, `email`

---

## accounts_memberships

Links users to team accounts with a specific role.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `user_id` | `uuid` | PK (composite), FK -> `auth.users` ON DELETE CASCADE | Member user |
| `account_id` | `uuid` | PK (composite), FK -> `accounts` ON DELETE CASCADE | Team account |
| `account_role` | `varchar(50)` | FK -> `roles.name`, NOT NULL | Role assignment |
| `created_at` | `timestamptz` | NOT NULL, default `current_timestamp` | |
| `updated_at` | `timestamptz` | NOT NULL, default `current_timestamp` | |
| `created_by` | `uuid` | FK -> `auth.users` | |
| `updated_by` | `uuid` | FK -> `auth.users` | |

**Triggers**:
- `prevent_account_owner_membership_delete_check` -- prevents removing the primary owner from memberships
- `prevent_memberships_update_check` -- only `account_role` can be updated (no changing user_id/account_id)

**Indexes**: `ix_accounts_memberships_account_id`, `ix_accounts_memberships_user_id`, `ix_accounts_memberships_account_role`

---

## roles

System-wide role definitions with hierarchy levels.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `name` | `varchar(50)` | PK | Role name: `'owner'`, `'admin'`, `'member'` |
| `hierarchy_level` | `int` | NOT NULL, CHECK > 0, UNIQUE | Lower = more privileged |

**Default roles** (seeded in `17-roles-seed.sql`):

| Name | Hierarchy Level |
|------|----------------|
| `owner` | 1 |
| `admin` | 2 |
| `member` | 3 |

---

## role_permissions

Maps roles to specific permissions from the `app_permissions` enum.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | `bigint` | PK, auto-generated | |
| `role` | `varchar(50)` | FK -> `roles.name`, NOT NULL | Role name |
| `permission` | `app_permissions` | NOT NULL | Permission enum value |

**Unique constraint**: `(role, permission)` -- each role-permission pair is unique.

**app_permissions enum values**:

Base (from `01-enums.sql`):
- `roles.manage`, `billing.manage`, `settings.manage`, `members.manage`, `invites.manage`

InAudit extensions (from `51-inaudit-permissions.sql`):
- `invoices.view`, `invoices.process`, `invoices.approve`, `invoices.admin`
- `rate_cards.view`, `rate_cards.manage`
- `carriers.view`, `carriers.manage`
- `organizations.view`, `organizations.manage`
- `email_settings.view`, `email_settings.manage`
- `reports.view`, `reports.export`

---

## invitations

Pending invitations to join team accounts.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | `uuid` | PK | |
| `email` | `varchar` | NOT NULL | Invitee email |
| `account_id` | `uuid` | FK -> `accounts`, NOT NULL | Target team account |
| `invite_token` | `text` | UNIQUE | Token for the invitation link |
| `role` | `varchar(50)` | FK -> `roles.name` | Role to assign on acceptance |
| `expires_at` | `timestamptz` | NOT NULL | Expiration timestamp |
| `invitation_type` | `text` | | Type of invitation (e.g., `'member'`, `'vendor'`, `'customer'`) |
| `metadata` | `jsonb` | | Additional data (e.g., vendor tier, customer code) |
| `created_at` | `timestamptz` | | |
| `updated_at` | `timestamptz` | | |

---

## vendor_relationships

Links shipper accounts to their LSP vendors.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | `uuid` | PK | |
| `shipper_account_id` | `uuid` | FK -> `accounts`, NOT NULL | Shipper account |
| `vendor_account_id` | `uuid` | FK -> `accounts`, NOT NULL | LSP vendor account |
| `vendor_status` | `text` | | `'active'`, `'inactive'`, `'pending'` |
| `vendor_tier` | `text` | | `'preferred'`, `'standard'`, `'probation'` |
| `vendor_code` | `text` | | Shipper's internal code for the vendor |
| `on_time_delivery_rate` | `numeric` | | Performance metric |
| `accuracy_rate` | `numeric` | | Invoice accuracy metric |
| `created_at` | `timestamptz` | | |
| `updated_at` | `timestamptz` | | |

**Unique constraint**: `(shipper_account_id, vendor_account_id)` -- one relationship per pair.

---

## customer_relationships

Links LSP accounts to their shipper customers (inverse of vendor_relationships).

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | `uuid` | PK | |
| `lsp_account_id` | `uuid` | FK -> `accounts`, NOT NULL | LSP account |
| `customer_account_id` | `uuid` | FK -> `accounts`, NOT NULL | Shipper customer account |
| `customer_status` | `text` | | `'active'`, `'inactive'`, `'pending'` |
| `customer_code` | `text` | | LSP's internal code for the customer |
| `created_at` | `timestamptz` | | |
| `updated_at` | `timestamptz` | | |

**Unique constraint**: `(lsp_account_id, customer_account_id)`

---

## partner_relationships

Links LSP accounts to partner LSP accounts for subcontracting.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | `uuid` | PK | |
| `primary_lsp_account_id` | `uuid` | FK -> `accounts`, NOT NULL | Primary LSP |
| `partner_account_id` | `uuid` | FK -> `accounts`, NOT NULL | Partner LSP |
| `partner_status` | `text` | | Relationship status |
| `created_at` | `timestamptz` | | |
| `updated_at` | `timestamptz` | | |

---

## subscriptions

Tracks account subscription status and billing details.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | `text` | PK | Subscription ID (from billing provider or generated) |
| `account_id` | `uuid` | FK -> `accounts`, NOT NULL | Subscribed account |
| `status` | `subscription_status` | NOT NULL | `active`, `trialing`, `past_due`, `canceled`, etc. |
| `billing_provider` | `billing_provider` | NOT NULL | `stripe`, `lemon-squeezy`, `paddle`, or `manual` |
| `cancel_at_period_end` | `boolean` | | Whether cancellation is pending |
| `currency` | `text` | | Billing currency code |
| `period_starts_at` | `timestamptz` | | Current period start |
| `period_ends_at` | `timestamptz` | | Current period end |
| `trial_starts_at` | `timestamptz` | | Trial start |
| `trial_ends_at` | `timestamptz` | | Trial end |
| `created_at` | `timestamptz` | | |
| `updated_at` | `timestamptz` | | |

**Related table**: `subscription_items` links to specific plan items with `type` (`flat`, `per_seat`, `metered`) and `quantity`.

---

## notifications

In-app notifications for users.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | `uuid` | PK | |
| `account_id` | `uuid` | FK -> `accounts`, NOT NULL | Target account |
| `type` | `text` | NOT NULL | Notification type/category |
| `body` | `jsonb` | NOT NULL | Notification content |
| `link` | `text` | | Deep link URL |
| `read` | `boolean` | NOT NULL, default `false` | Read status |
| `dismissed` | `boolean` | NOT NULL, default `false` | Dismissed status |
| `expires_at` | `timestamptz` | | Optional expiry |
| `created_at` | `timestamptz` | | |

---

## invoices

Core table for freight invoice management.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | `uuid` | PK | |
| `account_id` | `uuid` | FK -> `accounts`, NOT NULL | Owning account (shipper or LSP) |
| `vendor_account_id` | `uuid` | FK -> `accounts`, nullable | Matched vendor/LSP account |
| `invoice_number` | `text` | NOT NULL | Vendor's invoice number |
| `invoice_date` | `date` | | Invoice issue date |
| `due_date` | `date` | | Payment due date |
| `total_amount` | `numeric` | | Total invoice amount |
| `currency` | `varchar(3)` | | Currency code (AUD, USD, etc.) |
| `status` | `invoice_status` | NOT NULL | `received`, `processing`, `validated`, `discrepancy_found`, `approved`, `disputed`, `paid` |
| `transport_mode` | `transport_mode` | | `air`, `sea`, `road`, `rail`, `multimodal` |
| `container_type` | `container_type` | | `fcl`, `lcl`, `air_cargo`, `break_bulk`, `ro_ro` |
| `origin_location_id` | `uuid` | FK -> `locations` | Origin port/airport |
| `destination_location_id` | `uuid` | FK -> `locations` | Destination port/airport |
| `carrier_id` | `uuid` | FK -> `carriers` | Carrier/shipping line |
| `organization_id` | `uuid` | FK -> `organizations` | Client organization |
| `raw_extracted_data` | `jsonb` | | AI-extracted data from the uploaded document |
| `created_at` | `timestamptz` | | |
| `updated_at` | `timestamptz` | | |

**Related tables**:
- `invoice_line_items` -- Individual charges on the invoice
- `invoice_validations` -- Rate comparison results and discrepancy details

---

## rate_cards

Negotiated rate agreements between shippers and vendors.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | `uuid` | PK | |
| `account_id` | `uuid` | FK -> `accounts`, NOT NULL | Owning account |
| `vendor_account_id` | `uuid` | FK -> `accounts`, nullable | Vendor this rate card is for |
| `name` | `text` | NOT NULL | Rate card name/reference |
| `agreement_type` | `agreement_type` | | `contract`, `spot_rate`, `tender`, `master_agreement` |
| `effective_date` | `date` | | Start of validity |
| `expiry_date` | `date` | | End of validity |
| `status` | `text` | | Approval status: `draft`, `submitted`, `approved`, `rejected`, `expired` |
| `transport_mode` | `transport_mode` | | Applicable transport mode |
| `carrier_id` | `uuid` | FK -> `carriers` | Applicable carrier |
| `currency` | `varchar(3)` | | Rate currency |
| `created_at` | `timestamptz` | | |
| `updated_at` | `timestamptz` | | |

**Related table**: `rate_card_lane_pairs` -- Specific origin/destination pairs with rates per charge code.

---

## Key Enums

### transport_mode
`'air'`, `'sea'`, `'road'`, `'rail'`, `'multimodal'`

### container_type
`'fcl'`, `'lcl'`, `'air_cargo'`, `'break_bulk'`, `'ro_ro'`

### invoice_status
`'received'`, `'processing'`, `'validated'`, `'discrepancy_found'`, `'approved'`, `'disputed'`, `'paid'`

### discrepancy_type
`'rate_mismatch'`, `'quantity_mismatch'`, `'service_mismatch'`, `'surcharge_mismatch'`, `'currency_mismatch'`

### agreement_type
`'contract'`, `'spot_rate'`, `'tender'`, `'master_agreement'`

### subscription_status
`'active'`, `'trialing'`, `'past_due'`, `'canceled'`, `'unpaid'`, `'incomplete'`, `'incomplete_expired'`, `'paused'`

### billing_provider
`'stripe'`, `'lemon-squeezy'`, `'paddle'` (plus `'manual'` added via migration)
