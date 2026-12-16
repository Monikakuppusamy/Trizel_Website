# Makerkit SaaS Starter

## Tech Stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **Supabase** (Postgres, Auth, Storage)
- **Tailwind CSS 4** + Shadcn UI
- **Turborepo** monorepo

## Monorepo Structure

| Directory | Purpose | Details |
|-----------|---------|---------|
| `apps/web` | Main Next.js app | See `apps/web/AGENTS.md` |
| `apps/web/supabase` | Database schemas & migrations | See `apps/web/supabase/AGENTS.md` |
| `apps/e2e` | Playwright E2E tests | See `apps/e2e/AGENTS.md` |
| `packages/ui` | UI components (@kit/ui) | See `packages/ui/AGENTS.md` |
| `packages/design-tokens` | Design tokens and the check that enforces them | See `docs/design-system/DESIGN_SYSTEM.md` |
| `packages/supabase` | Supabase clients | See `packages/supabase/AGENTS.md` |
| `packages/next` | Next.js utilities | See `packages/next/AGENTS.md` |
| `packages/features` | Feature packages | See `packages/features/AGENTS.md` |

## Multi-Tenant Architecture

- **Personal Accounts**: `auth.users.id = accounts.id`
- **Team Accounts**: Shared workspaces with members, roles, permissions
- Data links to accounts via `account_id` foreign key

## Essential Commands

```bash
pnpm dev                          # Start development
pnpm supabase:web:start           # Start local Supabase
# ⚠️ NEVER run `pnpm supabase:web:reset` — it DELETES ALL DATA (see CLAUDE.md)
pnpm supabase:web:typegen         # Generate TypeScript types
pnpm typecheck                    # Type check
pnpm lint:fix                     # Fix linting
pnpm format:fix                   # Format code
```

## Key Patterns (Quick Reference)

| Pattern | Import | Details |
|---------|--------|---------|
| Server Actions | `enhanceAction` from `@kit/next/actions` | `packages/next/AGENTS.md` |
| Route Handlers | `enhanceRouteHandler` from `@kit/next/routes` | `packages/next/AGENTS.md` |
| Server Client | `getSupabaseServerClient` from `@kit/supabase/server-client` | `packages/supabase/AGENTS.md` |
| UI Components | `@kit/ui/{component}` | `packages/ui/AGENTS.md` |
| Translations | `Trans` from `@kit/ui/trans` | `packages/ui/AGENTS.md` |
| Design system | tokens in `packages/design-tokens` | `docs/design-system/DESIGN_SYSTEM.md` |

## Design system (zero tolerance)

Every screen, email and document follows `docs/design-system/DESIGN_SYSTEM.md`. In short:

- Colours, fonts and sizes come from the tokens in `packages/design-tokens`. Use Tailwind semantic classes (`bg-background`, `text-muted-foreground`) or a variable (`text-[var(--ok-ink)]` for status)
- Never a hex or `rgb()` value, a named colour (`white`, `red`) as a colour value, a raw palette class (`bg-white`, `text-gray-500`), a gradient, a blur, or a font family in code
- One accent (`--trizel-blue`). Green, amber and red mean status only (Info is drawn in the accent). Identifiers use `font-mono`, which is Inter with tabular numerals
- Reuse an existing component; UI pull requests carry before and after screenshots

## Authorization

- **RLS enforces access control** - no manual auth checks needed with standard client
- **Admin client** (`getSupabaseServerAdminClient`) bypasses RLS - use sparingly with manual validation
- **Domestic module tables** (`domestic/`, `*_dom###_*.sql`) also need restrictive write gates keyed on the service's permission, a `revoke truncate on table public.<t> from anon, authenticated;` on record in a domestic migration (RLS does not govern TRUNCATE), and an issued customer invoice is sealed by trigger: see `domestic/docs/isolation-convention.md` sections 2.2 and 2.3

## Verification

After implementation, always run:
1. `pnpm typecheck`
2. `pnpm lint:fix`
3. `pnpm format:fix`
4. `node packages/design-tokens/scripts/check-design-tokens.mjs` (the design-system check)
5. Run code quality reviewer agent