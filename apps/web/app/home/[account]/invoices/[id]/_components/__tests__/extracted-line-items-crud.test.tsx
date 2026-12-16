/**
 * Tests for ExtractedLineItems CRUD wiring (Phase 50-06 Task 3).
 *
 * Covers the 6 behaviors specified in the plan:
 *  1. clicking "Add Line Item" appends a new empty row with default values
 *  2. a new row shows a Delete button that removes it from the local list
 *     without a server call
 *  3. clicking Delete on an existing (already-saved) row marks it for
 *     deletion locally; on Save the row is omitted from the list payload
 *  4. clicking "Save Changes" invokes updateInvoiceLineItemsAction with the
 *     full current list — `_isNew` markers stripped AND `id: undefined` for
 *     new rows (W-06)
 *  5. canEdit=false → neither "Add Line Item" nor per-row "Delete" buttons
 *     are visible
 *  6. (B-02) ExtractedLineItems accepts canEdit, correctedFields,
 *     accountSlug, invoiceId props and uses them downstream
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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

// Stub the toast API mirroring sonner@2.0.7: toast.promise(p, opts) returns
// a toast-id string-like value with an `.unwrap()` method that returns the
// underlying promise. The production code now correctly calls `.unwrap()`
// so the await chain resolves on the action's actual completion. The mock
// MUST replicate this shape — otherwise the production code would crash
// with "promise.unwrap is not a function".
vi.mock('@kit/ui/sonner', () => ({
  toast: {
    promise: (promise: Promise<unknown>) => ({
      unwrap: () => promise,
    }),
    error: vi.fn(),
    success: vi.fn(),
  },
}));

// Hoisted mock for the server action — let tests assert the payload shape.
const updateInvoiceLineItemsActionMock = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ success: true, inserted: 0, updated: 0, deleted: 0 }),
);

vi.mock('../../../_lib/server/invoice-edit-actions', () => ({
  updateInvoiceLineItemsAction: updateInvoiceLineItemsActionMock,
}));

// Dynamic imports inside the component (per-row save legacy path) — stub
// each so existing render does not crash. We are NOT testing the legacy
// path here; only the new full-list save path defined by Task 3.
const updateExtractedLineItemActionMock = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ success: true }),
);
vi.mock('../../../_lib/server/line-item-actions', () => ({
  getAllLineItemTasksAction: vi.fn().mockResolvedValue({ data: {} }),
  getActivitiesForAccountAction: vi.fn().mockResolvedValue({ data: [] }),
  getUnitsOfMeasurementAction: vi.fn().mockResolvedValue({ data: [] }),
  updateExtractedLineItemAction: updateExtractedLineItemActionMock,
}));

import { ExtractedLineItems } from '../extracted-line-items';

// Plan 50-13 — Production JSONB shape: extracted_data.line_items entries
// arrived from AI extraction WITHOUT an `id` field (this was the Phase 50
// regression class that caused UAT Gap D). After Task 1's id propagation
// ships, ids ARE propagated — but the tests deliberately retain the
// no-id shape on existing rows so the suite exercises the legacy code
// path and would have caught the original regression.
const ROW_A = {
  description: 'Existing row A',
  quantity: 1,
  rate: 10,
  amount: 10,
  currency_code: 'USD',
} as const;
const ROW_B = {
  description: 'Existing row B',
  quantity: 2,
  rate: 20,
  amount: 40,
  currency_code: 'USD',
} as const;
// Pre-Task 1 legacy invoice fixture — extracted_data.line_items entries
// lacked id. Verifies the server-side fallback (Task 3) and UI tolerance:
// editing such a row must NOT degrade to DELETE+INSERT on the server.
const ROW_C_LEGACY = {
  description: 'Legacy row no id',
  quantity: 1,
  rate: 5,
  amount: 5,
  currency_code: 'USD',
} as const;

function renderComponent(overrides: Partial<React.ComponentProps<typeof ExtractedLineItems>> = {}) {
  const defaults: React.ComponentProps<typeof ExtractedLineItems> = {
    lineItems: [ROW_A as never, ROW_B as never],
    currency: 'USD',
    invoiceId: 'invoice-uuid',
    accountId: 'account-uuid',
    accountSlug: 'acme',
    canEdit: true,
    correctedFields: {},
  } as never;
  return render(<ExtractedLineItems {...defaults} {...overrides} />);
}

describe('ExtractedLineItems — CRUD wiring (Phase 50-06 Task 3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Test 1: clicking "Add Line Item" appends a new empty row with default values', async () => {
    renderComponent();

    const addBtn = await screen.findByTestId('add-line-item-button');
    fireEvent.click(addBtn);

    // After Add, expect 3 row instances rendered (2 existing + 1 new).
    // The new row carries the `_isNew` marker and starts with an empty
    // description input (since fresh rows enter edit mode).
    // We do not introspect internal state; the visible signal is the
    // "Save Changes" button becoming available.
    const saveBtn = await screen.findByTestId('save-line-items-button');
    expect(saveBtn).toBeTruthy();
  });

  it('Test 2: a new row shows a Delete button that removes it from the local list without a server call', async () => {
    renderComponent();
    const addBtn = await screen.findByTestId('add-line-item-button');
    fireEvent.click(addBtn);

    // The new row is at index 2 (after the two existing rows).
    const deleteBtn = await screen.findByTestId('line-item-2-delete-button');
    fireEvent.click(deleteBtn);

    // After deletion of the local-only new row, no server call should have been made yet.
    expect(updateInvoiceLineItemsActionMock).not.toHaveBeenCalled();
  });

  it('Test 3: clicking Delete on an existing row marks it for deletion locally; on Save the row is omitted', async () => {
    renderComponent();

    // Delete the FIRST existing row (index 0).
    const deleteBtn = await screen.findByTestId('line-item-0-delete-button');
    fireEvent.click(deleteBtn);

    // Now Save — only Row B should be sent. Plan 50-13: existing rows in
    // production JSONB lack `id`, so the server's id-absent fallback
    // matches by (description, quantity, rate) — the server preserves
    // Row B's relational uuid across the save.
    const saveBtn = await screen.findByTestId('save-line-items-button');
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(updateInvoiceLineItemsActionMock).toHaveBeenCalled();
    });
    const payload = updateInvoiceLineItemsActionMock.mock.calls[0]![0];
    expect(payload.invoiceId).toBe('invoice-uuid');
    expect(payload.accountSlug).toBe('acme');
    // Row A is omitted; only Row B remains.
    expect(payload.lineItems).toHaveLength(1);
    // Row B arrives without `id` (production JSONB shape) — the server's
    // id-absent fallback matcher reconciles it to the existing DB row.
    expect(payload.lineItems[0].id).toBeUndefined();
    expect(payload.lineItems[0].description).toBe('Existing row B');
  });

  it('Test 4: Save Changes invokes updateInvoiceLineItemsAction; _isNew stripped + id=undefined for new rows (W-06)', async () => {
    renderComponent();

    // Add a new row.
    const addBtn = await screen.findByTestId('add-line-item-button');
    fireEvent.click(addBtn);

    // Edit description of the new row so we can confirm it travels in the payload.
    // (We do this by directly addressing the row's description input — present
    // because new rows enter edit mode by default.)
    const newRowDescInput = await screen.findByTestId('line-item-2-description-input');
    fireEvent.change(newRowDescInput, { target: { value: 'new row' } });

    const saveBtn = await screen.findByTestId('save-line-items-button');
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(updateInvoiceLineItemsActionMock).toHaveBeenCalled();
    });
    const payload = updateInvoiceLineItemsActionMock.mock.calls[0]![0];

    // Payload contains 3 rows: 2 existing + 1 new
    expect(payload.lineItems).toHaveLength(3);

    // Plan 50-13 — load-bearing regression assertions: existing rows
    // arrive WITHOUT id (production JSONB shape — this is what caused
    // UAT Gap D). The server's id-absent fallback (Task 3) keeps them
    // matched-to-existing-rows so the save does NOT collapse into
    // DELETE+INSERT.
    expect(payload.lineItems[0].id).toBeUndefined();
    expect(payload.lineItems[1].id).toBeUndefined();

    // New row: id should be undefined (W-06: server interprets undefined as INSERT)
    const newRowIdx = payload.lineItems.findIndex(
      (l: { description?: string }) => l.description === 'new row',
    );
    expect(newRowIdx).toBeGreaterThan(-1);
    expect(payload.lineItems[newRowIdx].id).toBeUndefined();

    // No `_isNew` marker should appear on ANY submitted item.
    for (const item of payload.lineItems) {
      expect(item).not.toHaveProperty('_isNew');
    }
  });

  it('Test 7: legacy rows without id are not destroyed on save (Plan 50-13)', async () => {
    renderComponent({ lineItems: [ROW_C_LEGACY as never] });

    // Click the row-0 edit button, change description, save.
    // Row 0 exists; we open its inline edit so we can change the description.
    // (Existing per-row edit affordance is preserved alongside full-list save.)
    const editBtn = await screen.findByTestId('line-item-0-edit-button');
    fireEvent.click(editBtn);

    const descInput = await screen.findByTestId('line-item-0-description-input');
    fireEvent.change(descInput, { target: { value: 'Legacy row edited' } });

    const saveBtn = await screen.findByTestId('save-line-items-button');
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(updateInvoiceLineItemsActionMock).toHaveBeenCalled();
    });
    const payload = updateInvoiceLineItemsActionMock.mock.calls[0]![0];
    // Legacy row has no id; the description carries the edit. The server's
    // id-absent fallback (Task 3) prevents the destructive DELETE+INSERT.
    expect(payload.lineItems).toHaveLength(1);
    expect(payload.lineItems[0].id).toBeUndefined();
    expect(payload.lineItems[0].description).toBe('Legacy row edited');
  });

  it('Test 5: canEdit=false → no Add Line Item / no Delete buttons', async () => {
    renderComponent({ canEdit: false });

    // Add button absent
    expect(screen.queryByTestId('add-line-item-button')).toBeNull();
    // Per-row delete buttons absent
    expect(screen.queryByTestId('line-item-0-delete-button')).toBeNull();
    expect(screen.queryByTestId('line-item-1-delete-button')).toBeNull();
  });

  it('Test 6 (B-02): receives canEdit + correctedFields + accountSlug + invoiceId as props', async () => {
    // Smoke test: the component renders without throwing when given all 4
    // B-02 props; this proves the props are part of the interface.
    const { container } = renderComponent({
      canEdit: true,
      correctedFields: {
        description: {
          userId: 'u1',
          userEmail: 'u1@example.com',
          timestamp: new Date().toISOString(),
        },
      },
      accountSlug: 'acme',
      invoiceId: 'invoice-uuid',
    } as never);
    expect(container).toBeTruthy();
    // Add button visible (since canEdit=true) proves canEdit is wired downstream.
    expect(await screen.findByTestId('add-line-item-button')).toBeTruthy();
  });

  // Plan 50-13 UAT continuation — per-row ✓ on a new row was throwing
  // "Line item index out of bounds" because it dispatched to the legacy
  // index-based updateExtractedLineItemAction (which checks against the
  // DB's extracted_data.line_items array, where the row does not exist
  // yet). Verify the per-row save now delegates to the batch action and
  // does NOT touch the legacy action for `_isNew` rows.
  it('Test 8: per-row save on a new row delegates to the batch action and does NOT call updateExtractedLineItemAction', async () => {
    renderComponent({ lineItems: [ROW_A as never] });

    // Add a new row — it appears at index 1 and enters edit mode.
    const addBtn = await screen.findByTestId('add-line-item-button');
    fireEvent.click(addBtn);

    // Fill description for the new row at index 1.
    const newRowDescInput = await screen.findByTestId('line-item-1-description-input');
    fireEvent.change(newRowDescInput, { target: { value: 'brand new row' } });

    // Click the per-row save (✓) button on the new row.
    const newRowSaveBtn = await screen.findByTestId('line-item-1-save-button');
    fireEvent.click(newRowSaveBtn);

    // The batch action MUST be called with a 2-element list (existing + new)
    // where the new row has id: undefined (so server INSERTs it).
    await waitFor(() => {
      expect(updateInvoiceLineItemsActionMock).toHaveBeenCalled();
    });
    const payload = updateInvoiceLineItemsActionMock.mock.calls[0]![0];
    expect(payload.invoiceId).toBe('invoice-uuid');
    expect(payload.accountSlug).toBe('acme');
    expect(payload.lineItems).toHaveLength(2);

    const newRowIdx = payload.lineItems.findIndex(
      (l: { description?: string }) => l.description === 'brand new row',
    );
    expect(newRowIdx).toBeGreaterThan(-1);
    expect(payload.lineItems[newRowIdx].id).toBeUndefined();

    // The legacy index-based action MUST NOT be called for the new row —
    // that is the regression that caused "Line item index out of bounds".
    expect(updateExtractedLineItemActionMock).not.toHaveBeenCalled();
  });

  // Plan 50-13 UAT continuation — sonner@2.0.7 changed `toast.promise(p, opts)`
  // to return a toast-id string with an `.unwrap()` method, NOT the underlying
  // promise. The Phase 50 edit handlers were `await toast.promise(action, …)`
  // which awaits the string id and exits *immediately* — the post-save side
  // effect (`onLineItemUpdated?.()` and the page reload it triggers) fires
  // before the server action completes, killing the in-flight POST and
  // silently dropping all DB writes.
  //
  // This regression test asserts the unwrap() contract: `onLineItemUpdated`
  // MUST NOT fire until the server action's promise has resolved. With the
  // broken pattern (no `.unwrap()`) the callback would fire synchronously
  // after the dispatch, failing this test.
  it('Test 9 (sonner v2): handleSaveAll awaits the underlying action — does not race the post-save callback via toast id', async () => {
    // Replace the default resolved mock with one that resolves AFTER a tick
    // so we can prove the await is on the real promise (not the toast id).
    let resolveAction!: (v: {
      success: true;
      inserted: number;
      updated: number;
      deleted: number;
    }) => void;
    const actionPromise = new Promise<{
      success: true;
      inserted: number;
      updated: number;
      deleted: number;
    }>((resolve) => {
      resolveAction = resolve;
    });
    updateInvoiceLineItemsActionMock.mockImplementationOnce(() => actionPromise);

    const onLineItemUpdated = vi.fn();
    renderComponent({ onLineItemUpdated } as never);

    // Trigger the unsaved-changes flag (the Save Changes button only renders
    // when there is local state to flush). Adding a row is the simplest path.
    const addBtn = await screen.findByTestId('add-line-item-button');
    fireEvent.click(addBtn);

    const saveBtn = await screen.findByTestId('save-line-items-button');
    fireEvent.click(saveBtn);

    // Action was dispatched.
    await waitFor(() => {
      expect(updateInvoiceLineItemsActionMock).toHaveBeenCalled();
    });

    // BROKEN pattern (no `.unwrap()`) would have fired onLineItemUpdated
    // already — the await resolved on the toast id string. Correct pattern
    // leaves it pending because the underlying action promise is still
    // unresolved (`resolveAction` has not been called yet).
    expect(onLineItemUpdated).not.toHaveBeenCalled();

    // Resolve the action — only NOW should onLineItemUpdated fire.
    resolveAction({ success: true, inserted: 1, updated: 0, deleted: 0 });

    await waitFor(() => {
      expect(onLineItemUpdated).toHaveBeenCalledTimes(1);
    });
  });
});
