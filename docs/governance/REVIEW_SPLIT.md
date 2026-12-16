# Who approves what on a pull request

Approved by Sai on 19 November 2026. The machine-readable version is `.github/CODEOWNERS`.
Where the two ever disagree, fix this page to match the file.

## The split

| Area | Owners (either may approve) | Convention |
|---|---|---|
| Database and backend: migrations, seeds, pgTAP tests, RLS and grant scripts, `apps/web/app/api/**` (not billing), crons, edge functions, server actions (`_lib/server`), `domestic/packages/domain`, `actions`, `demo-api`, `domestic/scripts`, server-side data access in `apps/web/lib` | Vishnu and Monika | Vishnu approves other people's PRs here. Monika approves Vishnu's own. |
| Web app layer: pages and components in `apps/web/app`, `packages/ui`, `apps/web/config`, `domestic/packages/ui-harness`, i18n | Monika and Vishnu | Monika approves other people's PRs here. Vishnu approves Monika's own. |
| Tests and end-to-end: `apps/e2e`, the domestic Playwright config, test fixtures | Dhinesh P and Monika | No fixed convention. Whoever did not write the change approves. |
| Anything not listed | Vishnu and Monika | Same as the database and backend row. |
| Design system baseline: `packages/design-tokens/baseline.json` | Sai and Monika | CI proves the baseline can only shrink (`check-design-tokens.mjs --against` the target branch), so a pull request that lowers it is safe to approve. Whoever did not write the change approves. |
| Sai only (see below) | Sai | Nobody else can approve. |

GitHub cannot enforce the "convention" column. It only knows that either listed person counts as a
code owner. The convention is how we agree to behave.

## Sai's reserved paths

These need Sai's approval, always. Nobody else's approval counts, and the 4-hour rule does not apply.

1. **Deploy guard and workflows**: `.github/workflows/**`, `apps/web/scripts/check-deploy-target.mjs` and its test.
2. **Sign-in configuration**: the two `supabase/config.toml` files and `apps/web/config/auth.config.ts`. The auth hook migrations are database code and follow the database row, not this one.
3. **Secrets and env files**: any tracked `.env*` file, including `apps/web/.env.production`.
4. **Billing**: `packages/billing/**`, `apps/web/app/api/billing/**` (the Stripe webhook is here), the billing screens under `apps/web/app/home`, plus billing logic (`apps/web/lib/billing/**`), the billing crons, the admin billing route, the team billing loader and the `billing*.config.ts` files.

5. **Design system** (decision of 24 Nov 2026): `packages/design-tokens/**`, which holds the tokens, their build and check, and the allowlist, except `baseline.json`; and `docs/design-system/**`. A token change changes how the whole product looks, so the tokens owner approves it.

The CODEOWNERS file itself is also Sai only, so the split cannot be changed quietly.

## Rules that apply to every pull request

- **The author never approves their own pull request.** If you are one of the two owners of a path and
  you wrote the change, the other owner approves.
- **Agents give an L2 review on every pull request.** An independent reviewer agent reads the diff
  and the goal and posts its verdict on the pull request. A human approval does not replace it.
- **4-hour escalation.** If the owner who should review has not reviewed within 4 working hours,
  the other code owner on that line may approve instead. Say so in a comment ("escalated after 4
  working hours"). This never applies to Sai's reserved paths.
- **When a pull request touches several areas**, GitHub asks for one approval per matching owner
  group. Every group listed for a touched path must be satisfied.

## Changing this

Open a pull request that edits both this page and `.github/CODEOWNERS`. Sai approves it.
