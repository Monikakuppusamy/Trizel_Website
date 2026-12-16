---
phase: quick
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/app/home/[account]/rate-cards/_lib/server/fast-upload-actions.ts
autonomous: true
requirements: [FIX-vendor-account-id]

must_haves:
  truths:
    - "Shipper team member uploads via fast-upload produce rate cards with vendor_account_id set to the user's personal account ID, not the shipper account ID"
    - "Vendor user uploads still resolve vendor_account_id from the vendor_relationships lookup"
    - "The fast-upload-actions.ts shipper membership bypass path matches the server-actions.ts pattern"
  artifacts:
    - path: "apps/web/app/home/[account]/rate-cards/_lib/server/fast-upload-actions.ts"
      provides: "Fixed vendor_account_id assignment in membership bypass"
      contains: "vendorAccount.id"
  key_links:
    - from: "fast-upload-actions.ts membership bypass"
      to: "createRateCardsInDatabase"
      via: "vendorAccountId parameter"
      pattern: "vendorAccount\\.id"
---

<objective>
Fix vendor_account_id bug in fast-upload-actions.ts where shipper team member uploads
incorrectly set vendor_account_id to the shipper's account ID instead of the uploading
user's personal account ID.

Purpose: Rate cards uploaded by shipper team members via the fast-upload path have
vendor_account_id = shipper account (e.g. Lovisa) instead of the user's personal account
(e.g. DSV). This causes rate cards to not appear in the rate cards list because the
vendor_account_id filter doesn't match.

Output: Corrected fast-upload-actions.ts that fetches vendorAccount before the membership
check and uses vendorAccount.id in the bypass path, matching the pattern in server-actions.ts.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@apps/web/app/home/[account]/rate-cards/_lib/server/fast-upload-actions.ts
@apps/web/app/home/[account]/rate-cards/_lib/server/server-actions.ts (reference — lines 266-340 show the correct pattern)
</context>

<tasks>

<task type="auto">
  <name>Task 1: Fix vendorAccountId in fast-upload membership bypass</name>
  <files>apps/web/app/home/[account]/rate-cards/_lib/server/fast-upload-actions.ts</files>
  <action>
In the shipper branch (line 49: `if (account.account_type === 'shipper')`), restructure
the code to match server-actions.ts:

1. BEFORE the membership check (before line 53), fetch the user's personal account:
   ```typescript
   const { data: vendorAccount } = await client
     .from('accounts')
     .select('id, name')
     .eq('primary_owner_user_id', user.id)
     .eq('is_personal_account', true)
     .single();

   if (!vendorAccount) {
     throw new Error('Vendor account not found');
   }
   ```

2. In the membership bypass block (line 60-62), change:
   ```typescript
   // BEFORE (bug):
   vendorAccountId = account.id;
   // AFTER (fix):
   vendorAccountId = vendorAccount.id;
   ```

3. In the else branch (vendor user path, lines 63-86), remove the now-redundant
   vendorAccount fetch (lines 65-70) since it was already fetched above. Keep the
   vendor_relationships lookup using vendorAccount.id (already correct there).
   Remove the `if (vendorAccount)` wrapper since we already threw if vendorAccount
   is null. The else branch should become:
   ```typescript
   } else {
     // Vendor user upload — resolve vendor_relationships row
     vendorAccountId = vendorAccount.id;

     const { data: vendorRelationship } = await client
       .from('vendor_relationships')
       .select('id')
       .eq('vendor_account_id', vendorAccount.id)
       .eq('shipper_account_id', account.id)
       .single();

     if (vendorRelationship) {
       vendorRelationshipId = vendorRelationship.id;
     }
   }
   ```

Do NOT change any other code paths (LSP, partner, async processing).
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm typecheck 2>&1 | head -30</automated>
  </verify>
  <done>
- fast-upload-actions.ts fetches vendorAccount before the membership check
- Membership bypass sets vendorAccountId = vendorAccount.id (user's personal account)
- Vendor user path reuses the already-fetched vendorAccount
- TypeScript compiles without errors
- No changes to LSP/partner paths
  </done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| client -> server action | User-supplied data (accountSlug, parsedRateCards) crosses trust boundary |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-fix-01 | Spoofing | vendorAccount lookup | mitigate | vendorAccount fetched using authenticated user.id from enhanceAction — cannot be spoofed |
| T-fix-02 | Tampering | vendor_account_id | mitigate | Fix ensures vendor_account_id derives from user's personal account, not user-supplied input |
</threat_model>

<verification>
1. TypeScript compiles: `pnpm typecheck`
2. Code review: Confirm vendorAccount.id (not account.id) is used in membership bypass
3. Pattern match: fast-upload-actions.ts shipper path now mirrors server-actions.ts lines 266-340
</verification>

<success_criteria>
- fast-upload-actions.ts membership bypass uses vendorAccount.id for vendorAccountId
- The fix matches the established pattern in server-actions.ts
- No regressions in LSP or partner upload paths
- TypeScript compiles cleanly
</success_criteria>

<output>
After completion, create `.planning/quick/260409-qpr-fix-vendor-account-id-in-fast-upload-mem/260409-qpr-SUMMARY.md`
</output>
