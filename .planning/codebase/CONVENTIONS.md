# Coding Conventions

**Analysis Date:** 2026-03-25

## Naming Patterns

**Files:**
- Use kebab-case for all TypeScript/TSX files: `invoice-dashboard.tsx`, `rate-card-validation.ts`
- Route-specific directories prefixed with underscore: `_components/`, `_lib/`
- Test directories use `__tests__/` convention
- Schema SQL files use numbered prefixes: `50-inaudit-core.sql`, `51-inaudit-permissions.sql`

**Functions:**
- Use camelCase for all functions: `getInvoiceAuditTrail`, `validateInvoiceAction`
- Server actions append `Action` suffix: `validateInvoiceAction`, `getInvoiceDashboardDataAction`
- Service constructors use `create` prefix: `createRateValidationService`, `createAccountsApi`
- Boolean-returning functions use `is`/`has`/`can` prefix: `isValidUNLOCODEFormat`, `hasPermission`

**Variables:**
- Use camelCase for variables: `dashboardData`, `activeTab`
- Use UPPER_SNAKE_CASE for constants: `DEFAULT_TOLERANCE`, `TEST_ACCOUNTS`
- Prefix unused variables with underscore: `_error` (enforced by ESLint rule)

**Types:**
- Use PascalCase for types and interfaces: `InvoiceDashboardData`, `FilterState`, `TaxBreakdown`
- Interface props use component name + `Props`: `InvoiceDashboardProps`, `VerifyOtpFormProps`
- Zod schemas use PascalCase with `Schema` suffix: `ValidateInvoiceSchema`, `CreateNoteSchema`

**Components:**
- Use PascalCase for component names matching file: `InvoiceDashboard` in `invoice-dashboard.tsx`
- Export named functions (not default) for components: `export function InvoiceDashboard()`

**Database:**
- Tables use snake_case: `invoice_audit_trail`, `accounts_memberships`
- Functions use snake_case: `has_role_on_account`, `is_account_owner`
- RLS policies use descriptive snake_case: `accounts_self_update`, `accounts_memberships_read`
- Enum types use snake_case: `app_permissions`

## Code Style

**Formatting:**
- Prettier with `@kit/prettier-config` (from `tooling/prettier/index.mjs`)
- 2-space indentation, no tabs
- Single quotes
- Semicolons always
- Print width: 80 characters
- Arrow parens: always

**Linting:**
- ESLint flat config per package: `eslint.config.mjs`
- Base config: `tooling/eslint/base.js` (extends `@eslint/js` recommended + Next.js config)
- App-specific rules in `tooling/eslint/apps.js`
- Enforced: `@kit/ui/trans` instead of `react-i18next` `Trans`
- Enforced: App files must use `~/lib/database.types` not `@kit/supabase/database` for `Database` type
- Unused vars with underscore prefix are allowed: `argsIgnorePattern: '^_'`

**Import Sorting (Prettier plugin):**
1. Non-CSS imports
2. `server-only`
3. `react`
4. `react-dom`
5. `next` and `next/*`
6. `@supabase/*`
7. Third-party modules
8. `@kit/*` (internal packages)
9. `~/*` (app-specific)
10. Relative imports (`./`, `../`)

## Import Organization

**Path Aliases:**
- `~/*` maps to `./app/*` (web app routes/components)
- `~/config/*` maps to `./config/*`
- `~/components/*` maps to `./components/*`
- `~/lib/*` maps to `./lib/*`
- `@kit/*` maps to internal packages (e.g., `@kit/ui/card`, `@kit/supabase/server-client`)

**Package Imports (use these exact paths):**
```typescript
// Supabase clients
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

// UI components
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { toast } from '@kit/ui/sonner';

// Utilities
import { Trans } from '@kit/ui/trans';
import { If } from '@kit/ui/if';
import { cn } from '@kit/ui/cn';

// Server actions wrapper
import { enhanceAction } from '@kit/next/actions';
import { enhanceRouteHandler } from '@kit/next/routes';

// Workspace hooks
import { useTeamAccountWorkspace } from '@kit/team-accounts/hooks/use-team-account-workspace';
import { useUserWorkspace } from '@kit/accounts/hooks/use-user-workspace';
```

## Component Patterns

**Server Components (default):**
- No `'use client'` directive
- Use `getSupabaseServerClient()` for data fetching
- RLS enforced automatically
- Wrap with `withI18n()` for pages: `export default withI18n(PageComponent)`
- Use `async function` for data loading in the component body

**Client Components:**
- Must declare `'use client'` at file top
- Use `useSupabase()` hook with React Query for data fetching
- Use `useTransition()` for server action calls
- Destructure props with TypeScript interfaces

**Props Typing:**
```typescript
interface ComponentProps {
  accountId: string;
  accountSlug: string;
  initialData: SomeType;
}

export function Component({ accountId, accountSlug, initialData }: ComponentProps) {
```

**Conditional Rendering:**
- Use `<If>` component from `@kit/ui/if` for conditional blocks
- Use standard ternary/`&&` for simple inline conditions

**Page Component Pattern (Next.js 16):**
```typescript
interface PageProps {
  params: Promise<{ account: string }>;
}

async function Page({ params }: PageProps) {
  const { account } = await params;  // Always await params
  // ...
}

export default withI18n(Page);
```

**Parallel Data Fetching:**
```typescript
const [user, workspace] = await Promise.all([
  requireUserInServerComponent(),
  loadTeamWorkspace(account)
]);
```

## Form Patterns

**Library:** React Hook Form + Zod + `@hookform/resolvers`

**Schema Definition (separate file):**
```typescript
import { z } from 'zod';

export const ValidateInvoiceSchema = z.object({
  invoiceId: z.string().uuid(),
  accountId: z.string().uuid(),
  rateCardId: z.string().uuid().optional(),
});
```

**Server Action Integration:**
```typescript
'use server';

import { enhanceAction } from '@kit/next/actions';

export const validateInvoiceAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    // ...
    return { success: true };
  },
  {
    auth: true,
    schema: ValidateInvoiceSchema,
  },
);
```

**Client Form Submission:**
```typescript
const onSubmit = (data) => {
  startTransition(async () => {
    await toast.promise(myAction(data), {
      loading: 'Processing...',
      success: 'Done!',
      error: 'Failed!',
    });
  });
};
```

## Error Handling

**Server Actions:**
- Use `try/catch` blocks
- Log with structured logger: `getLogger()` from `@kit/shared/logger`
- Throw meaningful error messages
- Use `console.error()` for simpler cases (seen in some route-level actions)

**Client Components:**
- Use `toast.promise()` from `@kit/ui/sonner` for async operations with loading/success/error states
- Use `toast.error()` for direct error notifications

**Logging Pattern:**
```typescript
import { getLogger } from '@kit/shared/logger';

const logger = await getLogger();
const ctx = { name: 'operationName', userId: user.id };

logger.info(ctx, 'Operation started');
logger.error({ ...ctx, error }, 'Operation failed');
```

## i18n Conventions

**Translation Component:**
- Always use `<Trans>` from `@kit/ui/trans` (ESLint enforces this over `react-i18next`)
```tsx
<Trans i18nKey="namespace:key" values={{ name }} />
<Trans i18nKey="common:routes.dashboard" />
```

**Namespace Organization:**
- Default namespaces: `common`, `auth`, `account`, `teams`, `billing`, `marketing`, `admin`
- Defined in `apps/web/lib/i18n/i18n.settings.ts`
- Translation files: `apps/web/public/locales/<locale>/<namespace>.json`

**Key Naming:**
- Use colon separator: `namespace:keyPath`
- Use dot notation for nesting: `common:otp.sendVerificationCode`

**Page i18n Wrapping:**
- All page components must be wrapped: `export default withI18n(PageComponent)`
- Metadata uses server i18n: `const i18n = await createI18nServerInstance()`

## Code Organization Rules

**Route-Specific Code:**
- `_components/` - React components scoped to a route
- `_lib/` - Client-side utilities, types, schemas
- `_lib/server/` - Server-only code (actions, loaders, services)
- `_lib/server/__tests__/` - Tests for server code
- `_lib/__tests__/` - Tests for client utilities
- `_lib/schemas/` - Zod schemas and type definitions

**Shared Code Locations:**
- `apps/web/lib/` - App-wide utilities (billing, invoices, rate-cards)
- `apps/web/config/` - Feature flags, navigation, paths
- `packages/features/` - Domain logic packages (accounts, team-accounts, admin)
- `packages/ui/src/` - UI component library (shadcn + makerkit)
- `packages/shared/src/` - Cross-cutting utilities (logger)

**Server vs Client Separation:**
- Server files use `import 'server-only'` guard
- Server-only code lives in `_lib/server/` directories
- Never import server modules into client components
- Admin client (`getSupabaseServerAdminClient`) only in server code with explicit auth checks

## Database Conventions

**Schema File Numbering:**
- `00-17`: Core platform (accounts, roles, billing, etc.)
- `29-30`: Subcontractor features
- `50-56`: InAudit domain (core, permissions, RLS, functions, seed)
- `60+`: Feature additions (incoterms, approval workflow, tracking, documents)

**RLS Policy Naming:**
- Format: `<table>_<operation>` (e.g., `accounts_self_update`, `accounts_memberships_read`)
- Descriptive: `delete_team_account`, `role_permissions_read`

**Function Naming:**
- Helper functions: `public.has_role_on_account()`, `public.is_account_owner()`
- Kit-internal functions: `kit.setup_new_user()`, `kit.protect_account_fields()`
- Always set `search_path = ''` in function definitions

**Migration Workflow:**
1. Create migration: `pnpm --filter web supabase migration new <name>`
2. Write SQL in migration file
3. Apply: `pnpm --filter web supabase db push`
4. Generate types: `pnpm supabase:web:typegen`
5. NEVER run `supabase:web:reset` or `supabase:web:db:reset`

**Security Patterns:**
- Always enable RLS on new tables
- Use `public.has_role_on_account()` for team access checks
- Use `public.has_permission()` for permission-based access
- Security definer functions must validate caller permissions first
- Revoke all, then grant specific permissions to `authenticated` and `service_role`

## Testing Attributes

- Use `data-test` attribute on interactive elements: `data-test="submit-button"`
- Playwright uses `testIdAttribute: 'data-test'` (configured in `apps/e2e/playwright.config.ts`)
```tsx
<button data-test="otp-send-verification-button">Send</button>
<div data-test="otp-input">...</div>
```

---

*Convention analysis: 2026-03-25*
