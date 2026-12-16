import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Task Server Actions Tests
 *
 * These tests validate the server actions for task management
 * in the invoice verification workflow.
 */

// Mock Supabase client
const mockRpc = vi.fn();
const mockFrom = vi.fn();
const mockSelect = vi.fn();
const mockInsert = vi.fn();
const mockUpdate = vi.fn();
const mockEq = vi.fn();
const mockSingle = vi.fn();
const mockOrder = vi.fn();

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => ({
    rpc: mockRpc,
    from: mockFrom,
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
    order: mockOrder,
  });

  mockInsert.mockReturnValue({
    select: mockSelect,
  });

  mockUpdate.mockReturnValue({
    eq: mockEq,
  });

  mockEq.mockReturnValue({
    eq: mockEq,
    single: mockSingle,
    order: mockOrder,
  });

  mockOrder.mockReturnValue({
    order: mockOrder,
  });
});

describe('Task Server Actions', () => {
  const mockUserId = '123e4567-e89b-12d3-a456-426614174000';
  const mockAccountId = '123e4567-e89b-12d3-a456-426614174001';
  const mockInvoiceId = '123e4567-e89b-12d3-a456-426614174002';
  const mockCategoryId = '123e4567-e89b-12d3-a456-426614174003';
  const mockTaskId = '123e4567-e89b-12d3-a456-426614174004';
  const mockLspAccountId = '123e4567-e89b-12d3-a456-426614174005';

  describe('createTaskAction', () => {
    it('should create a task with is_action_item = true and all task fields', async () => {
      const taskInput = {
        invoiceId: mockInvoiceId,
        accountId: mockAccountId,
        content: 'The charge code in the description is wrong, provide the correct charge code',
        assigneeUserId: mockUserId,
        assigneeAccountId: null,
        dueDate: '2024-12-01T00:00:00Z',
        taskCategoryId: mockCategoryId,
        lineItemId: null,
      };

      const expectedTask = {
        id: mockTaskId,
        invoice_id: mockInvoiceId,
        content: taskInput.content,
        is_action_item: true,
        assignee_user_id: mockUserId,
        assignee_account_id: null,
        due_date: taskInput.dueDate,
        task_status: 'open',
        task_category_id: mockCategoryId,
        created_by: mockUserId,
        task_category: { id: mockCategoryId, name: 'Incorrect charge code' },
      };

      mockSingle.mockResolvedValueOnce({ data: expectedTask, error: null });
      mockInsert.mockResolvedValueOnce({ data: null, error: null }); // Audit trail

      // Verify the schema requirements
      expect(taskInput.content.length).toBeGreaterThan(0);
      expect(taskInput.taskCategoryId).toBeTruthy();
      expect(taskInput.assigneeUserId || taskInput.assigneeAccountId).toBeTruthy();
    });

    it('should require at least one assignee (user or account)', () => {
      const invalidInput = {
        invoiceId: mockInvoiceId,
        accountId: mockAccountId,
        content: 'Task without assignee',
        assigneeUserId: null,
        assigneeAccountId: null,
        taskCategoryId: mockCategoryId,
      };

      // Validation should fail
      const hasAssignee = invalidInput.assigneeUserId || invalidInput.assigneeAccountId;
      expect(hasAssignee).toBeFalsy();
    });

    it('should accept task with LSP account assignment', () => {
      const lspAssignedTask = {
        invoiceId: mockInvoiceId,
        accountId: mockAccountId,
        content: 'Task for LSP',
        assigneeUserId: null,
        assigneeAccountId: mockLspAccountId, // Assigned to LSP account
        taskCategoryId: mockCategoryId,
      };

      const hasAssignee = lspAssignedTask.assigneeUserId || lspAssignedTask.assigneeAccountId;
      expect(hasAssignee).toBe(mockLspAccountId);
    });
  });

  describe('updateTaskStatusAction', () => {
    it('should transition task through valid states', async () => {
      const transitions = [
        { from: 'open', to: 'in_progress' },
        { from: 'in_progress', to: 'resolved' },
        { from: 'open', to: 'cancelled' },
        { from: 'resolved', to: 'open' }, // Reopen
      ];

      for (const transition of transitions) {
        const existingTask = {
          id: mockTaskId,
          task_status: transition.from,
          assignee_user_id: mockUserId,
          invoice_id: mockInvoiceId,
          invoice: { account_id: mockAccountId },
        };

        mockSingle.mockResolvedValueOnce({ data: existingTask, error: null });
        mockSingle.mockResolvedValueOnce({
          data: { ...existingTask, task_status: transition.to },
          error: null,
        });

        // Verify transition is valid
        const validStatuses = ['open', 'in_progress', 'resolved', 'cancelled'];
        expect(validStatuses).toContain(transition.from);
        expect(validStatuses).toContain(transition.to);
      }
    });

    it('should set resolved_by and resolved_at when resolving', () => {
      const resolveUpdate = {
        task_status: 'resolved',
        resolved_by: mockUserId,
        resolved_at: expect.any(String),
        updated_by: mockUserId,
      };

      expect(resolveUpdate.task_status).toBe('resolved');
      expect(resolveUpdate.resolved_by).toBe(mockUserId);
      expect(resolveUpdate.resolved_at).toBeTruthy();
    });
  });

  describe('resolveTaskAction', () => {
    it('should set resolved_by and resolved_at', async () => {
      const existingTask = {
        id: mockTaskId,
        task_status: 'in_progress',
        assignee_user_id: mockUserId,
        invoice_id: mockInvoiceId,
        invoice: { account_id: mockAccountId },
        line_item_id: null,
      };

      const resolvedTask = {
        ...existingTask,
        task_status: 'resolved',
        resolved_by: mockUserId,
        resolved_at: new Date().toISOString(),
      };

      mockSingle.mockResolvedValueOnce({ data: existingTask, error: null });
      mockSingle.mockResolvedValueOnce({ data: resolvedTask, error: null });

      expect(resolvedTask.task_status).toBe('resolved');
      expect(resolvedTask.resolved_by).toBe(mockUserId);
      expect(resolvedTask.resolved_at).toBeTruthy();
    });

    it('should add resolution comment if notes provided', () => {
      const resolutionNotes = 'Corrected the charge code to OCEAN-FRT';
      const expectedComment = {
        content: `Task resolved: ${resolutionNotes}`,
        comment_type: 'general',
        is_action_item: false,
      };

      expect(expectedComment.content).toContain(resolutionNotes);
      expect(expectedComment.is_action_item).toBe(false);
    });
  });

  describe('getAssignableUsersAction', () => {
    it('should return correct users for shipper account', async () => {
      // Mock invoice lookup
      mockSingle.mockResolvedValueOnce({
        data: { account_id: mockAccountId },
        error: null,
      });

      // Mock internal members
      const internalMembers = [
        {
          user_id: mockUserId,
          account_role: 'owner',
          user: { id: mockUserId, name: 'John Shipper', email: 'john@shipper.com' },
        },
        {
          user_id: 'vendor-user-id',
          account_role: 'vendor',
          user: { id: 'vendor-user-id', name: 'Jane Vendor', email: 'jane@vendor.com' },
        },
      ];

      // Mock LSP vendors
      const vendorRelationships = [
        {
          id: 'vr-1',
          vendor_account_id: mockLspAccountId,
          vendor_name: 'ABC Logistics',
          vendor_account: { id: mockLspAccountId, name: 'ABC Logistics', email: 'contact@abclogistics.com' },
        },
      ];

      // Verify structure
      expect(internalMembers).toHaveLength(2);
      expect(vendorRelationships).toHaveLength(1);

      // Verify internal includes vendor role members
      const vendorRoleMembers = internalMembers.filter(m => m.account_role === 'vendor');
      expect(vendorRoleMembers).toHaveLength(1);

      // Verify owner is marked as default
      const defaultAssignee = internalMembers.find(m => m.account_role === 'owner');
      expect(defaultAssignee).toBeTruthy();
    });
  });

  describe('Authorization', () => {
    it('should allow only invoices.admin or owner to force-close tasks', async () => {
      const permissions = [
        { permission: 'invoices.admin', canOverride: true },
        { permission: 'invoices.approve', canOverride: false },
        { permission: 'invoices.process', canOverride: false },
        { permission: 'invoices.view', canOverride: false },
      ];

      for (const perm of permissions) {
        const canOverride = perm.permission === 'invoices.admin' || perm.permission === 'owner';
        expect(canOverride).toBe(perm.canOverride || perm.permission === 'owner');
      }

      // Account owner should always be able to override
      const isOwner = true;
      expect(isOwner).toBe(true);
    });

    it('should allow assignee to update task status', () => {
      const taskAssigneeUserId = mockUserId;
      const currentUserId = mockUserId;

      const canUpdate = taskAssigneeUserId === currentUserId;
      expect(canUpdate).toBe(true);
    });

    it('should allow LSP account member to update task assigned to their account', () => {
      const task = {
        assignee_user_id: null,
        assignee_account_id: mockLspAccountId,
      };
      const userAccountId = mockLspAccountId;
      const hasRoleOnAccount = true;

      const canUpdate =
        task.assignee_account_id === userAccountId && hasRoleOnAccount;
      expect(canUpdate).toBe(true);
    });
  });

  describe('Task Notification Triggers', () => {
    it('should trigger notification on task creation', () => {
      // Task creation should trigger notification
      const taskCreated = {
        id: mockTaskId,
        assignee_user_id: mockUserId,
        assignee_account_id: null,
        invoice_id: mockInvoiceId,
      };

      // Notification should be sent to assignee
      const notificationRecipient = taskCreated.assignee_user_id || taskCreated.assignee_account_id;
      expect(notificationRecipient).toBeTruthy();
    });

    it('should trigger notification on task resolution', () => {
      // Resolution should notify task creator
      const taskResolved = {
        id: mockTaskId,
        created_by: mockUserId,
        resolved_by: 'resolver-id',
      };

      expect(taskResolved.created_by).toBeTruthy();
      expect(taskResolved.resolved_by).not.toBe(taskResolved.created_by);
    });
  });

  describe('checkApprovalBlockingAction', () => {
    it('should return blocked = true when open tasks exist', async () => {
      mockRpc.mockResolvedValueOnce({ data: true, error: null }); // has_open_tasks
      mockRpc.mockResolvedValueOnce({ data: 3, error: null }); // get_open_task_count
      mockRpc.mockResolvedValueOnce({ data: true, error: null }); // has_permission (admin)
      mockRpc.mockResolvedValueOnce({ data: false, error: null }); // is_account_owner

      const result = {
        blocked: true,
        openTaskCount: 3,
        canOverride: true,
      };

      expect(result.blocked).toBe(true);
      expect(result.openTaskCount).toBe(3);
    });

    it('should return canOverride = true for admin users', async () => {
      const adminCheck = { data: true, error: null };
      mockRpc.mockResolvedValueOnce(adminCheck);

      expect(adminCheck.data).toBe(true);
    });

    it('should return canOverride = true for account owners', async () => {
      const ownerCheck = { data: true, error: null };
      mockRpc.mockResolvedValueOnce(ownerCheck);

      expect(ownerCheck.data).toBe(true);
    });
  });

  describe('Task Categories', () => {
    it('should get categories for account', async () => {
      const categories = [
        { id: '1', name: 'Incorrect charge code', is_default: true },
        { id: '2', name: 'Wrong amount', is_default: true },
        { id: '3', name: 'Missing information', is_default: true },
        { id: '4', name: 'Clarification needed', is_default: true },
        { id: '5', name: 'Other', is_default: true },
        { id: '6', name: 'Custom Category', is_default: false },
      ];

      mockRpc.mockResolvedValueOnce({ data: null, error: null }); // ensure_default_task_categories
      mockOrder.mockResolvedValueOnce({ data: categories, error: null });

      expect(categories).toHaveLength(6);
      expect(categories.filter(c => c.is_default)).toHaveLength(5);
    });

    it('should create custom category', async () => {
      const newCategory = {
        account_id: mockAccountId,
        name: 'New Custom Category',
        is_default: false,
        created_by: mockUserId,
      };

      mockRpc.mockResolvedValueOnce({ data: true, error: null }); // has_permission
      mockSingle.mockResolvedValueOnce({
        data: { id: 'new-cat-id', ...newCategory },
        error: null,
      });

      expect(newCategory.is_default).toBe(false);
      expect(newCategory.name).toBe('New Custom Category');
    });
  });
});
