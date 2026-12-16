---
phase: 260406-tof-allow-lsp-users-to-skip-profile-completi
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/app/home/[account]/_lib/server/check-lsp-profile.ts
  - apps/web/app/onboarding/lsp/_components/lsp-onboarding-wizard.tsx
autonomous: true
requirements:
  - SKIP-01
must_haves:
  truths:
    - "User who clicks 'Skip for now' lands on /home/{slug} and stays there"
    - "User with no skip cookie AND incomplete profile is still redirected to /onboarding/lsp"
    - "Skip cookie expires after 24h so re-login eventually re-prompts"
  artifacts:
    - path: apps/web/app/home/[account]/_lib/server/check-lsp-profile.ts
      provides: "Guard that honors lsp-onboarding-skipped cookie"
    - path: apps/web/app/onboarding/lsp/_components/lsp-onboarding-wizard.tsx
      provides: "Skip button that sets the cookie before navigating"
  key_links:
    - from: lsp-onboarding-wizard.tsx (Skip button)
      to: check-lsp-profile.ts
      via: "document.cookie 'lsp-onboarding-skipped' read via next/headers cookies()"
      pattern: "lsp-onboarding-skipped"
---

<objective>
Allow LSP users who click "Skip for now" to access the LSP dashboard without being bounced back to onboarding by `checkLSPProfileComplete`. Use a short-lived cookie as the skip signal. No DB changes.

Output: Updated guard + updated Skip button.
</objective>

<context>
@apps/web/app/home/[account]/_lib/server/check-lsp-profile.ts
@apps/web/app/home/[account]/page.tsx
@apps/web/app/onboarding/lsp/_components/lsp-onboarding-wizard.tsx
@apps/web/app/home/[account]/_components/freight-dashboard.tsx
</context>

<tasks>

<task type="auto">
  <name>Task 1: Honor skip cookie in checkLSPProfileComplete guard</name>
  <files>apps/web/app/home/[account]/_lib/server/check-lsp-profile.ts</files>
  <action>
    Update the guard to read the `lsp-onboarding-skipped` cookie via `cookies()` from `next/headers` BEFORE running the redirect.

    Logic:
    1. If accountType !== 'lsp' → return true (unchanged)
    2. Query lsp_profiles.profile_complete (unchanged)
    3. If profile is complete → return true
    4. If profile is incomplete:
       - Read cookie store: `const cookieStore = await cookies();`
       - `const skipped = cookieStore.get('lsp-onboarding-skipped')?.value === '1';`
       - If `skipped` → return true (user opted to defer; freight-dashboard.tsx already shows the incomplete-profile CTA)
       - Else → `redirect('/onboarding/lsp')` (unchanged behavior)

    Import: `import { cookies } from 'next/headers';`

    Note: Next.js 15+ — `cookies()` returns a Promise, must await.
  </action>
  <verify>
    <automated>pnpm --filter web typecheck</automated>
    Manual: With profile_complete=false and no cookie → redirected to /onboarding/lsp. With cookie set → stays on dashboard.
  </verify>
  <done>Guard returns early when skip cookie present; still redirects otherwise.</done>
</task>

<task type="auto">
  <name>Task 2: Set skip cookie from "Skip for now" button</name>
  <files>apps/web/app/onboarding/lsp/_components/lsp-onboarding-wizard.tsx</files>
  <action>
    Locate the "Skip for now" button handler (added in commit 8f54dc68) that currently calls `router.push('/home/...')`.

    Before the navigation call, set a client-side cookie:

    ```ts
    // 24 hour skip window
    const maxAge = 60 * 60 * 24;
    document.cookie = `lsp-onboarding-skipped=1; path=/; max-age=${maxAge}; samesite=lax`;
    ```

    Then proceed with the existing `router.push(...)`.

    Keep the cookie name in sync with Task 1: `lsp-onboarding-skipped`.

    Do NOT mark `httpOnly` (must be settable from the client). `secure` flag not needed for localhost; can add `${location.protocol === 'https:' ? ' secure;' : ''}` if desired but not required.
  </action>
  <verify>
    <automated>pnpm --filter web typecheck && pnpm --filter web lint</automated>
    Manual: Click Skip → DevTools → Application → Cookies shows `lsp-onboarding-skipped=1`. Navigate to /home/{slug} → dashboard renders, no redirect loop.
  </verify>
  <done>Skip button sets cookie before navigating; user lands on freight dashboard and stays there.</done>
</task>

</tasks>

<verification>
1. Fresh LSP user, profile incomplete, no cookie → visits /home/{slug} → redirected to /onboarding/lsp ✓
2. Same user clicks "Skip for now" → cookie set → lands on /home/{slug} → stays ✓
3. After 24h cookie expires → next dashboard visit redirects again ✓
4. User who completes profile → guard returns true regardless of cookie ✓
</verification>

<success_criteria>
- `pnpm --filter web typecheck` passes
- `pnpm --filter web lint` passes
- Manual flow above works end-to-end
</success_criteria>

<output>
After completion, summarize changes in commit message; no SUMMARY.md needed for quick mode.
</output>
