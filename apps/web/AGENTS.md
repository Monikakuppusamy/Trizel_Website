# Web Application

## Route Organization

```
app/
├── (marketing)/          # Public pages
├── (auth)/               # Authentication
├── home/                 # Authenticated routes
│   ├── (user)/           # Personal account
│   └── [account]/        # Team account (slug, not ID)
├── admin/                # Super admin
└── api/                  # API routes
```

No route segment may be named for debugging or testing (`debug`, `test`, `seed`, `e2e`, `dbg`, `dev`, `mock`,
`sandbox`, `playground`, `scratch`, matched on word stems across camelCase, dots and percent-escapes, e.g.
`api/debug-access`, `debugVendor`, `test-query`), and no `preview` or `previews` segment may appear (one allow-listed feature route excepted), nor a non-ASCII name, a symlink, or a `pages/` directory.
`scripts/check-no-debug-routes.mjs` runs before every `next build` and in CI (`no-debug-routes.yml`) and fails the build
(TRZ-315). Keep test helpers in private folders (`_lib/`, `__tests__/`), which are not served.

Two more checks run before `next build` (TRZ-533): `apps/web/scripts/check-required-env.mjs` fails a build on Vercel or in CI
when a setting the tracked `.env.production` would fill is missing from the environment, and
`apps/web/scripts/check-push-path.mjs` fails on a seed or demo file in `apps/web/supabase/migrations/` (seeds go in
`apps/web/supabase/seeds/`). See `docs/infra/01-devops.md` section 5.

## Design system

Every page follows `docs/design-system/DESIGN_SYSTEM.md` (the root `AGENTS.md` has the short version). The check is
`node packages/design-tokens/scripts/check-design-tokens.mjs`, and it must pass before you push. The marketing pages, the
email templates and the styles folder are in scope, not only the signed-in screens.

## Component Organization

- Route-specific: `_components/`
- Route utilities: `_lib/` (client), `_lib/server/` (server)

## Skills

For specialized implementation:
- `/feature-builder` - End-to-end feature implementation
- `/server-action-builder` - Server actions
- `/forms-builder` - Forms with validation
- `/navigation-config` - Adding routes and menu items

## Next.js 16 Params Pattern

```typescript
// CORRECT - await params directly
async function Page({ params }: Props) {
  const { account } = await params;
}
```

## Data Fetching

- **Server Components** (default): `getSupabaseServerClient()` - RLS enforced
- **Client Components**: `useSupabase()` hook with React Query
- **Admin Client**: Bypasses RLS - requires manual auth validation
- **More than 1,000 rows**: PostgREST cuts every response at 1,000 rows silently. Page for the screen (`.range`),
  count in the database (`head: true`), or read every row with `fetchAllRows` from `~/lib/server/fetch-all-rows`
  and show `truncated` with `ListCutNotice` (TRZ-359, `docs/application/06-row-cap.md`)

## Workspace Contexts

```typescript
// Personal: app/home/(user)
import { useUserWorkspace } from '@kit/accounts/hooks/use-user-workspace';

// Team: app/home/[account]
import { useTeamAccountWorkspace } from '@kit/team-accounts/hooks/use-team-account-workspace';
```

## Key Config Files

| Purpose | Location |
|---------|----------|
| Feature flags | `config/feature-flags.config.ts` |
| Paths | `config/paths.config.ts` |
| Personal nav | `config/personal-account-navigation.config.tsx` |
| Team nav | `config/team-account-navigation.config.tsx` |
| i18n | `lib/i18n/i18n.settings.ts` |

## Internationalization

Always use `Trans` component:

```tsx
import { Trans } from '@kit/ui/trans';
<Trans i18nKey="namespace:key" values={{ name }} />
```

## Security

- Authentication enforced by middleware
- Authorization handled by RLS
- Never pass sensitive data to Client Components
- Never expose server env vars to client
