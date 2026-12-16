# Server Actions Pattern

All data mutations in Trizel use Next.js Server Actions wrapped with `enhanceAction` from `@kit/next/actions`.

---

## enhanceAction

**Source**: `packages/next/src/actions/index.ts`
**Import**: `import { enhanceAction } from '@kit/next/actions';`

### Signature

```typescript
enhanceAction<Args, Response, Config>(
  fn: (data: ValidatedData, user: JWTUserData | undefined) => Response | Promise<Response>,
  config: {
    auth?: boolean;       // Default: true. Require authentication.
    captcha?: boolean;    // Default: false. Require CAPTCHA token.
    schema?: ZodType;     // Optional Zod schema for input validation.
  }
)
```

### What It Does

1. **Schema validation**: If `config.schema` is provided, the input `params` are parsed with `safeParseAsync()`. Invalid input throws an error with the Zod error message.
2. **CAPTCHA verification**: If `config.captcha` is true, extracts `captchaToken` from the params and verifies it via `verifyCaptchaToken()`.
3. **Authentication**: If `config.auth` is true (default), calls `requireUser(getSupabaseServerClient())` to verify the JWT. If the user is not authenticated, `redirect()` is called to the login page. The authenticated user data is passed as the second argument to the handler function.
4. **Handler execution**: Calls the provided function with validated data and the authenticated user.

### Return Value

`enhanceAction` returns an async function that can be called directly from client components or form submissions. The return type matches whatever the handler function returns.

---

## Standard Server Action File Structure

Server actions live in `_lib/server/server-actions.ts` within each route directory:

```
app/home/[account]/invoices/
  _lib/
    server/
      server-actions.ts    # All mutations for this route
    schemas.ts             # Zod schemas (shared between client and server)
```

### Complete Example

```typescript
// _lib/schemas.ts
import { z } from 'zod';

export const CreateInvoiceSchema = z.object({
  accountId: z.string().uuid(),
  invoiceNumber: z.string().min(1),
  vendorAccountId: z.string().uuid().optional(),
  totalAmount: z.number().positive(),
  currency: z.string().length(3),
});

// _lib/server/server-actions.ts
'use server';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getLogger } from '@kit/shared/logger';
import { revalidatePath } from 'next/cache';

import { CreateInvoiceSchema } from '../schemas';

export const createInvoiceAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const client = getSupabaseServerClient();

    logger.info(
      { name: 'createInvoice', userId: user.id, accountId: data.accountId },
      'Creating invoice',
    );

    const { data: invoice, error } = await client
      .from('invoices')
      .insert({
        account_id: data.accountId,
        invoice_number: data.invoiceNumber,
        vendor_account_id: data.vendorAccountId,
        total_amount: data.totalAmount,
        currency: data.currency,
        status: 'received',
      })
      .select()
      .single();

    if (error) {
      logger.error({ error }, 'Failed to create invoice');
      return { error: 'Failed to create invoice' };
    }

    revalidatePath('/home/[account]/invoices');
    return { success: true, invoiceId: invoice.id };
  },
  {
    auth: true,
    schema: CreateInvoiceSchema,
  },
);
```

---

## Calling Server Actions from Client Components

```typescript
'use client';

import { useTransition } from 'react';
import { toast } from '@kit/ui/sonner';
import { createInvoiceAction } from '../_lib/server/server-actions';

function CreateInvoiceButton({ accountId }: { accountId: string }) {
  const [isPending, startTransition] = useTransition();

  const handleCreate = () => {
    startTransition(async () => {
      const result = await createInvoiceAction({
        accountId,
        invoiceNumber: 'INV-001',
        totalAmount: 1500,
        currency: 'AUD',
      });

      if ('error' in result) {
        toast.error(result.error);
      } else {
        toast.success('Invoice created');
      }
    });
  };

  return (
    <button onClick={handleCreate} disabled={isPending}>
      {isPending ? 'Creating...' : 'Create Invoice'}
    </button>
  );
}
```

### With React Hook Form

```typescript
'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTransition } from 'react';
import { toast } from '@kit/ui/sonner';

import { CreateInvoiceSchema } from '../_lib/schemas';
import { createInvoiceAction } from '../_lib/server/server-actions';

function CreateInvoiceForm({ accountId }: { accountId: string }) {
  const [isPending, startTransition] = useTransition();

  const form = useForm({
    resolver: zodResolver(CreateInvoiceSchema),
    defaultValues: {
      accountId,
      invoiceNumber: '',
      totalAmount: 0,
      currency: 'AUD',
    },
  });

  const onSubmit = (data: z.infer<typeof CreateInvoiceSchema>) => {
    startTransition(async () => {
      await toast.promise(createInvoiceAction(data), {
        loading: 'Creating invoice...',
        success: 'Invoice created!',
        error: 'Failed to create invoice',
      });
    });
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)}>
        {/* form fields */}
      </form>
    </Form>
  );
}
```

---

## Error Handling Rules

### Return Errors, Don't Throw

Server actions should return error objects rather than throwing exceptions:

```typescript
// Good: return error object
if (error) {
  return { error: 'Something went wrong' };
}

// Bad: throwing in server action
if (error) {
  throw new Error('Something went wrong');  // Don't do this
}
```

### redirect() Throws NEXT_REDIRECT

The `redirect()` function from `next/navigation` throws a special `NEXT_REDIRECT` error internally. Do not wrap `redirect()` calls in try/catch blocks, and do not re-throw if caught:

```typescript
// Good: redirect outside try/catch
const result = await someOperation();
if (result.success) {
  redirect('/home/account/invoices');  // This throws internally -- let it propagate
}

// Bad: redirect inside try/catch
try {
  redirect('/somewhere');  // This throws NEXT_REDIRECT
} catch (e) {
  // This catches the redirect and breaks navigation!
}
```

---

## Common Server Action Patterns

### Without Authentication (auth: false)

For public-facing operations like contact forms:

```typescript
export const submitContactAction = enhanceAction(
  async function (data) {
    // user is undefined when auth: false
    await sendEmail(data.email, data.message);
    return { success: true };
  },
  {
    auth: false,
    schema: ContactSchema,
  },
);
```

### With Revalidation

After mutations that affect displayed data, revalidate the cache:

```typescript
import { revalidatePath } from 'next/cache';

export const updateInvoiceAction = enhanceAction(
  async function (data, user) {
    // ... perform update ...
    revalidatePath(`/home/${data.accountSlug}/invoices`);
    return { success: true };
  },
  { auth: true, schema: UpdateInvoiceSchema },
);
```

### With Admin Client

For operations requiring RLS bypass (rare):

```typescript
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

export const adminApproveAction = enhanceAction(
  async function (data, user) {
    // Manual authorization check (admin client bypasses RLS!)
    const adminClient = getSupabaseServerAdminClient();

    // Verify caller is super admin
    const { data: userData } = await adminClient.auth.admin.getUserById(user.id);
    if (userData?.user?.user_metadata?.role !== 'super-admin') {
      return { error: 'Unauthorized' };
    }

    // Now safe to use admin client
    await adminClient.from('subscriptions').update({ status: 'active' }).eq('id', data.subscriptionId);
    return { success: true };
  },
  { auth: true, schema: ApproveSchema },
);
```

---

## Real Examples in the Codebase

Key server action files:

| Location | Purpose |
|----------|---------|
| `app/home/[account]/_lib/server/server-actions.ts` | Team account operations |
| `app/home/[account]/invoices/_lib/server/server-actions.ts` | Invoice CRUD and processing |
| `app/home/[account]/rate-cards/_lib/server/server-actions.ts` | Rate card management |
| `app/home/[account]/vendors/_lib/server/server-actions.ts` | Vendor invitation and management |
| `app/home/[account]/customers/_lib/server/server-actions.ts` | Customer management |
| `app/home/[account]/settings/_lib/server/server-actions.ts` | Team settings updates |
| `app/home/(user)/settings/_lib/server/server-actions.ts` | Personal settings |
| `app/(auth)/_lib/server/server-actions.ts` | Authentication flows |
| `app/admin/_lib/server/server-actions.ts` | Super admin operations |
