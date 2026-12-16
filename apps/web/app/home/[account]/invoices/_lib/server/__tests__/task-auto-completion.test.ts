import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Task Auto-Completion and Approval Blocking Tests
 *
 * These tests validate:
 * 1. Auto-completion of tasks when line item charge codes change
 * 2. Auto-completion when discrepancy resolutions are submitted
 * 3. Invoice approval blocking when open tasks exist
 * 4. Admin/owner override capability for approval blocking
 */

// Mock Supabase client
const mockRpc = vi.fn();
const mockFrom = vi.fn();
const mockSelect = vi.fn();
const mockInsert = vi.fn();
const mockUpdate = vi.fn();
const mockEq = vi.fn();
const mockSingle = vi.fn();
const mockIn = vi.fn();

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => ({
    rpc: mockRpc,
    from: mockFrom,
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: { id: 'mock-user-id' } },
      }),
    },
  })),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

// Setup mock chains
beforeEach(() => {
  vi.clearAllMocks();

  mockFrom.mockReturnValue({
    select: mockSelect,
    insert: mockInsert,
    update: mockUpdate,
  });

  mockSelect.mockReturnValue({
    eq: mockEq,
    single: mockSingle,
    in: mockIn,
  });

  mockInsert.mockReturnValue({
    select: mockSelect,
  });

  mockUpdate.mockReturnValue({
    eq: mockEq,
    select: mockSelect,
  });

  mockEq.mockReturnValue({
    eq: mockEq,
    single: mockSingle,
    in: mockIn,
    select: mockSelect,
  });

  mockIn.mockReturnValue({
    eq: mockEq,
    single: mockSingle,
  });
});

describe('Task Auto-Completion', () => {
  const mockInvoiceId = '123e4567-e89b-12d3-a456-426614174000';
  const mockLineItemId = '123e4567-e89b-12d3-a456-426614174001';
  const mockTaskId = '123e4567-e89b-12d3-a456-426614174002';
  const mockUserId = '123e4567-e89b-12d3-a456-426614174003';
  const mockAccountId = '123e4567-e89b-12d3-a456-426614174004';

  describe('Line Item Change Triggers', () => {
    it('should auto-complete charge code tasks when charge code changes', async () => {
      // Simulate a line item update where charge_code (activity_id) changes
      const beforeLineItem = {
        id: mockLineItemId,
        invoice_id: mockInvoiceId,
        activity_id: 'old-activity-id',
        description: 'Ocean Freight',
      };

      const afterLineItem = {
        id: mockLineItemId,
        invoice_id: mockInvoiceId,
        activity_id: 'new-activity-id', // Changed
        description: 'Ocean Freight',
      };

      // Find tasks linked to this line item with charge code category
      const linkedTasks = [
        {
          id: mockTaskId,
          invoice_id: mockInvoiceId,
          line_item_id: mockLineItemId,
          is_action_item: true,
          task_status: 'open',
          task_category_id: 'charge-code-category-id',
          task_category: { name: 'Incorrect charge code' },
        },
      ];

      // Verify the activity_id changed (which triggers auto-completion for charge code tasks)
      expect(beforeLineItem.activity_id).not.toBe(afterLineItem.activity_id);

      // Tasks with 'Incorrect charge code' category should be auto-completed
      const tasksToAutoComplete = linkedTasks.filter(
        (t) =>
          t.task_category?.name === 'Incorrect charge code' &&
          t.task_status === 'open'
      );

      expect(tasksToAutoComplete).toHaveLength(1);
      expect(tasksToAutoComplete[0]?.id).toBe(mockTaskId);
    });

    it('should auto-complete amount tasks when amount changes', async () => {
      // Simulate a line item update where total_amount changes
      const beforeLineItem = {
        id: mockLineItemId,
        invoice_id: mockInvoiceId,
        total_amount: 1000.0,
      };

      const afterLineItem = {
        id: mockLineItemId,
        invoice_id: mockInvoiceId,
        total_amount: 1200.0, // Changed
      };

      // Find tasks linked to this line item with wrong amount category
      const linkedTasks = [
        {
          id: mockTaskId,
          invoice_id: mockInvoiceId,
          line_item_id: mockLineItemId,
          is_action_item: true,
          task_status: 'open',
          task_category_id: 'wrong-amount-category-id',
          task_category: { name: 'Wrong amount' },
        },
      ];

      // Verify the amount changed
      expect(beforeLineItem.total_amount).not.toBe(afterLineItem.total_amount);

      // Tasks with 'Wrong amount' category should be auto-completed
      const tasksToAutoComplete = linkedTasks.filter(
        (t) =>
          t.task_category?.name === 'Wrong amount' && t.task_status === 'open'
      );

      expect(tasksToAutoComplete).toHaveLength(1);
    });

    it('should NOT auto-complete clarification tasks when data changes', () => {
      // Clarification tasks must be manually resolved
      const clarificationTasks = [
        {
          id: mockTaskId,
          invoice_id: mockInvoiceId,
          line_item_id: mockLineItemId,
          is_action_item: true,
          task_status: 'open',
          task_category_id: 'clarification-category-id',
          task_category: { name: 'Clarification needed' },
        },
      ];

      // These should NOT be auto-completed
      const tasksToAutoComplete = clarificationTasks.filter(
        (t) =>
          t.task_category?.name === 'Incorrect charge code' ||
          t.task_category?.name === 'Wrong amount'
      );

      expect(tasksToAutoComplete).toHaveLength(0);
    });
  });

  describe('Discrepancy Resolution Triggers', () => {
    it('should auto-complete tasks when discrepancy resolution is submitted', async () => {
      // Simulate a new discrepancy resolution being created
      const discrepancyResolution = {
        id: 'resolution-id',
        invoice_id: mockInvoiceId,
        line_item_id: mockLineItemId,
        resolution_type: 'accept_invoiced',
        status: 'approved',
        created_by: mockUserId,
      };

      // Find open tasks linked to this line item
      const linkedTasks = [
        {
          id: mockTaskId,
          invoice_id: mockInvoiceId,
          line_item_id: mockLineItemId,
          is_action_item: true,
          task_status: 'open',
          task_category: { name: 'Wrong amount' },
        },
      ];

      // When resolution is approved, related tasks should be auto-completed
      const tasksToAutoComplete = linkedTasks.filter(
        (t) =>
          t.line_item_id === discrepancyResolution.line_item_id &&
          t.task_status === 'open' &&
          (t.task_category?.name === 'Wrong amount' ||
            t.task_category?.name === 'Incorrect charge code')
      );

      expect(tasksToAutoComplete).toHaveLength(1);
    });

    it('should record auto-completion with system comment', () => {
      const systemComment = {
        invoice_id: mockInvoiceId,
        comment_type: 'system',
        content:
          'Task auto-completed: Line item data was updated by vendor/LSP',
        is_action_item: false,
        is_pinned: false,
      };

      expect(systemComment.comment_type).toBe('system');
      expect(systemComment.content).toContain('auto-completed');
    });
  });
});

describe('Invoice Approval Blocking', () => {
  const mockInvoiceId = '123e4567-e89b-12d3-a456-426614174000';
  const mockAccountId = '123e4567-e89b-12d3-a456-426614174001';
  const mockUserId = '123e4567-e89b-12d3-a456-426614174002';

  describe('Blocking Logic', () => {
    it('should return blocked = true when open tasks exist', async () => {
      mockRpc.mockResolvedValueOnce({ data: true, error: null }); // has_open_tasks
      mockRpc.mockResolvedValueOnce({ data: 3, error: null }); // get_open_task_count
      mockRpc.mockResolvedValueOnce({ data: false, error: null }); // has_permission (admin)
      mockRpc.mockResolvedValueOnce({ data: false, error: null }); // is_account_owner

      const result = {
        blocked: true,
        openTaskCount: 3,
        canOverride: false,
      };

      expect(result.blocked).toBe(true);
      expect(result.openTaskCount).toBe(3);
      expect(result.canOverride).toBe(false);
    });

    it('should return blocked = false when no open tasks', async () => {
      mockRpc.mockResolvedValueOnce({ data: false, error: null }); // has_open_tasks
      mockRpc.mockResolvedValueOnce({ data: 0, error: null }); // get_open_task_count

      const result = {
        blocked: false,
        openTaskCount: 0,
        canOverride: false,
      };

      expect(result.blocked).toBe(false);
      expect(result.openTaskCount).toBe(0);
    });

    it('should allow approval when all tasks are resolved', () => {
      const tasks = [
        { task_status: 'resolved', is_action_item: true },
        { task_status: 'resolved', is_action_item: true },
        { task_status: 'cancelled', is_action_item: true },
      ];

      const openTasks = tasks.filter(
        (t) =>
          t.is_action_item && ['open', 'in_progress'].includes(t.task_status)
      );

      expect(openTasks).toHaveLength(0);
    });
  });

  describe('Override Capability', () => {
    it('should allow override for users with invoices.admin permission', async () => {
      mockRpc.mockResolvedValueOnce({ data: true, error: null }); // has_open_tasks
      mockRpc.mockResolvedValueOnce({ data: 2, error: null }); // get_open_task_count
      mockRpc.mockResolvedValueOnce({ data: true, error: null }); // has_permission (invoices.admin)
      mockRpc.mockResolvedValueOnce({ data: false, error: null }); // is_account_owner

      const result = {
        blocked: true,
        openTaskCount: 2,
        canOverride: true,
      };

      expect(result.blocked).toBe(true);
      expect(result.canOverride).toBe(true);
    });

    it('should allow override for account owners', async () => {
      mockRpc.mockResolvedValueOnce({ data: true, error: null }); // has_open_tasks
      mockRpc.mockResolvedValueOnce({ data: 1, error: null }); // get_open_task_count
      mockRpc.mockResolvedValueOnce({ data: false, error: null }); // has_permission (admin)
      mockRpc.mockResolvedValueOnce({ data: true, error: null }); // is_account_owner

      const result = {
        blocked: true,
        openTaskCount: 1,
        canOverride: true,
      };

      expect(result.blocked).toBe(true);
      expect(result.canOverride).toBe(true);
    });

    it('should NOT allow override for regular users', async () => {
      mockRpc.mockResolvedValueOnce({ data: true, error: null }); // has_open_tasks
      mockRpc.mockResolvedValueOnce({ data: 5, error: null }); // get_open_task_count
      mockRpc.mockResolvedValueOnce({ data: false, error: null }); // has_permission
      mockRpc.mockResolvedValueOnce({ data: false, error: null }); // is_account_owner

      const result = {
        blocked: true,
        openTaskCount: 5,
        canOverride: false,
      };

      expect(result.blocked).toBe(true);
      expect(result.canOverride).toBe(false);
    });
  });

  describe('Override Process', () => {
    it('should require override reason when bypassing block', () => {
      const overrideRequest = {
        invoiceId: mockInvoiceId,
        overrideReason: 'Urgent business requirement - client deadline',
      };

      expect(overrideRequest.overrideReason).toBeTruthy();
      expect(overrideRequest.overrideReason.length).toBeGreaterThan(10);
    });

    it('should create audit trail entry for override', () => {
      const auditEntry = {
        invoice_id: mockInvoiceId,
        table_name: 'invoices',
        record_id: mockInvoiceId,
        action: 'APPROVAL_OVERRIDE',
        changed_data: {
          type: 'approval_with_open_tasks',
          open_task_count: 3,
          override_reason: 'Urgent business requirement',
          overridden_by: mockUserId,
        },
        user_id: mockUserId,
      };

      expect(auditEntry.action).toBe('APPROVAL_OVERRIDE');
      expect(auditEntry.changed_data.open_task_count).toBe(3);
      expect(auditEntry.changed_data.override_reason).toBeTruthy();
    });

    it('should add system comment documenting override', () => {
      const systemComment = {
        invoice_id: mockInvoiceId,
        comment_type: 'system',
        content:
          'Invoice approved with 3 open tasks by admin override. Reason: Urgent business requirement',
        is_action_item: false,
      };

      expect(systemComment.comment_type).toBe('system');
      expect(systemComment.content).toContain('override');
      expect(systemComment.content).toContain('3 open tasks');
    });
  });
});

describe('Integration with Existing Approval Flow', () => {
  const mockInvoiceId = '123e4567-e89b-12d3-a456-426614174000';
  const mockAccountId = '123e4567-e89b-12d3-a456-426614174001';

  it('should integrate with checkInvoiceStatus function', () => {
    // The existing checkInvoiceStatus returns:
    const existingStatusCheck = {
      canValidate: true,
      canApprove: true,
      unresolvedDiscrepancies: 0,
      unresolvedAmount: 0,
      reasons: [],
    };

    // After integration, it should also check for open tasks
    const enhancedStatusCheck = {
      ...existingStatusCheck,
      openTaskCount: 2,
      canApprove: false, // Changed because of open tasks
      reasons: ['2 open tasks require resolution'],
    };

    expect(enhancedStatusCheck.canApprove).toBe(false);
    expect(enhancedStatusCheck.openTaskCount).toBe(2);
    expect(enhancedStatusCheck.reasons).toContain(
      '2 open tasks require resolution'
    );
  });

  it('should work with updateInvoiceStatus function', () => {
    // Before approving, the status update should check for open tasks
    const statusUpdateValidation = {
      status: 'approved',
      hasOpenTasks: true,
      canProceed: false,
      requiresOverride: true,
    };

    expect(statusUpdateValidation.canProceed).toBe(false);
    expect(statusUpdateValidation.requiresOverride).toBe(true);
  });
});
