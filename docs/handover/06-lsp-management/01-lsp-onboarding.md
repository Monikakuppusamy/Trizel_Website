# LSP Onboarding Process

## Onboarding Flow

```mermaid
flowchart TD
    A[User creates personal account] --> B[Click 'Create LSP Account']
    B --> C[createLSPAccountAction]
    C --> D[create_lsp_account RPC]
    D --> E[LSP team account created]
    D --> F[LSP profile auto-created by trigger]
    D --> G[Membership record created]
    D --> H[LSP application created]
    E --> I[Multi-step onboarding wizard]
    I --> J[Step 1: Company Info]
    J --> K[Step 2: Services & Capabilities]
    K --> L[Step 3: Geographic Coverage]
    L --> M[Step 4: Certifications & Insurance]
    M --> N[Step 5: Banking & Payment]
    N --> O[Step 6: Pricing Plan Selection]
    O --> P[Step 7: Completion / Admin Review]

    style J fill:#e0f2fe
    style K fill:#e0f2fe
    style L fill:#e0f2fe
    style M fill:#e0f2fe
    style N fill:#e0f2fe
    style O fill:#e0f2fe
    style P fill:#4ade80
```

## Account Creation

**Action:** `createLSPAccountAction()` in `apps/web/app/(auth)/onboarding/lsp/_lib/server/create-lsp-account-action.ts`

**RPC:** `create_lsp_account(account_name, account_slug)` defined in `apps/web/supabase/migrations/20250712003000_enable_vendor_lsp_account_creation.sql`

This function:
1. Creates an LSP team account (`account_type = 'lsp'`)
2. Creates membership for the user (owner role)
3. Auto-creates an `lsp_profiles` record via trigger
4. Creates an `lsp_account_applications` record for admin review

## LSP Profile Schema

**Table:** `lsp_profiles`

**Migration:** `apps/web/supabase/migrations/20250712000000_lsp_profiles.sql`

| Field | Type | Description |
|-------|------|-------------|
| account_id | uuid | FK to accounts (PK) |
| legal_name | text | Required - legal company name |
| tax_id | text | Required - ABN/tax identifier |
| trading_name | text | Optional trading name |
| date_established | date | Company founding date |
| website_url | text | Company website |
| company_size | enum | small, medium, large, enterprise |
| freight_modes | text[] | air, sea, road, rail |
| service_types | text[] | freight_forwarding, customs_clearance, warehousing |
| special_capabilities | text[] | dangerous_goods, cold_chain, oversized |
| regions_covered | jsonb | Geographic coverage areas |
| primary_ports | text[] | Main ports of operation |
| certifications | jsonb | Industry certifications |
| insurance_coverage | jsonb | Insurance details |
| banking_details | jsonb | Encrypted banking info |
| payment_terms | text | Payment terms |
| preferred_currency | text | Default currency |
| profile_complete | boolean | All steps finished |
| onboarding_step | text | Current step in wizard |
| verification_status | text | pending, under_review, verified, rejected |
| verified_by | uuid | Admin who verified |
| verification_notes | text | Admin notes |

**Banking encryption:** `apps/web/supabase/migrations/20250712001000_add_lsp_profile_encryption.sql`

## Onboarding Wizard Steps

**Wizard Component:** `apps/web/app/onboarding/lsp/_components/lsp-onboarding-wizard.tsx`

**Progress Saving:** `saveLSPProfileProgress()` in `apps/web/app/onboarding/lsp/_lib/server/lsp-onboarding-actions.ts`

Each step saves progress to `lsp_profiles` and updates `onboarding_step`:

| Step | Fields | onboarding_step value |
|------|--------|-----------------------|
| 1 | legal_name, tax_id, trading_name, website_url, date_established | `company_info` |
| 2 | freight_modes, service_types, special_capabilities | `services` |
| 3 | regions_covered, primary_ports | `coverage` |
| 4 | certifications, insurance_coverage | `certifications` |
| 5 | banking_details, payment_terms, preferred_currency | `banking` |
| 6 | Pricing tier selection (creates subscription_request) | `complete` |

## Profile Completion Check

**File:** `apps/web/app/home/[account]/_lib/server/check-lsp-profile.ts`

**Function:** `checkLSPProfileComplete(accountId, accountType)`

Called on the team account home page (`apps/web/app/home/[account]/page.tsx`). If the LSP profile is incomplete, the user is redirected back to the onboarding wizard to complete remaining steps.

**Database function:** `is_lsp_profile_complete(account_id)` returns boolean.

## Required Information

### Minimum to Create Account
- Account name (company name)

### Minimum for Profile Completion
- Legal name
- Tax ID (ABN)
- At least one freight mode
- At least one service type
- Banking details
- Pricing plan selection

## Key File References

| Purpose | File Path |
|---------|-----------|
| Account creation action | `apps/web/app/(auth)/onboarding/lsp/_lib/server/create-lsp-account-action.ts` |
| Account creation RPC | `apps/web/supabase/migrations/20250712003000_enable_vendor_lsp_account_creation.sql` |
| LSP profiles table | `apps/web/supabase/migrations/20250712000000_lsp_profiles.sql` |
| Banking encryption | `apps/web/supabase/migrations/20250712001000_add_lsp_profile_encryption.sql` |
| Onboarding wizard | `apps/web/app/onboarding/lsp/_components/lsp-onboarding-wizard.tsx` |
| Progress actions | `apps/web/app/onboarding/lsp/_lib/server/lsp-onboarding-actions.ts` |
| Profile check | `apps/web/app/home/[account]/_lib/server/check-lsp-profile.ts` |
| Profile retrieval RPC | `apps/web/supabase/migrations/20250712004000_add_get_vendor_profile_function.sql` |
