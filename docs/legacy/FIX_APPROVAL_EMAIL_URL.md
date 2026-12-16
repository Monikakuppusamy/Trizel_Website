# Fix for Rate Card Approval Email URL

## Issue
The rate card approval emails are showing localhost:3000 instead of the actual domain URL.

## Root Cause
The environment variable `NEXT_PUBLIC_SITE_URL` is not set in the environment where the application is running.

## Solution

### 1. Set the Environment Variable

Add the following to your environment variables (`.env.local` for local development, or your deployment platform's environment settings for production):

```bash
NEXT_PUBLIC_SITE_URL=https://your-domain.com
```

For example:
- Local development: `NEXT_PUBLIC_SITE_URL=http://localhost:3000`
- Staging: `NEXT_PUBLIC_SITE_URL=https://staging.trizel.ai`
- Production: `NEXT_PUBLIC_SITE_URL=https://trizel.ai`

### 2. Verify the Setting

After setting the environment variable:
1. Restart your application
2. Submit a new rate card for approval
3. Check that the approval email contains the correct URL

## Code Changes Made

1. **Fixed environment variable name** in `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-vendor-actions.ts`:
   - Changed from `NEXT_PUBLIC_APP_URL` to `NEXT_PUBLIC_SITE_URL` to match the rest of the codebase

2. **Fixed vendor name handling** for LSP-created rate cards:
   - Added `vendor_name` field to rate card queries
   - Added fallback logic to handle both vendor-created and LSP-created rate cards
   - Created pseudo vendor_relationship structure for LSP rate cards

3. **Fixed approval page** to handle rate cards without vendor relationships:
   - Updated queries to fetch both vendor_relationship and vendor_account data
   - Added fallback display logic for vendor and customer names

## Related Files Modified
- `/apps/web/app/approve/rate-card/page.tsx`
- `/apps/web/app/approve/rate-card/_components/rate-card-approval-form.tsx`
- `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-vendor-actions.ts`