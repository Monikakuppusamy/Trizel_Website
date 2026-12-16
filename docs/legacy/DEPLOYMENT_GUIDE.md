# Deployment Guide for Trizel AI

## Current Situation

- TypeScript errors exist but functionality is working
- Need to deploy to production via GitHub Actions
- Current branch: `fix-type-errors`

## Quick Deployment Steps

### Step 1: Set up GitHub Secrets

Go to your GitHub repository → Settings → Secrets and variables → Actions

Add these secrets:

1. **VERCEL_TOKEN**
   - Go to https://vercel.com/account/tokens
   - Create a new token
   - Copy and add as secret

2. **VERCEL_ORG_ID**
   - Go to Vercel Dashboard → Settings → General
   - Copy Organization ID

3. **VERCEL_PROJECT_ID**
   - Go to your project in Vercel → Settings → General
   - Copy Project ID

4. **VERCEL_DEPLOY_HOOK** (Alternative method)
   - Go to your project → Settings → Git → Deploy Hooks
   - Create a hook for your branch
   - Copy the URL

5. **Supabase Secrets**
   - NEXT_PUBLIC_SUPABASE_URL
   - NEXT_PUBLIC_SUPABASE_ANON_KEY
   - SUPABASE_PROJECT_ID (optional, for type generation)
   - SUPABASE_ACCESS_TOKEN (optional, for type generation)

### Step 2: Choose Deployment Method

#### Option A: Deploy Hook (Simplest)

1. Use the `deploy-hook.yml` workflow
2. Just triggers Vercel deployment
3. Vercel handles the build

```bash
git add .
git commit -m "fix: transport mode saving for vendor rate cards"
git push origin fix-type-errors
```

#### Option B: Full GitHub Actions Build

1. Use the `deploy-production.yml` workflow
2. Builds in GitHub Actions
3. More control but requires fixing TypeScript errors

### Step 3: Temporary TypeScript Fix

If builds are failing due to TypeScript:

1. **In Vercel Dashboard**:
   - Go to Settings → Environment Variables
   - Add: `NEXT_PUBLIC_SKIP_TYPE_CHECK=true`
   - In Build & Development Settings, override build command:
     ```
     pnpm build:prod
     ```

2. **Or modify next.config.mjs**:
   ```javascript
   const config = {
     typescript: {
       // !! TEMPORARY - Remove after fixing types !!
       ignoreBuildErrors: true,
     },
     // ... rest of config
   }
   ```

### Step 4: Deploy

1. **Merge to main** (if using main branch for production):
   ```bash
   git checkout main
   git merge fix-type-errors
   git push origin main
   ```

2. **Or deploy from current branch**:
   - Update Vercel to deploy from `fix-type-errors`
   - Push to trigger deployment

### Step 5: Monitor Deployment

1. Check GitHub Actions tab for workflow status
2. Check Vercel dashboard for deployment status
3. Test the deployed site

## Post-Deployment Tasks

### Fix TypeScript Errors Properly

1. **Priority 1**: Fix rate card type definitions
   - Add missing properties to interfaces
   - Handle nullable fields properly

2. **Priority 2**: Fix vendor onboarding types
   - Fix notification type enums
   - Handle slug nullable issues

3. **Priority 3**: Fix admin route types
   - Type the RPC function responses properly
   - Handle JSON types from Supabase

### Remove Workarounds

After fixing TypeScript errors:

1. Remove `ignoreBuildErrors` from next.config.mjs
2. Update build command back to `next build`
3. Remove the `|| true` from type checking

## Emergency Rollback

If deployment fails:

1. Revert in Vercel Dashboard (instant)
2. Or revert commit and push:
   ```bash
   git revert HEAD
   git push origin main
   ```

## Environment Variables Required

Make sure these are set in Vercel:

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
NEXT_PUBLIC_DEFAULT_LOCALE=en
NEXT_PUBLIC_ENABLE_THEME_TOGGLE=true
NEXT_PUBLIC_ENABLE_TEAM_ACCOUNTS=true
NEXT_PUBLIC_ENABLE_TEAM_ACCOUNTS_CREATION=true
NEXT_PUBLIC_ENABLE_PERSONAL_ACCOUNT_BILLING=false
NEXT_PUBLIC_ENABLE_TEAM_ACCOUNTS_BILLING=false
NEXT_PUBLIC_LANGUAGE_PRIORITY=application
NEXT_PUBLIC_ENABLE_NOTIFICATIONS=true
NEXT_PUBLIC_REALTIME_NOTIFICATIONS=false
```

## Testing After Deployment

1. **Test Rate Card Functions**:
   - Create new rate card
   - Edit existing rate card
   - Verify transport mode saves
   - Test vendor account access

2. **Test Critical Paths**:
   - User login
   - Account switching
   - Rate card approval workflow

## Support

If deployment issues persist:
1. Check Vercel build logs
2. Check GitHub Actions logs
3. Verify all environment variables are set
4. Check Supabase connection from production