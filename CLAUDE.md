# CLAUDE.md

This file provides guidance to Claude Code when working with code in this repository.

### Core Technologies

- **Next.js 16** with App Router and Turbopack
- **Supabase** for database, auth, and storage
- **React 19** with React Compiler
- **TypeScript** with strict configuration
- **Tailwind CSS 4** for styling
- **Turborepo** for monorepo management

### Monorepo Structure

- @apps/web - Main Next.js SaaS application
- @apps/dev-tool - Development utilities (port 3010)
- @apps/e2e - Playwright end-to-end tests
- @packages/ - Shared packages and utilities
- @tooling/ - Build tools and development scripts

### Multi-Tenant Architecture

**Personal Accounts**: Individual user accounts (auth.users.id = accounts.id)
**Team Accounts**: Shared workspaces with members, roles, and permissions

Data associates with accounts via foreign keys for proper access control.

## Essential Commands

### Development Workflow

```bash
pnpm dev                    # Start all apps
pnpm --filter web dev       # Main app (port 3000)
pnpm --filter dev-tool dev  # Dev tools (port 3010)
pnpm build                  # Build all apps
```

### Database Operations

```bash
# ⚠️ CRITICAL WARNING: NEVER RUN RESET COMMANDS ⚠️
# DO NOT RUN: pnpm supabase:web:reset - This will DELETE ALL DATA
# DO NOT RUN: pnpm supabase:web:db:reset - This will DELETE ALL DATA

pnpm supabase:web:start     # Start Supabase locally
pnpm supabase:web:typegen   # Generate TypeScript types
pnpm --filter web supabase:db:diff  # Create migration
```

### Code Quality

```bash
pnpm lint && pnpm format    # Lint and format
pnpm typecheck              # Type checking
pnpm test                   # Run tests
```

## Application Structure

### Route Organization

```
app/
├── (marketing)/          # Public pages (landing, blog, docs)
├── (auth)/              # Authentication pages
├── home/
│   ├── (user)/          # Personal account context
│   └── [account]/       # Team account context ([account] = team slug)
├── admin/               # Super admin section
└── api/                 # API routes
```

No route segment may be named for debugging or testing (`debug`, `test`, `seed`, `e2e`, `dbg`, `dev`, `mock`,
`sandbox`, `playground`, `scratch`, matched on word stems and across camelCase, dots and percent-escapes), and
no `preview` or `previews` segment may appear (one allow-listed feature route excepted), nor a non-ASCII name, a symlink, or a `pages/` directory. `apps/web/scripts/check-no-debug-routes.mjs` runs before every
`next build` and in CI (`no-debug-routes.yml`) and fails the build (TRZ-315). Keep test helpers in private folders (`_lib/`, `__tests__/`).

Two more checks run before `next build` (TRZ-533): `apps/web/scripts/check-required-env.mjs` fails a build on Vercel or in CI
when a setting the tracked `.env.production` would fill is missing from the environment, and
`apps/web/scripts/check-push-path.mjs` fails on a seed or demo file in `apps/web/supabase/migrations/` (seeds go in
`apps/web/supabase/seeds/`). See `docs/infra/01-devops.md` section 5.

Key Examples:

- Marketing layout: @apps/web/app/(marketing)/layout.tsx
- Personal dashboard: @apps/web/app/home/(user)/page.tsx
- Team workspace: @apps/web/app/home/[account]/page.tsx
- Admin section: @apps/web/app/admin/page.tsx

### Component Organization

- **Route-specific**: Use \_components/ directories
- **Route utilities**: Use \_lib/ for client, \_lib/server/ for server-side
- **Global components**: Root-level directories

Example:

- Team components: @apps/web/app/home/[account]/\_components/
- Team server utils: @apps/web/app/home/[account]/\_lib/server/
- Marketing components: @apps/web/app/(marketing)/\_components/

## Database Guidelines

### Security & RLS Implementation

**Critical Security Guidelines - Read Carefully! ⚠️**

#### Database Security Fundamentals

- **Always enable RLS** on new tables unless explicitly instructed otherwise
- **NEVER use SECURITY DEFINER functions** without explicit access controls - they bypass RLS entirely
- **Always use security_invoker=true for views** to maintain proper access control
- **Storage buckets MUST validate access** using account_id in the path structure. See @apps/web/supabase/schemas/16-storage.sql for proper implementation.
- **Use locks if required**: Database locks prevent race conditions and timing attacks in concurrent operations. Make sure to take these into account for all database operations.
- **Domestic module tables** (`domestic/`, migrations `*_dom###_*.sql`): tenant isolation is not enough. A table `authenticated` can write needs one restrictive policy per command keyed on the permission the service asserts (`<table>_write_gate_insert|update|delete`, `trz_may_see`), or a reasoned entry in `UNGATED` in `domestic/packages/domain/tests/writeGates.integration.test.ts`, which fails the clean room otherwise. An issued customer invoice is sealed by trigger (`FN013`/`FN014`); correct it with a credit note. A domestic table also carries `revoke truncate on table public.<t> from anon, authenticated;` in a domestic migration, because TRUNCATE is a table privilege that RLS does not govern and the same census fails by name without it (dom129). See `domestic/docs/isolation-convention.md` sections 2.2 and 2.3.

#### Security Definer Function - Dangerous Pattern ❌

```sql
-- NEVER DO THIS - Allows any authenticated user to call function
CREATE OR REPLACE FUNCTION public.dangerous_function()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER AS $
BEGIN
  -- This bypasses all RLS policies!
  DELETE FROM sensitive_table; -- Anyone can call this!
END;
$;
GRANT EXECUTE ON FUNCTION public.dangerous_function() TO authenticated;
```

#### Security Definer Function - Safe Pattern ✅

```sql
-- ONLY use SECURITY DEFINER with explicit access validation
CREATE OR REPLACE FUNCTION public.safe_admin_function(target_account_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = '' AS $
BEGIN
  -- MUST validate caller has permission FIRST
  IF NOT public.is_account_owner(target_account_id) THEN
    RAISE EXCEPTION 'Access denied: insufficient permissions';
  END IF;

  -- Now safe to proceed with elevated privileges
  -- Your admin operation here
END;
$;
```

#### Existing Helper Functions - Use These! 📚

**DO NOT recreate these functions - they already exist:**

```sql
-- Account Access Control
public.has_role_on_account(account_id, role?)     -- Check team membership
public.has_permission(user_id, account_id, permission)  -- Check permissions
public.is_account_owner(account_id)               -- Verify ownership
public.has_active_subscription(account_id)        -- Subscription status
public.is_team_member(account_id, user_id)        -- Direct membership check
public.can_action_account_member(target_account_id, target_user_id) -- Member action rights

-- Administrative Functions
public.is_super_admin()                           -- Super admin check
public.is_aal2()                                  -- MFA verification
public.is_mfa_compliant()                         -- MFA compliance

-- Configuration
public.is_set(field_name)                         -- Feature flag checks
```

Always check @apps/web/supabase/schemas/ before creating new functions!

#### RLS Policy Best Practices ✅

```sql
-- Proper RLS using existing helper functions
CREATE POLICY "notes_read" ON public.notes FOR SELECT
  TO authenticated USING (
    account_id = (select auth.uid()) OR
    public.has_role_on_account(account_id)
  );

-- For operations requiring specific permissions
CREATE POLICY "notes_manage" ON public.notes FOR ALL
  TO authenticated USING (
    public.has_permission(auth.uid(), account_id, 'notes.manage'::app_permissions)
  );
```

### Schema Management Workflow

1. Create schemas in @apps/web/supabase/schemas/ as `<number>-<name>.sql`
2. After changes: `pnpm supabase:web:stop`
3. Run: `pnpm --filter web run supabase:db:diff -f <filename>`
4. Restart: `pnpm supabase:web:start` (⚠️ NEVER run reset - it deletes all data!)
5. Generate types: `pnpm supabase:web:typegen`

### Migration Workflow (Creating New Tables/Changes)

**⚠️ CRITICAL - NEVER run these commands:**
- `pnpm supabase:web:reset` - Destroys all data
- `pnpm supabase:web:db:reset` - Destroys all data
- Any command that resets or destroys the database

**✅ Correct Migration Workflow:**

1. **Create Migration File** - Ask user to run:
   ```bash
   pnpm --filter web supabase migration new <descriptive_name>
   ```
   Example: `pnpm --filter web supabase migration new create_bulk_validation_batches`

2. **Write Migration SQL** - Write SQL into the created file at:
   `/apps/web/supabase/migrations/[timestamp]_<name>.sql`

3. **Apply Migration** - Ask user to run:
   ```bash
   pnpm --filter web supabase db push
   ```

4. **Generate Types** - Ask user to run:
   ```bash
   pnpm supabase:web:typegen
   ```

**Available app_permissions enum values** (check `schemas/51-inaudit-permissions.sql`):
- `invoices.view`, `invoices.process`, `invoices.approve`, `invoices.admin`
- `rate_cards.view`, `rate_cards.manage`
- `carriers.view`, `carriers.manage`
- `organizations.view`, `organizations.manage`
- `email_settings.view`, `email_settings.manage`
- `reports.view`, `reports.export`

Key schema files:

- Accounts: @apps/web/supabase/schemas/03-accounts.sql
- Memberships: @apps/web/supabase/schemas/05-memberships.sql
- Permissions: @apps/web/supabase/schemas/06-roles-permissions.sql

### IMPORTANT: Migrations vs Seed Data

**NEVER put development-only data in migrations!**

- **Migrations** (@apps/web/supabase/migrations/): Schema changes only - these run in production
- **Seed Data** (@apps/web/supabase/seed.sql): Test data, webhooks for local dev - never runs in production

Examples:
- ✅ Migration: CREATE TABLE, ALTER TABLE, CREATE FUNCTION
- ❌ Migration: INSERT sample data, CREATE local webhooks
- ✅ Seed: INSERT test users, CREATE local webhooks, INSERT sample invoices

**Webhooks specifically**:
- Local development: Define in seed.sql pointing to `http://host.docker.internal:3000`
- Production: Create manually in Supabase Dashboard with production URLs

### Type Generation

```typescript
import { Tables } from '@kit/supabase/database';

type Account = Tables<'accounts'>;
```

Always prefer inferring types from generated Database types.

## Development Patterns

### Data Fetching Strategy

**Quick Decision Framework:**

- **Server Components**: Default choice for initial data loading
- **Client Components**: For interactive features requiring hooks or real-time updates
- **Admin Client**: Only for bypassing RLS (rare cases - requires manual auth/authorization)
- **More than 1,000 rows**: PostgREST cuts every response at 1,000 rows and says nothing. A query that can match more
  pages for the screen (`.range`), counts in the database (`head: true`), or reads every row with `fetchAllRows`
  (`apps/web/lib/server/fetch-all-rows.ts`) and shows `truncated` with `ListCutNotice`. See
  [`docs/application/06-row-cap.md`](docs/application/06-row-cap.md) (TRZ-359)

#### Server Components (Preferred) ✅

```typescript
import { getSupabaseServerClient } from '@kit/supabase/server-client';

async function NotesPage() {
  const client = getSupabaseServerClient();
  const { data, error } = await client.from('notes').select('*');

  if (error) return <ErrorMessage error={error} />;
  return <NotesList notes={data} />;
}
```

**Key Insight**: Server Components automatically inherit RLS protection - no additional authorization checks needed!

#### Client Components (Interactive) 🖱️

```typescript
'use client';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import { useQuery } from '@tanstack/react-query';

function InteractiveNotes() {
  const supabase = useSupabase();
  const { data, isLoading } = useQuery({
    queryKey: ['notes'],
    queryFn: () => supabase.from('notes').select('*')
  });

  if (isLoading) return <Spinner />;
  return <NotesList notes={data} />;
}
```

#### Performance Optimization - Parallel Data Fetching 🚀

**Sequential (Slow) Pattern ❌**

```typescript
async function SlowDashboard() {
  const userData = await loadUserData();
  const notifications = await loadNotifications();
  const metrics = await loadMetrics();
  // Total time: sum of all requests
}
```

**Parallel (Optimized) Pattern ✅**

```typescript
async function FastDashboard() {
  // Execute all requests simultaneously
  const [userData, notifications, metrics] = await Promise.all([
    loadUserData(),
    loadNotifications(),
    loadMetrics()
  ]);
  // Total time: longest single request

  return <Dashboard user={userData} notifications={notifications} metrics={metrics} />;
}
```

**Performance Impact**: Parallel fetching can reduce page load time by 60-80% for multi-data pages!

### Authorization Patterns - Critical Understanding 🔐

#### RLS-Protected Data Fetching (Standard) ✅

```typescript
async function getUserNotes(userId: string) {
  const client = getSupabaseServerClient();

  // RLS automatically ensures user can only access their own notes
  // NO additional authorization checks needed!
  const { data } = await client.from('notes').select('*').eq('user_id', userId); // RLS validates this automatically

  return data;
}
```

#### Admin Client Usage (Dangerous - Rare Cases Only) ⚠️

```typescript
async function adminGetUserNotes(userId: string) {
  const adminClient = getSupabaseServerAdminClient();

  // CRITICAL: Manual authorization required - bypasses RLS!
  const currentUser = await getCurrentUser();
  if (!(await isSuperAdmin(currentUser))) {
    throw new Error('Unauthorized: Admin access required');
  }

  // Additional validation: ensure current admin isn't targeting themselves
  if (currentUser.id === userId) {
    throw new Error('Cannot perform admin action on own account');
  }

  // Now safe to proceed with admin privileges
  const { data } = await adminClient
    .from('notes')
    .select('*')
    .eq('user_id', userId);

  return data;
}
```

**Rule of thumb**: If using standard Supabase client, trust RLS. If using admin client, validate everything manually.

### Server Actions Implementation

Always use `enhanceAction` from @packages/next/src/actions/index.ts:

```typescript
'use server';

import { enhanceAction } from '@kit/next/actions';

export const createNoteAction = enhanceAction(
  async function (data, user) {
    // data is validated, user is authenticated
    return { success: true };
  },
  {
    auth: true,
    schema: CreateNoteSchema,
  },
);
```

Example server actions:

- Team billing: @apps/web/app/home/[account]/billing/\_lib/server/server-actions.ts
- Personal settings: @apps/web/app/home/(user)/settings/\_lib/server/server-actions.ts

### Forms with React Hook Form & Zod

```typescript
// 1. Schema in separate file
export const CreateNoteSchema = z.object({
  title: z.string().min(1),
  content: z.string().min(1),
});

// 2. Client component with form
'use client';
const form = useForm({
  resolver: zodResolver(CreateNoteSchema),
});

const onSubmit = (data) => {
  startTransition(async () => {
    await toast.promise(createNoteAction(data), {
      loading: 'Creating...',
      success: 'Created!',
      error: 'Failed!',
    });
  });
};
```

Form examples:

- Contact form: @apps/web/app/(marketing)/contact/\_components/contact-form.tsx
- Verify OTP form: @packages/otp/src/components/verify-otp-form.tsx

### Route Handlers (API Routes)

Use `enhanceRouteHandler` from @packages/next/src/routes/index.ts:

```typescript
import { enhanceRouteHandler } from '@kit/next/routes';

export const POST = enhanceRouteHandler(
  async function ({ body, user, request }) {
    // body is validated, user available if auth: true
    return NextResponse.json({ success: true });
  },
  {
    auth: true,
    schema: ZodSchema,
  },
);
```

## React & TypeScript Best Practices

### TS

- Write clean, clear, well-designed, explicit Typescript
- Use implicit type inference, unless impossible
- `any` and `unknown` are a code smell and must justified if used
- Handle errors gracefully using try/catch and appropriate error types. 

### Components

- Use functional components with TypeScript
- Always use 'use client' directive for client components
- Destructure props with proper TypeScript interfaces
- Name files to match component name (e.g., user-profile.tsx)

### Conditional Rendering

Use the `If` component from @packages/ui/src/makerkit/if.tsx:

```tsx
import { If } from '@kit/ui/if';

<If condition={isLoading} fallback={<Content />}>
  <Spinner />
</If>

// With type inference
<If condition={error}>
  {(err) => <ErrorMessage error={err} />}
</If>
```

### Testing Attributes

```tsx
<button data-test="submit-button">Submit</button>
<div data-test="user-profile" data-user-id={user.id}>Profile</div>
```

### Internationalization

Always use `Trans` component from @packages/ui/src/makerkit/trans.tsx:

```tsx
import { Trans } from '@kit/ui/trans';

<Trans
  i18nKey="user:welcomeMessage"
  values={{ name: user.name }}
/>

// With HTML elements
<Trans
  i18nKey="terms:agreement"
  components={{
    TermsLink: <a href="/terms" className="underline" />,
  }}
/>
```

Adding new languages:

1. Add language code to @apps/web/lib/i18n/i18n.settings.ts
2. Create translation files in @apps/web/public/locales/[new-language]/
3. Copy structure from English files

Translation files: @apps/web/public/locales/<locale>/<namespace>.json

## Security Guidelines 🛡️

### Authentication & Authorization

- Authentication enforced by middleware
- Authorization handled by RLS at database level
- Avoid defensive code - use RLS instead
- For admin client usage, enforce both authentication and authorization

### Data Passing

- **Never pass sensitive data** to Client Components
- **Never expose server environment variables** to client (unless prefixed with NEXT_PUBLIC)
- Always validate user input

### OTP for Sensitive Operations

Use one-time tokens from @packages/otp/src/api/index.ts:

```tsx
import { VerifyOtpForm } from '@kit/otp/components';

<VerifyOtpForm
  purpose="account-deletion"
  email={user.email}
  onSuccess={(otp) => {
    // Proceed with verified operation
  }}
/>;
```

### Super Admin Protection

For admin routes, use `AdminGuard` from @packages/features/admin/src/components/admin-guard.tsx:

```tsx
import { AdminGuard } from '@kit/admin/components/admin-guard';

export default AdminGuard(AdminPageComponent);
```

## UI Components 🎨

### Core UI Library

Import from @packages/ui/src/:

```tsx
// Shadcn components
import { Button } from '@kit/ui/button';
import { Card } from '@kit/ui/card';
// Makerkit components
import { If } from '@kit/ui/if';
import { ProfileAvatar } from '@kit/ui/profile-avatar';
import { toast } from '@kit/ui/sonner';
import { Trans } from '@kit/ui/trans';
```

### Styling and the design system

Read [`docs/design-system/DESIGN_SYSTEM.md`](docs/design-system/DESIGN_SYSTEM.md) before you build any screen. Every screen,
email and generated document follows the Trizel design system, with zero tolerance. The tokens are in
`packages/design-tokens/tokens.json`, and `node packages/design-tokens/scripts/check-design-tokens.mjs` must pass.

- Use Tailwind semantic classes (`bg-background`, `text-muted-foreground`, `border-border`, `bg-card`) and `cn()` from @kit/ui/cn
- For a status colour use the variable: `text-[var(--ok-ink)]`, `bg-[var(--ok-wash)]`, `border-[var(--ok-border)]` (also `warn`, `error`)
- NEVER write a hex, `rgb()`, `hsl()` or `oklch()` value, a named colour (`color: white`, `fill="red"`), a raw palette class (`bg-white`, `text-gray-500`, `bg-blue-600`), a gradient, a blur (`backdrop-blur`), or a font family in code
- One accent (`--trizel-blue`). Green, amber and red mean status only (Info is drawn in the accent). Identifiers (LR, MAWB, flight numbers) use `font-mono`, which is Inter with tabular numerals
- Emails, PDFs and generated documents cannot read CSS variables: import the literals from `@kit/design-tokens/tokens` (add the workspace dependency and the `INTERNAL_PACKAGES` entry in `apps/web/next.config.mjs` if it is not wired yet)
- Reuse an existing component. If none fits, add it to the shared set first. A UI pull request carries before and after screenshots

## Workspace Contexts 🏢

### Personal Account Context (@apps/web/app/home/(user))

```tsx
import { useUserWorkspace } from '@kit/accounts/hooks/use-user-workspace';

function PersonalComponent() {
  const { user, account } = useUserWorkspace();
  // Personal account data
}
```

Context provider: @packages/features/accounts/src/components/user-workspace-context-provider.tsx

### Team Account Context (@apps/web/app/home/[account])

```tsx
import { useTeamAccountWorkspace } from '@kit/team-accounts/hooks/use-team-account-workspace';

function TeamComponent() {
  const { account, user, accounts } = useTeamAccountWorkspace();
  // Team account data with permissions
}
```

Context provider: @packages/features/team-accounts/src/components/team-account-workspace-context-provider.tsx

## Error Handling & Logging 📊

### Structured Logging

Use logger from @packages/shared/src/logger/logger.ts:

```typescript
import { getLogger } from '@kit/shared/logger';

async function myServerAction() {
  const logger = await getLogger();
  const ctx = { name: 'myOperation', userId: user.id };

  try {
    logger.info(ctx, 'Operation started');
    // ...
  } catch (error) {
    logger.error({ ...ctx, error }, 'Operation failed');
    // handle error
  }
}
```

## API Services

### Account Services

- Personal accounts API: @packages/features/accounts/src/server/api.ts
- Team accounts API: @packages/features/team-accounts/src/server/api.ts
- Admin service: @packages/features/admin/src/lib/server/services/admin.service.ts

### Billing Services

- Personal billing: @apps/web/app/home/(user)/billing/\_lib/server/user-billing.service.ts
- Team billing: @apps/web/app/home/[account]/billing/\_lib/server/team-billing.service.ts
- Per-seat billing: @packages/features/team-accounts/src/server/services/account-per-seat-billing.service.ts

## Key Configuration Files

- **Feature flags**: @apps/web/config/feature-flags.config.ts
- **i18n settings**: @apps/web/lib/i18n/i18n.settings.ts
- **Supabase config**: @apps/web/supabase/config.toml
- **Middleware**: @apps/web/proxy.ts

## Documentation Guidelines

### Documentation Location
- **The consolidated documentation set lives in `/docs`** — start at [`docs/README.md`](docs/README.md).
  It is organised into `business/`, `application/`, `database/`, `infra/`, `runbooks/` and `reference/`.
- Keep docs updated **in the same PR as the code** (see `.github/pull_request_template.md`).
- Place new docs in the appropriate `/docs` subfolder; do not create ad-hoc `.md` files in the repo root.

### Existing Documentation
The authoritative, maintained set is indexed at [`docs/README.md`](docs/README.md):
- `docs/00-getting-started.md` — developer onboarding
- `docs/design-system/DESIGN_SYSTEM.md` — the design system: tokens, the ten rules, and how they are enforced
- `docs/business/` — per-module functional specs (accounts/RBAC, rate cards, invoice audit,
  shipments/PO, billing, charge codes/templates/tax, admin, tasks/notifications)
- `docs/application/` — architecture, API reference, testing, service boundaries
- `docs/database/01-data-model.md` — data model (migrations are the source of truth, not `schemas/`)
- `docs/infra/01-devops.md` — environments, deploy, crons, integrations, feature flags
- `docs/runbooks/environments.md` — each environment's project, who holds each key, promotion steps, recovery
- `docs/reference/` — glossary, diagrams, troubleshooting

Older point-in-time notes have been archived to `docs/legacy/` (historical, **not** maintained — verify
against current code before relying on them).

### Documentation Maintenance (REQUIRED)

**Keep documentation in lock-step with the code.** Whenever you **implement a feature**, change a
workflow / permission / table / migration / cron / integration, or **fix a bug that changes documented
behaviour**, you MUST update the relevant Markdown **in the same change** — an update is not complete
until its docs are updated.

- **Human docs in `/docs`** — update the doc that owns the area and bump its **"Last reviewed"** date.
  Which doc: feature → `docs/business/*`; route/endpoint → `docs/application/02-api-reference.md`;
  code structure → `docs/application/01-architecture.md`; schema/table/enum → `docs/database/01-data-model.md`;
  env / cron / deploy / integration → `docs/infra/01-devops.md`; new domain term → `docs/reference/glossary.md`.
- **`CLAUDE.md` / `AGENTS.md`** — if you change a **convention, command, path, pattern, dependency
  version, or config**, update the affected instructions file(s) too, and keep the root vs nested files
  consistent with each other.
- The `.github/pull_request_template.md` checklist enforces this on every PR.

## Quick Reference Checklist ✅

### Development Workflow

- [ ] Enable RLS on new tables
- [ ] Generate TypeScript types after schema changes and infer types from these
- [ ] Implement proper error handling with logging
- [ ] Use Zod schemas for parsing all user input (including cookies, query params, etc.)
- [ ] Add testing attributes to interactive elements
- [ ] Validate permissions before sensitive operations
