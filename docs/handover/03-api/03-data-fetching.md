# Data Fetching

This document covers how data is fetched throughout the Trizel application: Server Components, Client Components, admin operations, and workspace contexts.

---

## Decision Framework

| Scenario | Approach | Client |
|----------|----------|--------|
| Initial page data load | Server Component | `getSupabaseServerClient()` |
| Interactive/real-time data | Client Component + React Query | `useSupabase()` hook |
| Admin operations (bypass RLS) | Server-only (admin client) | `getSupabaseServerAdminClient()` |
| User-scoped data in layout | Workspace context providers | Pre-loaded in layout |

---

## Server Component Data Fetching (Default)

Server Components are the default and preferred method for loading data. The Supabase server client automatically includes the user's JWT, so **RLS is enforced without any additional authorization code**.

### Basic Pattern

```typescript
import { getSupabaseServerClient } from '@kit/supabase/server-client';

async function InvoicesPage({ params }: { params: Promise<{ account: string }> }) {
  const { account } = await params;
  const client = getSupabaseServerClient();

  const { data: invoices, error } = await client
    .from('invoices')
    .select('*, vendor:vendor_account_id(name, slug)')
    .order('created_at', { ascending: false });

  if (error) {
    return <ErrorMessage error={error} />;
  }

  return <InvoiceList invoices={invoices} />;
}
```

**Key insight**: No permission checks needed in code -- RLS policies on the `invoices` table automatically filter to only rows the authenticated user can access.

### Parallel Data Fetching

When a page needs multiple independent data sources, always use `Promise.all()`:

```typescript
async function DashboardPage({ params }: Props) {
  const { account } = await params;
  const client = getSupabaseServerClient();

  // GOOD: Parallel fetching (total time = longest single query)
  const [invoices, rateCards, shipments] = await Promise.all([
    client.from('invoices').select('*').eq('status', 'received'),
    client.from('rate_cards').select('*').eq('status', 'active'),
    client.from('shipments').select('*').eq('status', 'in_transit'),
  ]);

  return (
    <Dashboard
      invoices={invoices.data}
      rateCards={rateCards.data}
      shipments={shipments.data}
    />
  );
}
```

```typescript
// BAD: Sequential fetching (total time = sum of all queries)
const invoices = await client.from('invoices').select('*');
const rateCards = await client.from('rate_cards').select('*');  // waits for invoices
const shipments = await client.from('shipments').select('*');   // waits for rateCards
```

Performance impact: Parallel fetching reduces page load by 60-80% for pages with 3+ queries.

### Loading Workspace Data

The team account workspace is loaded via a dedicated function that uses Supabase RPC:

```typescript
// apps/web/app/home/[account]/_lib/server/team-account-workspace.loader.ts
export async function loadTeamWorkspace(accountSlug: string) {
  const client = getSupabaseServerClient();
  const api = createTeamAccountsApi(client);
  const result = await api.getAccountWorkspace(accountSlug);

  if (result.error) {
    redirect('/home');
  }

  return result.data;
}
```

The `team_account_workspace` RPC function returns the account data, user's role, and permissions in a single database call.

---

## Client Component Data Fetching

For interactive features that need real-time updates or user-driven queries, use the Supabase client hook with React Query.

### useSupabase Hook

```typescript
'use client';

import { useSupabase } from '@kit/supabase/hooks/use-supabase';
```

This hook returns a Supabase client configured with the user's session cookies. RLS is enforced.

### With React Query (Recommended)

```typescript
'use client';

import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

function InvoiceSearch({ accountId }: { accountId: string }) {
  const supabase = useSupabase();
  const [search, setSearch] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['invoices', accountId, search],
    queryFn: async () => {
      const query = supabase
        .from('invoices')
        .select('*')
        .eq('account_id', accountId)
        .order('created_at', { ascending: false });

      if (search) {
        query.ilike('invoice_number', `%${search}%`);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
    enabled: Boolean(accountId),
  });

  if (isLoading) return <Spinner />;
  if (error) return <ErrorMessage error={error} />;
  return <InvoiceList invoices={data} />;
}
```

### Invalidating Queries After Mutations

```typescript
const queryClient = useQueryClient();

const mutation = useMutation({
  mutationFn: (data) => updateInvoiceAction(data),
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ['invoices'] });
  },
});
```

---

## Admin Client (Bypassing RLS)

The admin client uses the `service_role` key and bypasses all RLS policies. Use it only for:
- Super admin operations
- System-level operations (cron jobs, webhooks)
- Reading data before a user has membership (e.g., invitation details)

### Import

```typescript
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
```

### Usage Pattern

```typescript
async function adminGetAllAccounts() {
  // STEP 1: Verify caller is authorized (MANDATORY)
  const client = getSupabaseServerClient();
  const { data: user } = await client.auth.getUser();

  if (!user?.user?.user_metadata?.role === 'super-admin') {
    throw new Error('Unauthorized: admin access required');
  }

  // STEP 2: Now safe to use admin client
  const adminClient = getSupabaseServerAdminClient();
  const { data } = await adminClient
    .from('accounts')
    .select('*')
    .eq('is_personal_account', false);

  return data;
}
```

**Critical rule**: Always validate authorization manually before using the admin client. Without RLS, there is no safety net.

---

## Workspace Context Providers

Workspace contexts are React context providers that load account and user data in the layout and make it available to all child components.

### Personal Workspace

**Provider**: `UserWorkspaceContextProvider` (loaded in `app/home/(user)/layout.tsx`)
**Hook**: `useUserWorkspace()` from `@kit/accounts/hooks/use-user-workspace`

```typescript
'use client';

import { useUserWorkspace } from '@kit/accounts/hooks/use-user-workspace';

function PersonalSettings() {
  const { user, account } = useUserWorkspace();

  return (
    <div>
      <h1>Welcome, {account.name}</h1>
      <p>Email: {user.email}</p>
    </div>
  );
}
```

**Available data**:
- `user` -- JWT user data (id, email, metadata)
- `account` -- Personal account record (id, name, email, picture_url)

### Team Workspace

**Provider**: `TeamAccountWorkspaceContextProvider` (loaded in `app/home/[account]/layout.tsx`)
**Hook**: `useTeamAccountWorkspace()` from `@kit/team-accounts/hooks/use-team-account-workspace`

```typescript
'use client';

import { useTeamAccountWorkspace } from '@kit/team-accounts/hooks/use-team-account-workspace';

function TeamHeader() {
  const { account, user, accounts } = useTeamAccountWorkspace();

  return (
    <div>
      <h1>{account.name}</h1>
      <p>Type: {account.account_type}</p>
      <p>Your role: {user.role}</p>
      <p>You belong to {accounts.length} accounts</p>
    </div>
  );
}
```

**Available data**:
- `account` -- Team account record (id, name, slug, account_type, picture_url, subscription status)
- `user` -- Current user with role and permissions on this account
- `accounts` -- Array of all accounts the user belongs to (for the account switcher)

### When to Use Context vs Direct Fetch

- **Use context** when you need account/user data in deeply nested client components (avoids prop drilling)
- **Use direct fetch** in Server Components where you need fresh data or specific queries
- **Never use context in Server Components** -- contexts are client-side only

---

## Type Generation and Usage

After schema changes, regenerate types:

```bash
pnpm supabase:web:typegen
```

### Importing Types

```typescript
import { Tables, TablesInsert, TablesUpdate } from '@kit/supabase/database';

// Row type (what you get from SELECT)
type Invoice = Tables<'invoices'>;

// Insert type (what you pass to INSERT)
type NewInvoice = TablesInsert<'invoices'>;

// Update type (what you pass to UPDATE -- all fields optional)
type InvoiceUpdate = TablesUpdate<'invoices'>;
```

### Prefer Inferred Types

Let TypeScript infer types from query results rather than manually typing:

```typescript
// GOOD: Type is inferred from the select query
const { data } = await client
  .from('invoices')
  .select('id, invoice_number, status, vendor:vendor_account_id(name)')
  .single();
// typeof data = { id: string; invoice_number: string; status: string; vendor: { name: string } | null }

// LESS GOOD: Manual typing that may drift from schema
const invoice: Invoice = data;
```

### Custom Type for Complex Queries

For queries with joins or computed fields, define explicit types:

```typescript
type InvoiceWithVendor = Tables<'invoices'> & {
  vendor: Pick<Tables<'accounts'>, 'name' | 'slug'> | null;
};

const { data } = await client
  .from('invoices')
  .select('*, vendor:vendor_account_id(name, slug)')
  .returns<InvoiceWithVendor[]>();
```

---

## Supabase Client Factories

| Factory | Import | RLS | Usage |
|---------|--------|-----|-------|
| `getSupabaseServerClient()` | `@kit/supabase/server-client` | Enforced | Server Components, Server Actions, Route Handlers |
| `useSupabase()` | `@kit/supabase/hooks/use-supabase` | Enforced | Client Components |
| `getSupabaseServerAdminClient()` | `@kit/supabase/server-admin-client` | Bypassed | Admin operations only |

All clients except the admin client enforce RLS by passing the user's JWT with every request. The admin client uses the `service_role` key which Supabase treats as a superuser.

---

## API Service Classes

Business logic is often encapsulated in service classes that accept a Supabase client:

### Personal Accounts API

**Source**: `packages/features/accounts/src/server/api.ts`
**Factory**: `createAccountsApi(client)`

Methods: `getAccount(id)`, `getAccountWorkspace()`, `loadUserAccounts()`, `getSubscription(accountId)`, `getOrder(accountId)`, `getCustomerId(accountId)`

### Team Accounts API

**Source**: `packages/features/team-accounts/src/server/api.ts`
**Factory**: `createTeamAccountsApi(client)`

Methods: `getTeamAccount(slug)`, `getTeamAccountById(accountId)`, `getAccountWorkspace(slug)`, `getSubscription(accountId)`, `hasPermission(params)`, `getMembersCount(accountId)`, `getCustomerId(accountId)`, `getInvitation(adminClient, token)`

### Usage

```typescript
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { createTeamAccountsApi } from '@kit/team-accounts/server/api';

async function getTeamData(slug: string) {
  const client = getSupabaseServerClient();
  const api = createTeamAccountsApi(client);

  const account = await api.getTeamAccount(slug);
  const subscription = await api.getSubscription(account.id);

  return { account, subscription };
}
```
