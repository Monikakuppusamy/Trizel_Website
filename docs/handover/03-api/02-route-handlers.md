# Route Handlers

> **Removed by TRZ-528 (24 Nov 2026):** `admin/applications` and the `/api/admin/applications/{shipper,lsp}` routes no longer exist; applications are reviewed at `admin/account-applications` (`docs/business/07-admin-master-data.md`).

REST API endpoints in Trizel use Next.js Route Handlers (files named `route.ts`) wrapped with `enhanceRouteHandler` from `@kit/next/routes`.

---

## enhanceRouteHandler

**Source**: `packages/next/src/routes/index.ts`
**Import**: `import { enhanceRouteHandler } from '@kit/next/routes';`

### Signature

```typescript
enhanceRouteHandler<Body, Params>(
  handler: (params: {
    request: NextRequest;
    user: JWTUserData | undefined;     // undefined when auth: false
    body: ValidatedBody | undefined;    // undefined when no schema
    params: Record<string, string>;     // URL path parameters
  }) => NextResponse | Response | Promise<NextResponse | Response>,
  config?: {
    auth?: boolean;       // Default: true
    captcha?: boolean;    // Default: false
    schema?: ZodType;     // Optional body validation
  }
)
```

### What It Does

1. **CAPTCHA verification**: If enabled, reads `x-captcha-token` header and verifies it
2. **Authentication**: If `auth` is true (default), verifies the JWT via `requireUser()`. Redirects to login if not authenticated.
3. **Body validation**: If `schema` is provided, parses the request JSON body with `safeParseAsync()`. Returns 400 with error details on validation failure.
4. **Path parameters**: Awaits `routeParams.params` and passes them to the handler as `params`.
5. **Handler execution**: Calls the handler with all resolved values.

### Return Value

Returns a standard Next.js route handler function that can be exported as `GET`, `POST`, `PUT`, `DELETE`, etc.

---

## File Convention

Route handlers live in `route.ts` files within the `app/api/` directory:

```
app/api/
  admin/
    accounts/
      create/
        route.ts          # POST /api/admin/accounts/create
  approve/
    route.ts              # POST /api/approve
  lsp/
    [lspAccountId]/
      route.ts            # GET /api/lsp/[lspAccountId]
      customers/
        route.ts          # GET /api/lsp/[lspAccountId]/customers
  email/
    ingest/
      route.ts            # POST /api/email/ingest
  db/
    webhook/
      route.ts            # POST /api/db/webhook
  process-email-queue/
    route.ts              # POST /api/process-email-queue
  health/
    route.ts              # GET /api/health
```

---

## Complete Example

```typescript
// app/api/invoices/route.ts
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

const CreateInvoiceSchema = z.object({
  accountId: z.string().uuid(),
  invoiceNumber: z.string().min(1),
  totalAmount: z.number().positive(),
});

export const POST = enhanceRouteHandler(
  async function ({ body, user, request }) {
    const client = getSupabaseServerClient();

    const { data, error } = await client
      .from('invoices')
      .insert({
        account_id: body.accountId,
        invoice_number: body.invoiceNumber,
        total_amount: body.totalAmount,
        status: 'received',
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'Failed to create invoice' },
        { status: 500 },
      );
    }

    return NextResponse.json({ data }, { status: 201 });
  },
  {
    auth: true,
    schema: CreateInvoiceSchema,
  },
);
```

---

## Key API Routes

### POST /api/admin/accounts/create

**Auth**: Super admin only (manual check inside handler)
**Purpose**: Create new business accounts (shipper or LSP) from the admin panel. Calls `public.create_team_account()` database function, sets `account_type`, creates the initial user, and sends an invitation email.

### POST /api/approve

**Auth**: Token-based (magic link)
**Purpose**: External invoice approval via magic link. Shippers receive an email with an approval link that, when clicked, approves the invoice without requiring a full login.

### GET /api/lsp/[lspAccountId]/customers

**Auth**: Authenticated (LSP member)
**Purpose**: Fetches the customer list for an LSP account. Used by the LSP dashboard to display connected shipper customers.

### POST /api/process-email-queue

**Auth**: Service-level (cron/webhook)
**Purpose**: Processes queued incoming emails. Emails forwarded to the platform are queued and processed asynchronously -- this endpoint triggers the processing.

### POST /api/email/ingest

**Auth**: Webhook signature verification
**Purpose**: Resend webhook endpoint for incoming email processing. Receives email data from Resend's inbound email feature and queues it for processing.

### POST /api/db/webhook

**Auth**: Webhook secret verification
**Purpose**: Database webhook handler. Supabase sends webhooks on table changes (inserts, updates, deletes). This endpoint dispatches to the appropriate handler based on the table and operation.

### GET /api/health

**Auth**: None
**Purpose**: Health check endpoint for monitoring. Returns 200 OK.

### Additional API Routes

| Route | Method | Purpose |
|-------|--------|---------|
| `/api/admin/accounts/*` | Various | Account management (CRUD, subscription approval) |
| `/api/admin/applications/*` | Various | Application/onboarding management |
| `/api/admin/pricing-tiers/*` | Various | Pricing tier configuration |
| `/api/admin/pricing-limits/*` | Various | Usage limit management |
| `/api/admin/charge-codes/*` | Various | Global charge code management |
| `/api/admin/email-sequences/*` | Various | Email sequence/drip campaign management |
| `/api/admin/overage-rules/*` | Various | Overage billing rules |
| `/api/admin/incoterms/*` | Various | Incoterm reference data |
| `/api/admin/transport-mode-mappings/*` | Various | Transport mode mapping configuration |
| `/api/rate-cards/*` | Various | Rate card CRUD and operations |
| `/api/rate-card-templates/*` | Various | Rate card template management |
| `/api/charge-templates/*` | Various | Charge code template management |
| `/api/invoices/*` | Various | Invoice operations |
| `/api/vendor/*` | Various | Vendor-facing endpoints |
| `/api/vendors/*` | Various | Vendor management from shipper side |
| `/api/exchange-rates/*` | GET | Currency exchange rate lookup |
| `/api/reference-data/*` | GET | Reference data (locations, carriers, etc.) |
| `/api/token-usage/*` | Various | AI token usage tracking |
| `/api/usage/*` | GET | Account usage statistics |
| `/api/billing/*` | Various | Billing and subscription endpoints |
| `/api/cron/*` | POST | Cron job endpoints (scheduled tasks) |

---

## Authentication Modes

### Standard JWT Auth (default)

Most endpoints use `auth: true` which validates the Supabase JWT from the request cookies:

```typescript
export const GET = enhanceRouteHandler(
  async function ({ user }) {
    // user.id, user.email, user.app_metadata available
  },
  { auth: true },
);
```

### No Auth (public endpoints)

Health checks and public API endpoints:

```typescript
export const GET = enhanceRouteHandler(
  async function ({ request }) {
    return NextResponse.json({ status: 'ok' });
  },
  { auth: false },
);
```

### Webhook Auth (manual verification)

For external webhooks (Resend, Supabase DB webhooks), authentication is verified manually using shared secrets:

```typescript
export async function POST(request: NextRequest) {
  const signature = request.headers.get('x-webhook-signature');

  if (!verifyWebhookSignature(signature, await request.text())) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  // Process webhook...
}
```

### Token-Based Auth (magic links)

Some endpoints use one-time tokens for operations like invoice approval:

```typescript
export async function POST(request: NextRequest) {
  const { token } = await request.json();

  // Verify token from database
  const { data } = await adminClient
    .from('one_time_tokens')
    .select('*')
    .eq('token', token)
    .single();

  if (!data) {
    return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
  }

  // Process the operation...
}
```

---

## Error Response Convention

API routes follow a consistent error response format:

```typescript
// Validation error (400)
NextResponse.json({ error: 'Invalid request body' }, { status: 400 })

// Authentication error (401)
NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

// Authorization error (403)
NextResponse.json({ error: 'Forbidden' }, { status: 403 })

// Not found (404)
NextResponse.json({ error: 'Resource not found' }, { status: 404 })

// Server error (500)
NextResponse.json({ error: 'Internal server error' }, { status: 500 })

// Success with data
NextResponse.json({ data: result }, { status: 200 })

// Created
NextResponse.json({ data: created }, { status: 201 })
```
