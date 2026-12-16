# Vercel Token-Based Deploys (Service Account)

## Why

Deploys are performed by the Vercel CLI authenticated with a **service-account
token** (owned by `developer@malvinscm.com`) instead of Vercel's Git
integration. Because the token performs the deploy, Vercel's commit-author
authorisation check is bypassed at the token level — **individual contributors
never need to be members of the Vercel team.**

This is the permanent fix for the external dev-company transition: contractor
rotation no longer requires adding/removing each developer's GitHub account on
the Vercel team.

The deploy logic lives in `.github/workflows/deploy.yml`.

## Branch → environment mapping

| Branch    | Vercel env | Domain                          |
|-----------|------------|---------------------------------|
| `develop` | preview    | `dev.trizel.ai` (aliased)       |
| `qa`      | preview    | `qa.trizel.ai` (aliased)        |
| `main`    | production | `trizel.ai` / `www.trizel.ai`   |

Preview deploys (`develop`/`qa`) are aliased to their custom domains explicitly
via `vercel alias set`, because CLI preview deployments do not inherit the
branch-domain assignment that the Git integration applied.

## One-time admin setup (requires Vercel + GitHub admin)

The GitHub Actions token in this repo is not an org admin, so these must be done
by a human with the right access.

### 1. Create the Vercel token as the service account

1. Log in to Vercel as **`developer@malvinscm.com`** (this identity must be a
   member of the `malvin-scm` team with deploy rights).
2. Account Settings → **Tokens** → Create Token.
   - Scope: the **`malvin-scm`** team (not "personal account").
   - Name: e.g. `github-actions-deploy`.
   - Expiration: no-expiry or a long horizon (rotate per security policy).
3. Copy the token value (shown once).

### 2. Add GitHub repository secrets

Repo → Settings → Secrets and variables → Actions → **New repository secret**:

| Secret               | Value                                            |
|----------------------|--------------------------------------------------|
| `VERCEL_TOKEN`       | the token from step 1                            |
| `VERCEL_ORG_ID`      | `team_giLplSDUJwRH1zPmynmAXQpK`                  |
| `VERCEL_PROJECT_ID`  | `prj_FcMaCAehrNaio3g6XJVlJHctpuuK`               |

(`VERCEL_DEPLOY_HOOK` is no longer used and can be removed once this is live.)

### 3. Disable Vercel Git auto-deploy (avoid double deploys)

Vercel project → Settings → **Git**:

- Disable production/branch **auto-deploy** for `main`, `qa`, `develop` so the
  Action is the *only* thing that deploys those branches. Otherwise every push
  deploys twice (once via this Action, once via the Git integration).
- **Keep** the Git connection so **PR preview deployments / preview comments**
  continue to work.

The exact toggle is "Ignored Build Step" / "Connected Git Repository →
Production Branch" behaviour; if a single toggle isn't available, set the
**Ignored Build Step** command to `exit 0` for branch builds so Git-integration
builds short-circuit while the Action does the real deploy.

## Verifying

After secrets are set and auto-deploy disabled, push to `develop` (or run the
**Deploy to Vercel** workflow manually via `workflow_dispatch`). Confirm:

- The Actions run completes and prints a Deployment URL.
- `dev.trizel.ai` serves the new deployment.
- Only **one** deployment appears in the Vercel dashboard per push.

Then exercise `qa` and `main` the same way.

## Rollback

If a token deploy misbehaves, the previous mechanism can be restored by
reverting `.github/workflows/deploy.yml` to the deploy-hook version and
re-enabling Vercel Git auto-deploy. Production deployments can also be instantly
rolled back from the Vercel dashboard (Deployments → previous prod deployment →
Promote/Rollback).
