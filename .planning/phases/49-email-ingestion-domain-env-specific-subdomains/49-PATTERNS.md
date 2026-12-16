# Phase 49: Email Ingestion Domain — Env-Specific Subdomains — Pattern Map

**Mapped:** 2026-05-23
**Files analyzed:** 16 source lines across 11 source files + 9 env files + 2 new tests + 2 new docs + `turbo.json` + 1 new shared module = ~21 distinct files touched
**Analogs found:** 21 / 21 (every refactor target has either a direct analog in-repo or a near-identical sibling pattern)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `apps/web/lib/env/email-domain.ts` (**NEW**) | utility / config (shared env constant) | module-load synchronous | `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts:8-40` (Zod env at module load) | role-match (analog is server-only; new module is universal — same Zod pattern) |
| `apps/web/app/home/[account]/invoices/_components/invoice-upload-section.tsx:670` | component (client) | render-only (read env, interpolate in JSX) | `email-card-placeholder.tsx:12` (sibling — identical placeholder shape) | exact (sibling refactor) |
| `apps/web/app/home/[account]/shipments/_components/email-card-placeholder.tsx:12` | component (client) | render-only (read env, interpolate in JSX) | `invoice-upload-section.tsx:670` (sibling) | exact (sibling refactor) |
| `apps/web/app/home/[account]/shipments/_lib/server/upload-notification.service.ts:59` | service (server-only) | module-load env constant | `customer-actions.ts:15-47` | exact |
| `apps/web/app/home/[account]/invoices/_lib/server/approval-email.service.ts:51` | service (server-only) | inline literal → module-load env constant | `customer-actions.ts:15-47` | exact |
| `apps/web/app/home/[account]/rate-cards/_lib/server/notification-service.ts:38` | service (method on class) | inline `\|\|` fallback → module-load env constant | `customer-actions.ts:15-47` | exact |
| `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-approval-email.service.ts:53` | service (server-only) | inline literal → module-load env constant | `approval-email.service.ts:51` (sibling — identical literal) | exact |
| `apps/web/app/home/[account]/billing/_lib/server/subscription-request-actions.ts:121,150,325,334,339,623` | server action (enhanceAction) | 6× inline fallback → module-load env constants | `customer-actions.ts:15-47` | exact |
| `apps/web/app/home/[account]/partners/_lib/server/partner-actions.ts:108` | server action (enhanceAction) | inline fallback → module-load env constant | `customer-actions.ts:15-47` | exact |
| `apps/web/app/api/admin/accounts/create/route.ts:129` | route (enhanceRouteHandler) | inline fallback → module-load env constant | `customer-actions.ts:15-47` | exact |
| `apps/web/app/api/admin/accounts/resend-invitation/route.ts:106` | route (enhanceRouteHandler) | inline fallback → module-load env constant | `customer-actions.ts:15-47` | exact |
| `apps/web/app/api/team-accounts/[accountId]/partners/invite/route.ts:127` | route (enhanceRouteHandler) | inline fallback → module-load env constant | `customer-actions.ts:15-47` | exact |
| `apps/web/.env`, `.env.local`, `.env.development`, `.env.production`, `.env.test`, `.env.example`, `.env.local.example`, `.env.production.example` | config (env file) | static config | Existing structure of each file | exact (in-file additions) |
| `apps/web/.env.qa` (**NEW**) | config (documentation-only env file) | static config | `.env.development` / `.env.production` shape | role-match (mirror existing per-env file convention; runtime never reads it — see RESEARCH.md §"Vercel env-var precedence") |
| `turbo.json` (root) | config (build cache invalidation) | static config | Existing `globalEnv` entries | exact (append-only to known array) |
| `apps/web/app/home/[account]/invoices/_components/__tests__/invoice-upload-section.test.tsx` (**NEW or extend**) | test (unit, client component) | render assertion | `apps/web/app/home/[account]/invoices/_components/__tests__/extraction-preview.test.tsx` (heavy-component-mock pattern) | role-match |
| `apps/web/app/home/[account]/shipments/_components/__tests__/email-card-placeholder.test.tsx` (**NEW**) | test (unit, client component) | render assertion | `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/corrected-field-badge.test.tsx` (lightweight render-and-assert pattern) | role-match |
| `apps/web/vitest.config.ts:11-20` (extension) | config (test env defaults) | static config | Existing `test.env` block | exact (append-only) |
| `apps/web/test/setup.ts:9-10` (extension) | config (test bootstrap) | module-load side-effect | Existing `process.env.X = process.env.X ?? '...'` lines | exact (append-only) |
| `.planning/phases/49-email-ingestion-domain-env-specific-subdomains/49-DEPLOY.md` (**NEW**) | doc (runbook) | static markdown | Prior phase deploy runbooks (planner reference; not extracted here) | role-match |
| `.planning/phases/49-email-ingestion-domain-env-specific-subdomains/49-UAT.md` (**NEW**, post-execution) | doc (UAT evidence) | static markdown | Prior phase UAT docs (planner reference) | role-match |

## Pattern Assignments

### `apps/web/lib/env/email-domain.ts` (NEW utility / shared Zod env constant)

**Analog:** `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts:1-40`

**Why this analog:** Identical pattern (module-top `process.env.X` read → Zod `.object({...}).parse({...})` → exported const). The vendors file is the closest precedent for a Zod schema that validates ONE env var with a descriptive `required_error`. Difference: the new module exports a single string constant (not a wrapped object), so the parse expression collapses to `z.string().parse(...)` rather than `z.object({...}).parse({...})`. Use the same `required_error` style.

**Imports + module-top read + parse pattern** (`send-vendor-invitation-email-simple.ts:1-40`):
```typescript
import 'server-only';

import { z } from 'zod';
import { getLogger } from '@kit/shared/logger';

const invitePath = '/join';

const siteURL = process.env.NEXT_PUBLIC_SITE_URL;
const productName = process.env.NEXT_PUBLIC_PRODUCT_NAME ?? 'Trizel';
const emailSender = process.env.EMAIL_SENDER;

const env = z
  .object({
    invitePath: z
      .string({
        required_error: 'The property invitePath is required',
      })
      .min(1),
    siteURL: z
      .string({
        required_error: 'NEXT_PUBLIC_SITE_URL is required',
      })
      .min(1),
    productName: z
      .string({
        required_error: 'NEXT_PUBLIC_PRODUCT_NAME is required',
      })
      .min(1),
    emailSender: z
      .string({
        required_error: 'EMAIL_SENDER is required',
      })
      .min(1),
  })
  .parse({
    invitePath,
    siteURL,
    productName,
    emailSender,
  });
```

**Target shape for the new file** (single-var variant, no `server-only` since the value is `NEXT_PUBLIC_`):
```typescript
// apps/web/lib/env/email-domain.ts
import { z } from 'zod';

// Read + validate at module load. NEXT_PUBLIC_ is inlined at build time per
// Next.js docs (https://nextjs.org/docs/app/guides/environment-variables —
// "Bundling Environment Variables for the Browser"), so this is safe to
// import from both client and server code.
export const EMAIL_INGEST_DOMAIN = z
  .string({
    required_error:
      'NEXT_PUBLIC_EMAIL_INGEST_DOMAIN is required (e.g., "trizel.ai", "dev.trizel.ai", "qa.trizel.ai"). Set it in apps/web/.env.* and in Vercel project env vars.',
  })
  .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i, {
    message:
      'NEXT_PUBLIC_EMAIL_INGEST_DOMAIN must be a bare domain string (no @, no protocol, no path).',
  })
  .parse(process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN);
```

**Why not `server-only`:** the vendors analog imports `'server-only'` because it sends mail server-side. The new module is consumed by two `'use client'` components AND potentially server modules; including `'server-only'` would break the client imports. (Verified: `customer-actions.ts:1-3` uses both `'use server'` and `'server-only'`; vendor-invitation uses `'server-only'` only; the new `lib/env/email-domain.ts` uses neither because `NEXT_PUBLIC_` is dual-runtime safe.)

---

### `apps/web/app/home/[account]/shipments/_components/email-card-placeholder.tsx` (client component, render-only)

**Analog:** itself (the literal site IS the refactor surface — read the surrounding context to anchor the JSX shape)

**Current file** (verbatim, full file is 35 lines — captured for JSX context):
```tsx
'use client';

import { Mail } from 'lucide-react';
import { Badge } from '@kit/ui/badge';
import { Card, CardContent } from '@kit/ui/card';

interface EmailCardPlaceholderProps {
  accountSlug: string;
}

export function EmailCardPlaceholder({ accountSlug }: EmailCardPlaceholderProps) {
  const emailAddress = `shipment+${accountSlug}@trizel.ai`;  // ← LINE 12, refactor target

  return (
    <Card className="opacity-80" data-test="email-card-placeholder">
      <CardContent className="flex items-start gap-3 pt-4">
        <Mail className="text-muted-foreground mt-0.5 h-5 w-5 shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">Email Processing</p>
            <Badge variant="secondary" className="text-xs">
              Coming Soon
            </Badge>
          </div>
          <p className="font-mono bg-muted inline-block rounded px-2 py-1 text-sm">
            {emailAddress}
          </p>
          ...
```

**Refactor pattern** (cite RESEARCH.md §"Concrete refactor — placeholder component"):
```tsx
// BEFORE (line 12):
const emailAddress = `shipment+${accountSlug}@trizel.ai`;

// AFTER:
import { EMAIL_INGEST_DOMAIN } from '~/lib/env/email-domain';
// ...
const emailAddress = `shipment+${accountSlug}@${EMAIL_INGEST_DOMAIN}`;
```

**Note:** `data-test="email-card-placeholder"` already on the `<Card>` makes the test selector easy. The text node `{emailAddress}` is what the regression test asserts on.

---

### `apps/web/app/home/[account]/invoices/_components/invoice-upload-section.tsx` (client component, render-only)

**Analog:** `email-card-placeholder.tsx:12` (sibling — identical mechanic)

**Current JSX context** (lines 660-676 — the literal lives inside heavy collaborators, hence the test-mocking concern flagged in RESEARCH.md):
```tsx
              <div className="flex items-center gap-2 text-sm font-medium">
                <Mail className="h-4 w-4" />
                Email Processing
              </div>
              <div className="bg-muted/50 rounded-lg p-4 space-y-3">
                <p className="text-sm text-muted-foreground">
                  You can also email invoices directly to:
                </p>
                <div className="bg-background rounded border p-3">
                  <code className="text-sm font-mono">
                    invoices+{accountSlug}@trizel.ai   {/* ← LINE 670, refactor target */}
                  </code>
                </div>
                <p className="text-xs text-muted-foreground">
                  Invoices sent to this address will be automatically processed and appear in your dashboard.
                </p>
              </div>
```

**Refactor pattern** (identical to `email-card-placeholder.tsx`):
```tsx
// BEFORE (line 670, JSX):
<code className="text-sm font-mono">
  invoices+{accountSlug}@trizel.ai
</code>

// AFTER — at top of file (component is already 'use client'):
import { EMAIL_INGEST_DOMAIN } from '~/lib/env/email-domain';
// ... and the JSX becomes:
<code className="text-sm font-mono">
  invoices+{accountSlug}@{EMAIL_INGEST_DOMAIN}
</code>
```

**File-top imports for context** (lines 1-22 — note `'use client'` directive on line 1):
```tsx
'use client';

import { useState, useCallback, useRef, useTransition, useEffect, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { toast } from '@kit/ui/sonner';
import {
  Upload,
  FileText,
  X,
  CheckCircle,
  AlertCircle,
  Loader2,
  Plus,
  Mail
} from 'lucide-react';
import { InvoiceCsvUpload } from './invoice-csv-upload';
import { uploadInvoiceFilesAction, retryProcessingAction } from '../_lib/server/upload-actions';
import { triggerBackgroundProcessingAction, getPendingInvoicesCountAction } from '../_lib/server/background-processing-actions';
import { useMultipleInvoicesRealtime } from '../_lib/hooks/use-invoice-realtime';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';
```

**Insertion point:** add `import { EMAIL_INGEST_DOMAIN } from '~/lib/env/email-domain';` at the bottom of the import block (line 23 area).

**Test scope warning:** the surrounding component has heavy collaborators (`useMultipleInvoicesRealtime`, `useSupabase`, `uploadInvoiceFilesAction`, etc.). The regression test will need to mock them. The shipments sibling has none, hence its test is simpler.

---

### `apps/web/app/home/[account]/shipments/_lib/server/upload-notification.service.ts:59` (service, module-load env)

**Analog:** `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts:1-47` (CONTEXT.md canonical reference)

**Why this analog:** identical mechanic — replace a fallback-to-literal with a Zod-validated required env var. The customers file is the named precedent in CONTEXT.md and RESEARCH.md.

**Imports + Zod env block** (`customer-actions.ts:1-47`):
```typescript
'use server';

import 'server-only';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getLogger } from '@kit/shared/logger';
import { createAccountInvitationsService } from '@kit/team-accounts/server/services';

// Environment variable validation for email sending
const customerInvitePath = '/join';

const siteURL = process.env.NEXT_PUBLIC_SITE_URL;
const productName = process.env.NEXT_PUBLIC_PRODUCT_NAME ?? 'Trizel';
const emailSender = process.env.EMAIL_SENDER;

const emailEnv = z
  .object({
    customerInvitePath: z
      .string({
        required_error: 'The property customerInvitePath is required',
      })
      .min(1),
    siteURL: z
      .string({
        required_error: 'NEXT_PUBLIC_SITE_URL is required',
      })
      .min(1),
    productName: z
      .string({
        required_error: 'NEXT_PUBLIC_PRODUCT_NAME is required',
      })
      .min(1),
    emailSender: z
      .string({
        required_error: 'EMAIL_SENDER is required',
      })
      .min(1),
  })
  .parse({
    customerInvitePath,
    siteURL,
    productName,
    emailSender,
  });
```

**Current refactor surface** (`upload-notification.service.ts:59`):
```typescript
const NOTIFY_FROM = process.env.EMAIL_SENDER ?? 'noreply@trizel.ai';
```

**Refactor pattern** (cite RESEARCH.md §"Concrete refactor template", lines 300-310 + §"Implementation pattern: Zod env validation"). For a service file consuming a single var, use the collapsed one-liner pattern (matches `packages/otp/src/server/otp-email.service.ts:7-19` and `contact/_lib/server/server-actions.ts:12-27` precedent — also cited in RESEARCH.md as the "slightly less ceremony" style):
```typescript
// BEFORE (line 59):
const NOTIFY_FROM = process.env.EMAIL_SENDER ?? 'noreply@trizel.ai';

// AFTER (matching customer-actions.ts:15-47 precedent, single-var collapsed):
import { z } from 'zod';

const NOTIFY_FROM = z
  .string({ required_error: 'EMAIL_SENDER is required' })
  .min(1)
  .parse(process.env.EMAIL_SENDER);
```

**Validation timing constraint:** declaration MUST stay at module top-level (outside any class/function body) — the existing line 59 placement is already correct. The planner's verification step is "the new constant declaration is on a top-level statement line, not inside a method".

---

### `apps/web/app/home/[account]/invoices/_lib/server/approval-email.service.ts:51` (service, inline literal → module-load env)

**Analog:** `customer-actions.ts:15-47` (Zod) + RESEARCH.md §"Concrete refactor — inline literal `from:` in a mail call"

**Current surface** (lines 40-55):
```typescript
      const { html, subject } = await renderInvoiceApprovalEmail({
        ...data,
        productName: process.env.NEXT_PUBLIC_PRODUCT_NAME || 'Trizel AI',
        language: 'en', // You can make this dynamic based on user preferences
      });
      
      // Use the configured mailer service
      const mailer = await getMailer();
      
      const result = await mailer.sendEmail({
        to: data.approverEmail,
        from: 'Trizel AI <support@trizel.ai>',   // ← LINE 51, refactor target
        subject,
        html,
      });
```

**Refactor pattern** (cite RESEARCH.md §"Concrete refactor — inline literal"):
```typescript
// At module top-level:
import { z } from 'zod';

const EMAIL_FROM = z
  .string({ required_error: 'EMAIL_FROM is required' })
  .min(1)
  .parse(process.env.EMAIL_FROM);

// Inside the function (line 51 becomes):
const result = await mailer.sendEmail({
  to: data.approverEmail,
  from: EMAIL_FROM,
  subject,
  html,
});
```

---

### `apps/web/app/home/[account]/rate-cards/_lib/server/notification-service.ts:38` (service, class-method fallback)

**Current surface** (lines 37-43 — note the fallback is inside a private class method, not at module top):
```typescript
  private getFromAddress(): string {
    return process.env.EMAIL_FROM || 'Trizel AI <support@trizel.ai>';
  }

  private getSiteUrl(): string {
    return process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  }
```

**Refactor pattern** (cite RESEARCH.md §"Validation timing constraint" — must move the read to module top-level so Zod fail-fast happens at boot, NOT on first call):
```typescript
// At module top-level (above the class declaration):
import { z } from 'zod';

const EMAIL_FROM = z
  .string({ required_error: 'EMAIL_FROM is required' })
  .min(1)
  .parse(process.env.EMAIL_FROM);

// The getFromAddress() method collapses to:
  private getFromAddress(): string {
    return EMAIL_FROM;
  }
```

**Planner note:** the sibling `getSiteUrl()` method (line 41-43) is **out of scope** per D-07 (`NEXT_PUBLIC_SITE_URL` is not touched in this phase). Leave its fallback alone.

---

### `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-approval-email.service.ts:53` (service, inline literal)

**Analog:** `approval-email.service.ts:51` (sibling — identical literal `'Trizel AI <support@trizel.ai>'` inside a `mailer.sendEmail({ from: ... })` call)

**Current surface** (lines 45-56):
```typescript
        language: 'en', // You can make this dynamic based on user preferences
      });
      
      // Use the configured mailer service
      const mailer = await getMailer();
      
      const result = await mailer.sendEmail({
        to: data.approverEmail,
        from: 'Trizel AI <support@trizel.ai>',   // ← LINE 53, refactor target
        subject,
        html,
      });
```

**Refactor pattern:** identical to `approval-email.service.ts:51` above. Module-top Zod-validated `EMAIL_FROM` constant; replace the literal with the constant.

---

### `apps/web/app/home/[account]/billing/_lib/server/subscription-request-actions.ts` (server action, 6 inline fallbacks across the file)

**Analog:** `customer-actions.ts:15-47` (Zod) — declare ONCE at module top, reuse at all six call sites.

**Current surface — line 121 (the `EMAIL_SENDER || EMAIL_FROM || 'noreply@trizel.ai'` pattern, repeated):
```typescript
        await mailer.sendEmail({
          to: account.email,
          from: process.env.EMAIL_SENDER || process.env.EMAIL_FROM || 'noreply@trizel.ai',
          subject,
          html,
        });
```

**Current surface — line 150 (admin notification, same pattern):**
```typescript
        await mailer.sendEmail({
          to: adminEmail.trim(),
          from: process.env.EMAIL_SENDER || process.env.EMAIL_FROM || 'noreply@trizel.ai',
          subject: adminSubject,
          html: adminHtml,
        });
```

**Current surface — lines 320-343 (the trio at 325, 334, 339; note 334 is SUPPORT_EMAIL):**
```typescript
          await mailer.sendEmail({
            to: userDetails.email,
            from: process.env.EMAIL_SENDER || process.env.EMAIL_FROM || 'noreply@trizel.ai',   // ← 325
            subject,
            html,
          });
        } else {
          const { html, subject } = await renderSubscriptionRequestRejectedEmail({
            planName: requestDetails.pricing_tier.display_name,
            accountName: requestDetails.account.name,
            rejectionReason: data.notes,
            contactEmail: process.env.SUPPORT_EMAIL || 'support@trizel.ai',   // ← 334
          });
          
          await mailer.sendEmail({
            to: userDetails.email,
            from: process.env.EMAIL_SENDER || process.env.EMAIL_FROM || 'noreply@trizel.ai',   // ← 339
            subject,
            html,
          });
        }
```

**Current surface — line 623:**
```typescript
        await mailer.sendEmail({
          to: userDetails.email,
          from: process.env.EMAIL_SENDER || process.env.EMAIL_FROM || 'noreply@trizel.ai',   // ← 623
          subject,
          html,
        });
```

**Refactor pattern:** add ONE module-top Zod block (matching `customer-actions.ts:19-47` shape) that validates BOTH `EMAIL_SENDER` and `SUPPORT_EMAIL`. Note the file's chained-fallback pattern `EMAIL_SENDER || EMAIL_FROM || ...` collapses to a single `EMAIL_SENDER` constant per D-03 ("Replace with Zod-validated required env vars at module load"):

```typescript
// Add at module top (under existing imports):
import { z } from 'zod';

const senderEnv = z
  .object({
    emailSender: z
      .string({ required_error: 'EMAIL_SENDER is required' })
      .min(1),
    supportEmail: z
      .string({ required_error: 'SUPPORT_EMAIL is required' })
      .min(1),
  })
  .parse({
    emailSender: process.env.EMAIL_SENDER,
    supportEmail: process.env.SUPPORT_EMAIL,
  });

// Then each of lines 121, 150, 325, 339, 623 becomes:
from: senderEnv.emailSender,

// And line 334 becomes:
contactEmail: senderEnv.supportEmail,
```

**Planner note:** this is the only consumer in the file list that genuinely needs both `EMAIL_SENDER` and `SUPPORT_EMAIL`; the others (`upload-notification.service.ts`, `approval-email.service.ts`, etc.) need just one var each.

---

### `apps/web/app/home/[account]/partners/_lib/server/partner-actions.ts:108` (server action, `example.com` fallback)

**Current surface** (lines 100-117):
```typescript
          inviter: (user as any).displayName || user.email || '',
          productName: process.env.NEXT_PUBLIC_PRODUCT_NAME || '',
          lspName: lspAccount?.name || '',
          lspLogo: lspAccount?.picture_url ?? undefined,
          message: invitation.invitation_message || undefined,
        });

        await mailer.sendEmail({
          from: process.env.EMAIL_SENDER || 'noreply@example.com',   // ← LINE 108, refactor target
          to: invitation.partner_email,
          subject,
          html,
        });
      } catch (emailError) {
        console.error('Error sending invitation email:', emailError);
        // Don't fail the whole operation if email fails
      }
```

**Refactor pattern** (per CONTEXT.md D-03: "the `noreply@example.com` fallback in `partner-actions.ts:108` falls under the same rule"):
```typescript
// At module top-level:
import { z } from 'zod';

const EMAIL_SENDER = z
  .string({ required_error: 'EMAIL_SENDER is required' })
  .min(1)
  .parse(process.env.EMAIL_SENDER);

// Then line 108 becomes:
await mailer.sendEmail({
  from: EMAIL_SENDER,
  to: invitation.partner_email,
  subject,
  html,
});
```

**Plan-checker tripwire** (cite RESEARCH.md Pitfall 6): a `grep 'trizel.ai'` of this file finds nothing because the literal is `example.com`. The plan task MUST cite this file by line number, NOT by domain literal, to prevent the contributor from missing it.

---

### `apps/web/app/api/admin/accounts/create/route.ts:129` (route handler, inline fallback) — **NEW in scope per RESEARCH.md**

**Current surface** (lines 125-132):
```typescript
      const mailer = await getMailer();
      
      const emailPayload = {
        to: data.contact_email,
        from: process.env.EMAIL_FROM || 'Trizel AI <support@trizel.ai>',   // ← LINE 129
        subject,
        html,
      };
```

**Refactor pattern:** module-top Zod-validated `EMAIL_FROM` (identical to `approval-email.service.ts:51` above).

---

### `apps/web/app/api/admin/accounts/resend-invitation/route.ts:106` (route handler) — **NEW in scope**

**Current surface** (lines 102-109):
```typescript
      const mailer = await getMailer();
      
      const emailPayload = {
        to: data.contact_email,
        from: process.env.EMAIL_FROM || 'Trizel AI <support@trizel.ai>',   // ← LINE 106
        subject,
        html,
      };
```

**Refactor pattern:** identical to the sibling `accounts/create/route.ts:129` — module-top Zod-validated `EMAIL_FROM`.

---

### `apps/web/app/api/team-accounts/[accountId]/partners/invite/route.ts:127` (route handler) — **NEW in scope**

**Current surface** (lines 120-132):
```typescript
        productName: process.env.NEXT_PUBLIC_PRODUCT_NAME || 'Platform',
        lspName: lspAccount?.name || body.name,
        lspLogo: lspAccount?.picture_url ?? undefined,
        message: body.message,
      });
      
      await mailer.sendEmail({
        from: process.env.EMAIL_SENDER || process.env.EMAIL_FROM || 'noreply@example.com',   // ← LINE 127
        to: body.email,
        subject,
        html,
      });
```

**Refactor pattern:** chained-fallback collapses to single Zod-validated `EMAIL_SENDER` at module top.

---

### `apps/web/.env.qa` (NEW file, documentation-only)

**Analog:** existing `.env.development` / `.env.production` structure (env files are not readable to me due to perms, but CONTEXT.md D-10/D-11 enumerate the expected key set explicitly).

**Required header per RESEARCH.md §"Recommended approach (Option A)":** the file MUST open with the 6-line warning comment because Next.js does NOT auto-load `.env.qa`:

```
# ============================================================================
# apps/web/.env.qa — DOCUMENTATION ONLY
# ============================================================================
# Next.js does NOT auto-load this file at runtime — `NODE_ENV` must be one
# of `development`, `production`, `test` (see Next.js env docs).
# QA deploys run with NODE_ENV=production and pull values from the Vercel
# Custom Environment "qa". This file documents the shape of those values for
# any developer reading the repo.
# ============================================================================
```

**Required keys per CONTEXT.md D-10:**
```
NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=qa.trizel.ai
EMAIL_SENDER=noreply@qa.trizel.ai
EMAIL_FROM=Trizel <noreply@qa.trizel.ai>
EMAIL_REPLY_TO=support@qa.trizel.ai
SUPPORT_EMAIL=support@qa.trizel.ai
CONTACT_EMAIL=noreply@qa.trizel.ai
```

---

### `turbo.json` (root) — append to `globalEnv`

**Current `globalEnv` block** (lines 7-50, verbatim):
```json
  "globalEnv": [
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
    "NEXT_PUBLIC_PRODUCT_NAME",
    "NEXT_PUBLIC_SITE_URL",
    "NEXT_PUBLIC_MONITORING_PROVIDER",
    "EMAIL_SENDER",
    "EMAIL_PORT",
    "EMAIL_HOST",
    "EMAIL_TLS",
    "EMAIL_USER",
    "EMAIL_PASSWORD",
    "CMS_CLIENT",
    "LOGGER",
    "LEMON_SQUEEZY_SECRET_KEY",
    "LEMON_SQUEEZY_SIGNING_SECRET",
    "LEMON_SQUEEZY_STORE_ID",
    "KEYSTATIC_STORAGE_KIND",
    "KEYSTATIC_STORAGE_PROJECT",
    "KEYSTATIC_STORAGE_REPO",
    "KEYSTATIC_STORAGE_BRANCH_PREFIX",
    "KEYSTATIC_PATH_PREFIX",
    "KEYSTATIC_GITHUB_TOKEN",
    "KEYSTATIC_GITHUB_CLIENT_ID",
    "KEYSTATIC_GITHUB_CLIENT_SECRET",
    "KEYSTATIC_SECRET",
    "NEXT_PUBLIC_KEYSTATIC_STORAGE_REPO",
    "NEXT_PUBLIC_KEYSTATIC_CONTENT_PATH",
    "NEXT_PUBLIC_KEYSTATIC_STORAGE_KIND",
    "WORDPRESS_API_URL",
    "SUPABASE_DB_WEBHOOK_SECRET",
    "INSTRUMENTATION_SERVICE_NAME",
    "NEXT_PUBLIC_SENTRY_DSN",
    "CAPTCHA_SECRET_TOKEN",
    "NEXT_PUBLIC_BASELIME_KEY",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "ENABLE_BILLING_TESTS",
    "RESEND_API_KEY",
    "MAILER_PROVIDER",
    "CONTACT_EMAIL"
  ],
```

**Confirmed already present:** `EMAIL_SENDER`, `CONTACT_EMAIL`, `RESEND_API_KEY`.

**Missing — must be added per RESEARCH.md §"`turbo.json` `globalEnv`":**
- `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` (new var introduced by this phase)
- `EMAIL_FROM` (pre-existing inconsistency — consumed in `notification-service.ts:38`, `approval-email.service.ts:42`, etc.)
- `EMAIL_REPLY_TO` (per D-10 / D-11 it's an existing var; not in turbo cache list today)
- `SUPPORT_EMAIL` (consumed in `subscription-request-actions.ts:334`)
- `NEXT_RESEND_WEBHOOK_SECRET` (per-env webhook secret — already used in `route.ts:192-258` but not in cache list)

---

### Test analogs

#### `apps/web/app/home/[account]/shipments/_components/__tests__/email-card-placeholder.test.tsx` (NEW)

**Analog:** `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/corrected-field-badge.test.tsx:1-60`

**Why this analog (not extraction-preview.test.tsx):** `corrected-field-badge.test.tsx` is the cleanest lightweight render-and-assert pattern in the repo. Same shape as the new test: import vitest, mock `@kit/ui/*`, mock `@kit/ui/trans`, render the component, assert `getByText`. The `email-card-placeholder.tsx` component has minimal deps (`@kit/ui/badge`, `@kit/ui/card`, `lucide-react`) so no heavy mocking needed.

**Imports + lightweight mock pattern** (`corrected-field-badge.test.tsx:1-50`):
```typescript
/**
 * Tests for CorrectedFieldBadge (Phase 50-05 Task 2)
 * ...
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

// Mock react-i18next so useTranslation().t returns the key.
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key}::${JSON.stringify(values)}` : key,
    i18n: { changeLanguage: vi.fn() },
  }),
  Trans: ({ i18nKey, values }: { i18nKey: string; values?: Record<string, unknown> }) =>
    React.createElement(
      'span',
      { 'data-i18n-key': i18nKey, 'data-values': values ? JSON.stringify(values) : '' },
      values ? JSON.stringify(values) : i18nKey,
    ),
}));

vi.mock('@kit/ui/trans', () => ({
  Trans: ({ i18nKey, values }: { i18nKey: string; values?: Record<string, unknown> }) =>
    React.createElement(
      'span',
      { 'data-i18n-key': i18nKey, 'data-values': values ? JSON.stringify(values) : '' },
      values ? JSON.stringify(values) : i18nKey,
    ),
}));

vi.mock('@kit/ui/tooltip', () => ({
  TooltipProvider: ({ children }: any) => React.createElement(React.Fragment, null, children),
  Tooltip: ({ children }: any) => React.createElement(React.Fragment, null, children),
  TooltipTrigger: ({ children }: any) => React.createElement(React.Fragment, null, children),
  TooltipContent: ({ children }: any) =>
    React.createElement('div', { 'data-testid': 'tooltip-content' }, children),
}));

import { CorrectedFieldBadge } from '../corrected-field-badge';

describe('CorrectedFieldBadge', () => {
  // A timestamp far enough in the past to produce a stable "X ago" string.
  const ONE_HOUR_AGO = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  it('renders a Pencil icon with data-test="corrected-field-badge"', () => {
    render(
      <CorrectedFieldBadge userEmail="user@example.com" timestamp={ONE_HOUR_AGO} />,
    );
    expect(screen.getByTestId('corrected-field-badge')).toBeInTheDocument();
  });
```

**Env-stub pattern for the env-driven assertion** (cite RESEARCH.md §"Implementation pattern: vitest env stubbing" + the env-stub fragment from `route.test.ts:91-95`):

```typescript
// From apps/web/app/api/cron/refresh-exchange-rates/__tests__/route.test.ts:86-95:
// Mock global fetch
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

// Set env vars
process.env.OPEN_EXCHANGE_RATES_APP_ID = 'test-app-id';
process.env.CRON_SECRET = 'test-cron-secret';

// Import route handler after mocks
import { GET } from '../route';
```

The pattern: **set `process.env.X` at module top-level (above the import) BEFORE importing the module under test**, because the module-load Zod parse happens at import time. For the per-test override of `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`, use `vi.resetModules()` + dynamic `await import(...)` (the pattern RESEARCH.md sketches in §"Concrete test sketch", lines 326-359).

**Composite target shape for the new test** (synthesized from both analogs):
```typescript
// apps/web/app/home/[account]/shipments/_components/__tests__/email-card-placeholder.test.tsx
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

// Default test env is set in vitest.config.ts test.env (planner adds the new
// key there alongside the existing NEXT_PUBLIC_* keys). Per-test overrides
// reset modules so the shared lib/env/email-domain.ts re-parses.

describe('EmailCardPlaceholder (Phase 49 regression guard for EMDOMAIN-01)', () => {
  const originalEnv = process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN;

  afterEach(() => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = originalEnv;
    vi.resetModules();
  });

  it('renders the placeholder using NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=dev.trizel.ai', async () => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'dev.trizel.ai';
    vi.resetModules();
    const { EmailCardPlaceholder } = await import('../email-card-placeholder');
    render(<EmailCardPlaceholder accountSlug="lovisa" />);
    expect(screen.getByText('shipment+lovisa@dev.trizel.ai')).toBeInTheDocument();
  });

  it('renders the placeholder using NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=qa.trizel.ai', async () => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'qa.trizel.ai';
    vi.resetModules();
    const { EmailCardPlaceholder } = await import('../email-card-placeholder');
    render(<EmailCardPlaceholder accountSlug="lovisa" />);
    expect(screen.getByText('shipment+lovisa@qa.trizel.ai')).toBeInTheDocument();
  });
});
```

**`@kit/ui/*` mocks NOT required:** `apps/web/test/setup.ts:57-72` already provides global mocks for `@kit/ui/card`, `@kit/ui/badge`, `@kit/ui/separator`, etc. Verified by reading `test/setup.ts:57-72` — all three deps of `email-card-placeholder.tsx` (`Card`, `CardContent`, `Badge`) are globally mocked.

#### `apps/web/app/home/[account]/invoices/_components/__tests__/invoice-upload-section.test.tsx` (NEW or extend)

**Analog:** `apps/web/app/home/[account]/invoices/_components/__tests__/extraction-preview.test.tsx:1-80`

**Why this analog:** `invoice-upload-section.tsx` has heavy collaborators (`useMultipleInvoicesRealtime`, `useSupabase`, server actions). The `extraction-preview.test.tsx` is the established heavy-component test in this directory — it shows how to `vi.mock(...)` the server-action imports, the supabase client hooks, and `@kit/ui/sonner`. The new test reuses that mocking shape PLUS the env-stub pattern from the shipments sibling above.

**Heavy-mock pattern from `extraction-preview.test.tsx:1-25`:**
```typescript
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ExtractionPreview } from '../extraction-preview';
import type { ExtractedData } from '../../_lib/schemas/extraction-confirmation.schema';

// Mock the server actions
vi.mock('../../_lib/server/extraction-actions', () => ({
  confirmExtractionAction: vi.fn(() =>
    Promise.resolve({ success: true, message: 'Confirmed' })
  ),
  saveDraftAction: vi.fn(() => Promise.resolve({ success: true, message: 'Draft saved' })),
}));

// Mock toast — mirrors sonner@2.0.7: `toast.promise(p, opts)` returns a
// toast-id object with `.unwrap()` that returns the underlying promise.
vi.mock('@kit/ui/sonner', () => ({
  toast: {
    promise: vi.fn((promise: Promise<unknown>) => ({
      unwrap: () => promise,
    })),
    success: vi.fn(),
    error: vi.fn(),
  },
}));
```

**Adaptation for the new test:** must additionally mock `'../_lib/server/upload-actions'` (for `uploadInvoiceFilesAction`, `retryProcessingAction`), `'../_lib/server/background-processing-actions'`, `'../_lib/hooks/use-invoice-realtime'`, and `'@kit/supabase/hooks/use-supabase'` — all referenced from `invoice-upload-section.tsx:18-22`. Match the `vi.mock('module-path', () => ({ ... }))` shape from extraction-preview.

**Env-stub pattern:** identical to the shipments test above. Reset modules per-test; assert the `<code>` element renders `invoices+{slug}@{ENV_DOMAIN}`.

#### `apps/web/vitest.config.ts:11-20` (extension)

**Analog:** itself (append to existing `test.env` block)

**Current block** (`vitest.config.ts:11-20`):
```typescript
    env: {
      NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
      NEXT_PUBLIC_PRODUCT_NAME: 'TestProduct',
      NEXT_PUBLIC_SITE_TITLE: 'Test Title',
      NEXT_PUBLIC_SITE_DESCRIPTION: 'Test description',
      NEXT_PUBLIC_DEFAULT_THEME_MODE: 'light',
      NEXT_PUBLIC_DEFAULT_LOCALE: 'en',
      NEXT_PUBLIC_SUPABASE_URL: 'http://localhost:54321',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
    },
```

**Required addition** (per RESEARCH.md §"Wave 0 Gaps"):
```typescript
      NEXT_PUBLIC_EMAIL_INGEST_DOMAIN: 'test.trizel.ai',
```

#### `apps/web/test/setup.ts:9-10` (extension)

**Analog:** itself — lines 9-10 establish the `process.env.X = process.env.X ?? '...'` idempotent-default pattern.

**Current lines 6-10** (verbatim):
```typescript
// Env vars required by transitively-loaded services (team-accounts/email)
// when test files import full page-shell components like InvoiceDetailViewClient.
// Set them before any module evaluation kicks in.
process.env.NEXT_PUBLIC_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
process.env.NEXT_PUBLIC_PRODUCT_NAME = process.env.NEXT_PUBLIC_PRODUCT_NAME ?? 'TestProduct';
```

**Required addition** (matches the existing idiom exactly):
```typescript
process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN =
  process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN ?? 'test.trizel.ai';
```

Also add server-side test defaults so any module under test that transitively imports a Zod-validated sender doesn't crash at import time:
```typescript
process.env.EMAIL_SENDER = process.env.EMAIL_SENDER ?? 'noreply@test.trizel.ai';
process.env.EMAIL_FROM = process.env.EMAIL_FROM ?? 'Trizel <noreply@test.trizel.ai>';
process.env.SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? 'support@test.trizel.ai';
```

(This is the recommended additional hardening flagged in RESEARCH.md §"Wave 0 Gaps" — required so the planner's EMDOMAIN-02 refactors don't break unrelated tests at import time.)

## Shared Patterns

### Zod env validation at module load (applied to 11 files)

**Source:** `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts:15-47` + `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts:8-40`
**Apply to:** `lib/env/email-domain.ts` (NEW), `upload-notification.service.ts:59`, `approval-email.service.ts:51`, `notification-service.ts:38`, `rate-card-approval-email.service.ts:53`, `subscription-request-actions.ts` (6 sites), `partner-actions.ts:108`, `admin/accounts/create/route.ts:129`, `admin/accounts/resend-invitation/route.ts:106`, `team-accounts/[accountId]/partners/invite/route.ts:127`

**Two variants — choose by consumer count:**

1. **Single-var collapsed** (matches `packages/otp/src/server/otp-email.service.ts:7-19` and `contact/_lib/server/server-actions.ts:12-27`) — use when the file consumes ONE env var:
```typescript
import { z } from 'zod';

const NOTIFY_FROM = z
  .string({ required_error: 'EMAIL_SENDER is required' })
  .min(1)
  .parse(process.env.EMAIL_SENDER);
```

2. **Multi-var object** (matches `customer-actions.ts:19-47` and `send-vendor-invitation-email-simple.ts:12-40`) — use when the file consumes 2+ env vars (specifically: `subscription-request-actions.ts` needs both `EMAIL_SENDER` and `SUPPORT_EMAIL`):
```typescript
import { z } from 'zod';

const senderEnv = z
  .object({
    emailSender: z.string({ required_error: 'EMAIL_SENDER is required' }).min(1),
    supportEmail: z.string({ required_error: 'SUPPORT_EMAIL is required' }).min(1),
  })
  .parse({
    emailSender: process.env.EMAIL_SENDER,
    supportEmail: process.env.SUPPORT_EMAIL,
  });
```

**Critical placement rule** (per RESEARCH.md §"Validation timing constraint"): the `.parse(...)` MUST execute at module top-level (the const declaration is a top-level statement, NOT inside a class/function body). The `notification-service.ts:38` refactor is the only one where the existing code reads env INSIDE a method — the planner must move the read to module top in that file.

### Module-load throws at import time → vitest needs env defaults BEFORE import

**Source:** `apps/web/test/setup.ts:9-10` (existing idiom) + `apps/web/vitest.config.ts:11-20` (existing `test.env`)
**Apply to:** the 2 new unit tests in EMDOMAIN-05; any other test that transitively imports a refactored module

**Pattern:** add new env keys to BOTH `vitest.config.ts test.env` AND `test/setup.ts` (the existing code adds `NEXT_PUBLIC_SITE_URL` to both — match that pattern for the new var). For per-test override, use `process.env.X = '...'` + `vi.resetModules()` + dynamic `await import(...)`.

### Client-component env read via `NEXT_PUBLIC_` import

**Source:** new `apps/web/lib/env/email-domain.ts`
**Apply to:** `invoice-upload-section.tsx:670`, `email-card-placeholder.tsx:12`

```typescript
import { EMAIL_INGEST_DOMAIN } from '~/lib/env/email-domain';
// ...
const emailAddress = `shipment+${accountSlug}@${EMAIL_INGEST_DOMAIN}`;
```

**Why a shared module instead of inline `process.env.X`:** the regex guard (`^[a-z0-9.-]+\.[a-z]{2,}$`) blocks the operator-error of pasting `https://trizel.ai/` or `noreply@trizel.ai` — these would render but produce broken JSX. Centralizing once means the validation runs once at first import.

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `.planning/phases/49-.../49-DEPLOY.md` (NEW) | doc (runbook) | static markdown | Prior-phase deploy runbooks exist (`.planning/phases/47-*/47-DEPLOY.md` etc.) but planner should consult those directly rather than this pattern map |
| `.planning/phases/49-.../49-UAT.md` (NEW, post-execution) | doc (UAT evidence) | static markdown | Same — prior-phase UAT docs are the analog |
| `apps/web/.env*` files (8 existing + 1 new) | config | static config | Existing structure of each is the analog, but env files are gated by permission settings in this session — planner should diff against existing files at plan-time. CONTEXT.md D-11 enumerates the exact key additions per file. |

## Pattern-Mapping Tripwires (for the planner)

These are tripwires explicitly surfaced by RESEARCH.md or CONTEXT.md that affect pattern application:

1. **`partner-actions.ts:108` uses `'noreply@example.com'`, NOT `'trizel.ai'`** — cite the file by line number in plan tasks; a `grep 'trizel.ai'` will miss it. (Cite: RESEARCH.md Pitfall 6.)

2. **Three NEW in-scope files surfaced by grep are NOT in CONTEXT.md's `<canonical_refs>` punch list:** `admin/accounts/create/route.ts:129`, `admin/accounts/resend-invitation/route.ts:106`, `team-accounts/[accountId]/partners/invite/route.ts:127`. The planner MUST include them in EMDOMAIN-02 — leaving them out re-introduces the silent-fallback footgun. (Cite: RESEARCH.md §"Plan-checker tripwire" line 144.)

3. **`notification-service.ts:38` reads env inside a private class method**, not at module top. The Zod refactor must MOVE the read to module top so fail-fast happens at boot, not on first call. The sibling `getSiteUrl()` method (line 41) is OUT OF SCOPE per D-07.

4. **`subscription-request-actions.ts` has 6 sites that share state across 2 distinct env vars** (`EMAIL_SENDER` 5×, `SUPPORT_EMAIL` 1×). Use the multi-var Zod object pattern (matches `customer-actions.ts:19-47`), not 5 separate single-var declarations.

5. **`approval-email.service.ts:51` and `rate-card-approval-email.service.ts:53` have identical inline literals** (`'Trizel AI <support@trizel.ai>'`) — same refactor shape, two files. Planner can pair them in a single task.

6. **`.env.qa` is documentation-only** — Next.js does not auto-load it (verified against Next.js 16.2.6 docs). Header comment is mandatory per RESEARCH.md §"Recommended approach (Option A)".

7. **`turbo.json` `globalEnv` is pre-existing-incomplete** — `EMAIL_FROM`, `EMAIL_REPLY_TO`, `SUPPORT_EMAIL`, `NEXT_RESEND_WEBHOOK_SECRET` are consumed by the codebase TODAY but absent from the cache list. Phase 49 should fix all 4 + add `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` in one sweep.

8. **`vitest.config.ts test.env` AND `test/setup.ts` both need the new key** — the existing pattern uses both layers (config-level defaults + setup-file ?? fallback). Pick both; the test files inheriting the global mocks from `setup.ts:57-72` for `@kit/ui/card`/`@kit/ui/badge` etc. mean the new shipment-test does NOT need to re-mock those locally.

9. **`invoice-upload-section.tsx` is heavy** (uses `useMultipleInvoicesRealtime`, `useSupabase`, server actions). The test must mock those collaborators OR the planner can scope-narrow to a sub-component extraction — but D-12 does NOT mandate extracting a sub-component, so the existing-component test with collaborator mocks (using `extraction-preview.test.tsx` as the heavy-mock analog) is the path.

## Metadata

**Analog search scope:**
- `apps/web/app/home/[account]/**` (all in-scope refactor targets)
- `apps/web/app/api/**` (3 newly-surfaced route files)
- `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts` (Zod precedent)
- `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts` (Zod precedent)
- `apps/web/lib/env/*` (new module location)
- `apps/web/test/setup.ts` + `apps/web/vitest.config.ts` (test env setup)
- `apps/web/app/home/[account]/invoices/_components/__tests__/extraction-preview.test.tsx` (heavy-test analog)
- `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/corrected-field-badge.test.tsx` (light-test analog)
- `apps/web/app/api/cron/refresh-exchange-rates/__tests__/route.test.ts` (env-stub analog)
- `turbo.json` (build cache config)

**Files read in full or near-full:**
- `email-card-placeholder.tsx` (full file, 35 lines)
- `customer-actions.ts:1-55` (Zod precedent block)
- `send-vendor-invitation-email-simple.ts:1-50` (Zod precedent block)
- `vitest.config.ts` (full)
- `test/setup.ts` (full)
- `turbo.json` (full)
- `corrected-field-badge.test.tsx:1-60` (light-test analog)
- `extraction-preview.test.tsx:1-80` (heavy-test analog)
- `route.test.ts:1-120` (env-stub analog)
- All 11 refactor-target server-side files, around the cited line numbers

**Files not read (gated by permission):**
- All `apps/web/.env*` files — permission denied. CONTEXT.md D-10/D-11 provides the exact key set the planner needs; the structure of each file is `KEY=VALUE` lines with comments, identical across `.env.development` / `.env.production` / etc. per Trizel convention.

**Pattern extraction date:** 2026-05-23
