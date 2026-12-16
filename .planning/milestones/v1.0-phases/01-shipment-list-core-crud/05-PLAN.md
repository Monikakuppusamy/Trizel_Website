---
phase: 01-shipment-list-core-crud
plan: 05
type: execute
wave: 1
depends_on:
  - 01-PLAN
files_modified:
  - apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts
  - apps/web/app/home/[account]/shipments/_lib/server/shipment-mutations.ts
autonomous: true
requirements:
  - CORE-04  # Create shipment
  - CORE-05  # Edit shipment fields
  - CORE-06  # Duplicate PO validation (BR-11)
  - CORE-07  # Future order date validation (BR-01)

must_haves:
  truths:
    - createShipmentAction inserts a new shipment row with po_number, order_placement_date, destination_location, and notes into the shipments table scoped to account_id
    - createShipmentAction rejects duplicate PO numbers per account with a clear error message (unique constraint account_id + po_number)
    - createShipmentAction rejects order_placement_date in the future (after today) with a clear error message
    - createShipmentAction validates input with Zod schema and enforces auth via enhanceAction
    - createShipmentAction returns the created shipment id on success, or throws a descriptive error on validation failure
    - updateShipmentAction updates destination_location, notes, and status fields on an existing shipment
  artifacts:
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-mutations.ts
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts
  key_links:
    - createShipmentAction is consumed by the create shipment form (Plan 06)
    - updateShipmentAction is consumed by the edit shipment form (Plan 06)
    - Both actions use enhanceAction with auth: true from @kit/next/actions
---

<objective>
Implement the server-side create and edit shipment mutations with business rule validation.

Purpose: This plan fills Gap 1 (SC-4) and Gap 2 (SC-5) from VERIFICATION.md by adding createShipmentAction with duplicate PO and future date validation, plus updateShipmentAction for field edits.
Output: Two server files — shipment-mutations.ts (pure DB logic) and updated shipment-actions.ts (server actions wrapping mutations).
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.planning/ROADMAP.md
@.planning/phases/01-shipment-list-core-crud/01-CONTEXT.md
@.planning/phases/01-shipment-list-core-crud/01-VERIFICATION.md

<interfaces>
<!-- From apps/web/supabase/schemas/63-shipment-tracking-core.sql -->
<!-- shipments table key fields for create: -->
<!-- id: uuid (auto-generated) -->
<!-- account_id: uuid NOT NULL (FK to accounts) -->
<!-- po_number: varchar(50) NOT NULL -->
<!-- order_placement_date: date NOT NULL -->
<!-- destination_location: varchar(255) nullable -->
<!-- notes: text nullable -->
<!-- status: shipment_status default 'created' -->
<!-- phase: shipment_phase default 'origin' -->
<!-- is_at_risk: boolean default false -->
<!-- created_by: uuid (FK to auth.users) -->
<!-- UNIQUE(account_id, po_number) — enforced at DB level -->

<!-- From apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts -->
<!-- Existing pattern: enhanceAction with auth: true + Zod schema -->
export const fetchShipmentsAction = enhanceAction(
  async function (data): Promise<ShipmentListData> { ... },
  { auth: true, schema: ShipmentListFiltersSchema },
);

<!-- From @kit/next/actions (enhanceAction) -->
<!-- enhanceAction returns the inner function's return value directly -->
<!-- It throws on auth failure or schema validation error -->
<!-- The second argument to the inner function is the authenticated user object -->
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Create shipment-mutations.ts with create and update logic</name>
  <files>apps/web/app/home/[account]/shipments/_lib/server/shipment-mutations.ts</files>
  <action>
Create `apps/web/app/home/[account]/shipments/_lib/server/shipment-mutations.ts`.

This file contains the pure database mutation logic, separated from the server action wrapper for testability and reuse.

```typescript
import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export interface CreateShipmentInput {
  accountId: string;
  poNumber: string;
  orderPlacementDate: string; // ISO date string (YYYY-MM-DD)
  destinationLocation?: string;
  notes?: string;
}

export interface UpdateShipmentInput {
  shipmentId: string;
  accountId: string;
  destinationLocation?: string;
  notes?: string;
  status?: 'created' | 'booked' | 'in_transit' | 'arrived' | 'customs' | 'delivered' | 'completed';
}

export interface CreateShipmentResult {
  id: string;
  po_number: string;
}

// ----------------------------------------------------------------
// Business Rule Validation
// ----------------------------------------------------------------

/**
 * BR-01: Order placement date must not be in the future.
 * Compares against today (server time, date-only — no timezone edge case).
 */
export function validateOrderPlacementDate(dateStr: string): string | null {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const orderDate = new Date(dateStr + 'T00:00:00');
  if (orderDate > today) {
    return 'Order placement date cannot be in the future';
  }
  return null;
}

/**
 * BR-11: Duplicate PO number per account is rejected.
 * Checks the shipments table for an existing row with the same (account_id, po_number).
 * The DB has a UNIQUE(account_id, po_number) constraint as a safety net,
 * but we check beforehand to return a friendly error message.
 */
export async function checkDuplicatePo(
  accountId: string,
  poNumber: string,
): Promise<string | null> {
  const client = getSupabaseServerClient();
  const { data, error } = await client
    .from('shipments')
    .select('id')
    .eq('account_id', accountId)
    .eq('po_number', poNumber)
    .maybeSingle();

  if (error) {
    throw new Error('Failed to check for duplicate PO number');
  }

  if (data) {
    return `PO number "${poNumber}" already exists for this account`;
  }

  return null;
}

// ----------------------------------------------------------------
// Mutations
// ----------------------------------------------------------------

/**
 * Create a new shipment with business rule validation.
 * - Validates order placement date is not in the future (BR-01)
 * - Checks for duplicate PO number per account (BR-11)
 * - Inserts into shipments table with status='created', phase='origin'
 */
export async function createShipment(
  input: CreateShipmentInput,
  userId: string,
): Promise<CreateShipmentResult> {
  // BR-01: Future date validation
  const dateError = validateOrderPlacementDate(input.orderPlacementDate);
  if (dateError) {
    throw new Error(dateError);
  }

  // BR-11: Duplicate PO validation
  const dupeError = await checkDuplicatePo(input.accountId, input.poNumber);
  if (dupeError) {
    throw new Error(dupeError);
  }

  const client = getSupabaseServerClient();
  const { data, error } = await client
    .from('shipments')
    .insert({
      account_id: input.accountId,
      po_number: input.poNumber,
      order_placement_date: input.orderPlacementDate,
      destination_location: input.destinationLocation || null,
      notes: input.notes || null,
      status: 'created',
      phase: 'origin',
      is_at_risk: false,
      created_by: userId,
      updated_by: userId,
    })
    .select('id, po_number')
    .single();

  if (error) {
    // Handle the DB unique constraint as a fallback
    if (error.code === '23505') {
      throw new Error(`PO number "${input.poNumber}" already exists for this account`);
    }
    console.error('Error creating shipment:', error);
    throw new Error('Failed to create shipment');
  }

  return { id: data.id, po_number: data.po_number };
}

/**
 * Update editable fields on an existing shipment.
 * CORE-05: Edit shipment fields (destination, notes, status).
 */
export async function updateShipment(
  input: UpdateShipmentInput,
  userId: string,
): Promise<void> {
  const client = getSupabaseServerClient();

  const updates: Record<string, unknown> = {
    updated_by: userId,
  };

  if (input.destinationLocation !== undefined) {
    updates.destination_location = input.destinationLocation || null;
  }
  if (input.notes !== undefined) {
    updates.notes = input.notes || null;
  }
  if (input.status !== undefined) {
    updates.status = input.status;
  }

  const { error } = await client
    .from('shipments')
    .update(updates)
    .eq('id', input.shipmentId)
    .eq('account_id', input.accountId);

  if (error) {
    console.error('Error updating shipment:', error);
    throw new Error('Failed to update shipment');
  }
}
```

Key decisions:
- `validateOrderPlacementDate` uses `dateStr + 'T00:00:00'` to avoid timezone-shifted date parsing
- Duplicate PO check uses `maybeSingle()` for clean null check (no error on zero rows)
- DB unique constraint `UNIQUE(account_id, po_number)` is the safety net; application-level check provides friendly error
- `createShipment` sets status='created' and phase='origin' as defaults matching the DB schema
- `updateShipment` only updates fields that are explicitly provided (undefined means "don't change")
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter web typecheck 2>&1 | grep -E "shipment-mutations|error TS" | head -20</automated>
  </verify>
  <done>
    - shipment-mutations.ts exists with createShipment and updateShipment functions
    - validateOrderPlacementDate returns error string for future dates, null for valid dates
    - checkDuplicatePo returns error string for duplicates, null for unique PO
    - TypeScript compiles without errors
  </done>
</task>

<task type="auto">
  <name>Task 2: Add createShipmentAction and updateShipmentAction to shipment-actions.ts</name>
  <files>apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts</files>
  <action>
Add two new server actions to the existing `shipment-actions.ts` file. Keep the existing `fetchShipmentsAction` unchanged.

**Add these imports at the top** (after existing imports):

```typescript
import { createShipment, updateShipment } from './shipment-mutations';
```

**Add these Zod schemas** (after the existing `ShipmentListFiltersSchema`):

```typescript
const CreateShipmentSchema = z.object({
  accountId: z.string().uuid(),
  poNumber: z.string().min(1, 'PO number is required').max(50, 'PO number must be 50 characters or less'),
  orderPlacementDate: z.string().min(1, 'Order placement date is required'),
  destinationLocation: z.string().max(255).optional(),
  notes: z.string().optional(),
});

const UpdateShipmentSchema = z.object({
  shipmentId: z.string().uuid(),
  accountId: z.string().uuid(),
  destinationLocation: z.string().max(255).optional(),
  notes: z.string().optional(),
  status: z.enum(['created', 'booked', 'in_transit', 'arrived', 'customs', 'delivered', 'completed']).optional(),
});
```

**Add these server actions** (after the existing `fetchShipmentsAction`):

```typescript
/**
 * createShipmentAction — creates a new shipment with business rule validation.
 *
 * Business rules enforced:
 *   - BR-01: Order placement date must not be in the future
 *   - BR-11: Duplicate PO number per account is rejected
 *
 * Returns { id, po_number } on success.
 * Throws descriptive error on validation failure (caught by client form).
 */
export const createShipmentAction = enhanceAction(
  async function (data, user) {
    const { accountId, poNumber, orderPlacementDate, destinationLocation, notes } = data;

    // Verify user has access to this account
    const client = getSupabaseServerClient();
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    return createShipment(
      { accountId, poNumber, orderPlacementDate, destinationLocation, notes },
      user.id,
    );
  },
  {
    auth: true,
    schema: CreateShipmentSchema,
  },
);

/**
 * updateShipmentAction — updates editable fields on a shipment.
 *
 * Editable fields: destination_location, notes, status.
 * RLS ensures the user has manage permission on the account.
 */
export const updateShipmentAction = enhanceAction(
  async function (data, user) {
    const { shipmentId, accountId, destinationLocation, notes, status } = data;

    // Verify user has access to this account
    const client = getSupabaseServerClient();
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    await updateShipment(
      { shipmentId, accountId, destinationLocation, notes, status },
      user.id,
    );

    return { success: true };
  },
  {
    auth: true,
    schema: UpdateShipmentSchema,
  },
);
```

Do NOT modify the existing `fetchShipmentsAction` or `ShipmentListFiltersSchema`. Only append the new schemas and actions.
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter web typecheck 2>&1 | grep -E "shipment-actions|error TS" | head -20</automated>
  </verify>
  <done>
    - createShipmentAction and updateShipmentAction exported from shipment-actions.ts
    - Both use enhanceAction with auth: true and Zod schemas
    - createShipmentAction delegates to createShipment (which enforces BR-01 and BR-11)
    - updateShipmentAction delegates to updateShipment
    - Existing fetchShipmentsAction unchanged
    - TypeScript compiles without errors
  </done>
</task>

</tasks>

<verification>
Run `pnpm --filter web typecheck` — zero TypeScript errors in shipment-mutations.ts and shipment-actions.ts.
Confirm createShipmentAction and updateShipmentAction are exported alongside fetchShipmentsAction.
Confirm createShipment validates future date and duplicate PO before insert.
</verification>

<success_criteria>
- createShipmentAction creates a shipment with po_number, order_placement_date, destination_location, notes
- Duplicate PO number per account throws "PO number already exists" error (CORE-06 / BR-11)
- Future order_placement_date throws "cannot be in the future" error (CORE-07 / BR-01)
- updateShipmentAction updates destination_location, notes, and status (CORE-05)
- Both actions enforce auth and validate with Zod schemas
</success_criteria>

<output>
After completion, create `.planning/phases/01-shipment-list-core-crud/01-shipment-list-core-crud-05-SUMMARY.md` with:
- Files created/modified
- Business rules implemented (BR-01, BR-11)
- Server actions exported
- TypeScript verification result
</output>
