# Section 10: Deployment & Environment

## Overview

Trizel uses a three-environment deployment pipeline with Vercel for the Next.js application and Supabase for the database. Deployments are automated via GitHub Actions on branch push.

## Environments

| Environment | Branch | URL | Purpose |
|-------------|--------|-----|---------|
| Development | `develop` | `dev.trizel.ai` | Active development, feature testing |
| QA | `qa` | `qa.trizel.ai` | Quality assurance, pre-production testing |
| Production | `main` | `trizel.ai` | Live production environment |

Each environment has its own:
- Vercel project/deployment
- Supabase project instance
- Set of environment variables and secrets

## Vercel Deployment

### Automatic Deployments

Configured in `.github/workflows/deploy.yml`. On push to `main`, `qa`, or `develop`, the workflow triggers a Vercel deploy hook:

```yaml
name: Deploy to Vercel
on:
  push:
    branches: [main, qa, develop]

jobs:
  deploy:
    environment: ${{ github.ref_name == 'main' && 'Production' || github.ref_name == 'qa' && 'qa' || 'develop' }}
    steps:
      - name: Trigger Vercel Deploy Hook
        run: |
          curl -s -o /dev/null -w "%{http_code}" -X POST "${{ secrets.VERCEL_DEPLOY_HOOK }}"
```

Each environment has its own `VERCEL_DEPLOY_HOOK` secret configured in GitHub.

### Concurrency Control

Deploy workflows use `cancel-in-progress: true` to ensure only the latest push triggers a build:

```yaml
concurrency:
  group: deploy-${{ github.ref }}
  cancel-in-progress: true
```

### Manual Deployment

The workflow also supports `workflow_dispatch` for manual deployments to any environment.

## Supabase Migration Deployment

### Automatic Migration Push

Configured in `.github/workflows/supabase-deploy.yml`. Migrations are automatically applied when changes are detected in `apps/web/supabase/migrations/**`:

```yaml
name: Deploy Supabase Migrations & Edge Functions
on:
  push:
    branches: [main, qa, develop]
    paths:
      - 'apps/web/supabase/migrations/**'
      - 'apps/web/supabase/functions/**'

jobs:
  migrations:
    steps:
      - uses: supabase/setup-cli@v1
      - name: Link Supabase project
        run: supabase link --project-ref ${{ secrets.SUPABASE_PROJECT_ID }}
      - name: Apply migrations
        run: supabase db push
```

**Important:** The migration workflow uses `cancel-in-progress: false` to prevent partial migration application.

### Required Secrets

Each environment needs these GitHub secrets:
- `SUPABASE_PROJECT_ID` -- The Supabase project reference ID
- `SUPABASE_ACCESS_TOKEN` -- Personal access token for Supabase CLI
- `SUPABASE_DB_PASSWORD` -- Database password

### Edge Functions

Edge functions are also deployed automatically when changes are detected in `apps/web/supabase/functions/**`.

## Local Development

### Starting the Application

```bash
# Start all apps (web + dev-tool)
pnpm dev

# Start only the web app (port 3000)
pnpm --filter web dev

# Start dev tools (port 3010)
pnpm --filter dev-tool dev
```

### Starting Local Supabase

```bash
# Start Supabase services locally
pnpm supabase:web:start

# This starts:
# - PostgreSQL on port 54322
# - API on port 54321
# - Studio on port 54323
# - Inbucket (email) on port 54324
# - Analytics on port 54327
```

### Local Development URLs

| Service | URL |
|---------|-----|
| Web app | `http://localhost:3000` |
| Dev tools | `http://localhost:3010` |
| Supabase Studio | `http://localhost:54323` |
| Supabase API | `http://localhost:54321` |
| Email inbox (Inbucket) | `http://localhost:54324` |

## Environment Variables

### Public Variables (exposed to client)

| Variable | Description | Example |
|----------|-------------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase API URL | `http://localhost:54321` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anonymous key | `eyJ...` |
| `NEXT_PUBLIC_SITE_URL` | Application base URL | `http://localhost:3000` |
| `NEXT_PUBLIC_PRODUCT_NAME` | Product name for emails | `Trizel` |
| `NEXT_PUBLIC_DEFAULT_LOCALE` | Default language | `en` |
| `NEXT_PUBLIC_ENABLE_*` | Feature flags (see below) | `true` / `false` |

### Server-Only Variables

| Variable | Description |
|----------|-------------|
| `SUPABASE_SERVICE_ROLE_KEY` | Admin API key (bypasses RLS) |
| `EMAIL_SENDER` | From address for transactional emails |
| `MAILER_PROVIDER` | Email provider (`resend`, `nodemailer`, etc.) |
| `RESEND_API_KEY` | API key for Resend email service |
| `GEMINI_API_KEY` | Google Gemini API key for AI features |

## Feature Flags

Feature flags are defined in `apps/web/config/feature-flags.config.ts` and controlled via `NEXT_PUBLIC_ENABLE_*` environment variables:

| Flag | Default | Description |
|------|---------|-------------|
| `enableSignup` | `false` | Public signup (false = invite-only) |
| `enableThemeToggle` | `true` | Dark/light theme switcher |
| `enableAccountDeletion` | `false` | Allow personal account deletion |
| `enableTeamDeletion` | `false` | Allow team account deletion |
| `enableTeamAccounts` | `true` | Enable team/org accounts |
| `enableTeamCreation` | `true` | Allow users to create teams |
| `enablePersonalAccountBilling` | `false` | Personal billing features |
| `enableTeamAccountBilling` | `false` | Team billing features |
| `enableNotifications` | `true` | In-app notifications |
| `realtimeNotifications` | `false` | Real-time notification updates |
| `enableVersionUpdater` | `false` | Version update checker |
| `enablePricing` | `false` | Marketing pricing page |
| `enableFaq` | `false` | FAQ page |
| `enableEnhancedInvoiceExtraction` | `true` | Enhanced invoice AI features |
| `enableCookieConsent` | `false` | GDPR cookie consent banner |
| `enableClarity` | `false` | Microsoft Clarity analytics |

## Migration Workflow

### Creating a New Migration

```bash
# 1. Create migration file
pnpm --filter web supabase migration new descriptive_name
# Creates: apps/web/supabase/migrations/[timestamp]_descriptive_name.sql

# 2. Write SQL into the migration file
# (only schema changes, NOT test data)

# 3. Apply migration locally
pnpm --filter web supabase db push

# 4. Generate TypeScript types
pnpm supabase:web:typegen

# 5. Commit and push
# CI automatically applies to the target environment
```

### Schema-Based Workflow (Alternative)

For larger changes, use the schema files approach:

```bash
# 1. Create/edit schema in apps/web/supabase/schemas/XX-name.sql
# 2. Stop Supabase
pnpm supabase:web:stop
# 3. Generate diff migration
pnpm --filter web run supabase:db:diff -f filename
# 4. Restart
pnpm supabase:web:start
# 5. Generate types
pnpm supabase:web:typegen
```

### CRITICAL WARNING

**NEVER run these commands on ANY environment:**

```bash
# DO NOT RUN - destroys all data:
pnpm supabase:web:reset
pnpm supabase:web:db:reset
supabase db reset
```

These commands destroy ALL data including user accounts, uploaded files, and configuration. There is no undo. The schema files + migrations approach means you should never need to reset.

### Migration Conflicts Between Developers

If two developers create migrations with overlapping timestamps:

```bash
# Mark conflicting migration as reverted (metadata only, does not revert schema)
supabase migration repair --status reverted [timestamp]

# Then recreate the migration with a new timestamp
pnpm --filter web supabase migration new corrected_name
```

## Type Generation

After any schema change, regenerate TypeScript types:

```bash
pnpm supabase:web:typegen
```

This updates:
- `apps/web/lib/database.types.ts` (app-specific)
- `packages/supabase/src/database.types.ts` (shared package)

Always use generated types via:

```typescript
import { Tables } from '@kit/supabase/database';
type Account = Tables<'accounts'>;
```

## Other CI Workflows

| Workflow | File | Purpose |
|----------|------|---------|
| CodeQL | `.github/workflows/codeql.yml` | Security analysis |
| Branch Guard | `.github/workflows/branch-guard.yml` | Branch protection rules |
| Main Workflow | `.github/workflows/workflow.yml` | Lint, typecheck, test |
| Notion Sync | `.github/workflows/notion-sync.yml` | Sync with Notion workspace |

## Key Files Summary

| Purpose | Path |
|---------|------|
| Vercel deploy workflow | `.github/workflows/deploy.yml` |
| Supabase deploy workflow | `.github/workflows/supabase-deploy.yml` |
| Feature flags config | `apps/web/config/feature-flags.config.ts` |
| Supabase config | `apps/web/supabase/config.toml` |
| Database types (app) | `apps/web/lib/database.types.ts` |
| Database types (shared) | `packages/supabase/src/database.types.ts` |
| Middleware | `apps/web/proxy.ts` |
