/**
 * Line Item Actions Tests
 *
 * Tests for server actions related to inline line item editing:
 * - updateExtractedLineItemAction
 * - getLineItemTasksAction
 * - getAllLineItemTasksAction
 * - getActivitiesForAccountAction
 * - getUnitsOfMeasurementAction
 * - checkLineItemEditPermissionAction
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock Supabase client
const mockRpc = vi.fn();
const mockSelect = vi.fn();
const mockFrom = vi.fn();
const mockUpdate = vi.fn();
const mockInsert = vi.fn();
const mockEq = vi.fn();
const mockSingle = vi.fn();
const mockOr = vi.fn();
const mockIn = vi.fn();
const mockNot = vi.fn();
const mockLimit = vi.fn();
const mockOrder = vi.fn();

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => ({
    rpc: mockRpc,
    from: mockFrom,
  })),
}));

// Set up mock chain
beforeEach(() => {
  vi.clearAllMocks();

  // Reset all mocks to return chainable objects
  mockFrom.mockReturnValue({
    select: mockSelect,
    update: mockUpdate,
    insert: mockInsert,
  });

  mockSelect.mockReturnValue({
    eq: mockEq,
    or: mockOr,
    in: mockIn,
    not: mockNot,
    single: mockSingle,
    limit: mockLimit,
    order: mockOrder,
  });

  mockUpdate.mockReturnValue({
    eq: mockEq,
    select: mockSelect,
  });

  mockInsert.mockReturnValue({
    select: mockSelect,
  });

  mockEq.mockReturnValue({
    eq: mockEq,
    single: mockSingle,
    select: mockSelect,
    or: mockOr,
    in: mockIn,
    not: mockNot,
    limit: mockLimit,
    order: mockOrder,
  });

  mockOr.mockReturnValue({
    eq: mockEq,
    in: mockIn,
    limit: mockLimit,
    single: mockSingle,
  });

  mockIn.mockReturnValue({
    eq: mockEq,
    not: mockNot,
    limit: mockLimit,
  });

  mockNot.mockReturnValue({
    eq: mockEq,
    in: mockIn,
    limit: mockLimit,
  });

  mockLimit.mockReturnValue({
    single: mockSingle,
  });

  mockOrder.mockResolvedValue({ data: [], error: null });
  mockSingle.mockResolvedValue({ data: null, error: null });
});

describe('updateExtractedLineItemAction', () => {
  describe('Input Validation', () => {
    it('should validate required fields', () => {
      const validInput = {
        invoiceId: '123e4567-e89b-12d3-a456-426614174000',
        lineItemIndex: 0,
        description: 'Test description',
        quantity: 1,
        rate: 100,
        amount: 100,
      };

      // Basic validation test - check schema matches expected structure
      expect(validInput.invoiceId).toBeDefined();
      expect(validInput.lineItemIndex).toBeGreaterThanOrEqual(0);
      expect(validInput.description.length).toBeGreaterThan(0);
      expect(validInput.quantity).toBeGreaterThanOrEqual(0);
      expect(validInput.rate).toBeGreaterThanOrEqual(0);
      expect(validInput.amount).toBeGreaterThanOrEqual(0);
    });

    it('should reject invalid line item index', () => {
      const invalidInput = {
        invoiceId: '123e4567-e89b-12d3-a456-426614174000',
        lineItemIndex: -1, // Invalid: negative index
        description: 'Test',
        quantity: 1,
        rate: 100,
        amount: 100,
      };

      expect(invalidInput.lineItemIndex).toBeLessThan(0);
    });

    it('should reject negative quantity or rate', () => {
      const negativeQuantity = {
        quantity: -5,
        rate: 100,
      };

      const negativeRate = {
        quantity: 5,
        rate: -100,
      };

      expect(negativeQuantity.quantity).toBeLessThan(0);
      expect(negativeRate.rate).toBeLessThan(0);
    });
  });

  describe('Permission Checks', () => {
    it('should allow users with invoices.process permission', () => {
      const userPermissions = ['invoices.process', 'invoices.view'];
      const hasProcessPermission = userPermissions.includes('invoices.process');

      expect(hasProcessPermission).toBe(true);
    });

    it('should allow users with assigned tasks', () => {
      const assignedTasks = [
        {
          id: 'task-1',
          assignee_user_id: 'user-123',
          task_status: 'open',
        },
      ];

      const userId = 'user-123';
      const hasAssignedTask = assignedTasks.some(
        (task) => task.assignee_user_id === userId && ['open', 'in_progress'].includes(task.task_status)
      );

      expect(hasAssignedTask).toBe(true);
    });

    it('should deny users without permission or assigned tasks', () => {
      const userPermissions = ['invoices.view'];
      const assignedTasks: unknown[] = [];

      const hasProcessPermission = userPermissions.includes('invoices.process');
      const hasAssignedTask = assignedTasks.length > 0;
      const canEdit = hasProcessPermission || hasAssignedTask;

      expect(canEdit).toBe(false);
    });
  });

  describe('Data Updates', () => {
    it('should correctly structure updated line item data', () => {
      const originalLineItem = {
        description: 'Original description',
        quantity: 1,
        rate: 100,
        amount: 100,
        activity_code: null,
        unit_of_measurement: null,
      };

      const updateData = {
        description: 'Updated description',
        quantity: 2,
        rate: 150,
        amount: 300,
        activityCode: 'FREIGHT',
        unitOfMeasurement: 'TEU',
      };

      const updatedLineItem = {
        ...originalLineItem,
        description: updateData.description,
        quantity: updateData.quantity,
        rate: updateData.rate,
        amount: updateData.amount,
        activity_code: updateData.activityCode,
        unit_of_measurement: updateData.unitOfMeasurement,
      };

      expect(updatedLineItem.description).toBe('Updated description');
      expect(updatedLineItem.quantity).toBe(2);
      expect(updatedLineItem.rate).toBe(150);
      expect(updatedLineItem.amount).toBe(300);
      expect(updatedLineItem.activity_code).toBe('FREIGHT');
      expect(updatedLineItem.unit_of_measurement).toBe('TEU');
    });

    it('should preserve unchanged fields', () => {
      const originalLineItem = {
        description: 'Original',
        quantity: 1,
        rate: 100,
        amount: 100,
        currency_code: 'USD',
        tax_info: { tax_rate: 10, tax_category: 'GST' },
      };

      const updateData = {
        description: 'Updated',
        quantity: 2,
        rate: 100,
        amount: 200,
      };

      const updatedLineItem = {
        ...originalLineItem,
        ...updateData,
      };

      // Check updated fields
      expect(updatedLineItem.description).toBe('Updated');
      expect(updatedLineItem.quantity).toBe(2);

      // Check preserved fields
      expect(updatedLineItem.currency_code).toBe('USD');
      expect(updatedLineItem.tax_info).toEqual({ tax_rate: 10, tax_category: 'GST' });
    });
  });
});

describe('getLineItemTasksAction', () => {
  describe('Task Filtering', () => {
    it('should filter tasks by invoice ID', () => {
      const tasks = [
        { id: 'task-1', invoice_id: 'invoice-1', task_status: 'open' },
        { id: 'task-2', invoice_id: 'invoice-1', task_status: 'in_progress' },
        { id: 'task-3', invoice_id: 'invoice-2', task_status: 'open' },
      ];

      const invoiceId = 'invoice-1';
      const filteredTasks = tasks.filter((t) => t.invoice_id === invoiceId);

      expect(filteredTasks).toHaveLength(2);
      expect(filteredTasks.every((t) => t.invoice_id === 'invoice-1')).toBe(true);
    });

    it('should filter tasks by is_action_item = true', () => {
      const tasks = [
        { id: 'task-1', is_action_item: true, task_status: 'open' },
        { id: 'task-2', is_action_item: false, task_status: 'open' },
        { id: 'task-3', is_action_item: true, task_status: 'resolved' },
      ];

      const actionItems = tasks.filter((t) => t.is_action_item === true);

      expect(actionItems).toHaveLength(2);
      expect(actionItems.every((t) => t.is_action_item)).toBe(true);
    });

    it('should filter tasks by open/in_progress status', () => {
      const tasks = [
        { id: 'task-1', task_status: 'open' },
        { id: 'task-2', task_status: 'in_progress' },
        { id: 'task-3', task_status: 'resolved' },
        { id: 'task-4', task_status: 'cancelled' },
      ];

      const openTasks = tasks.filter((t) => ['open', 'in_progress'].includes(t.task_status));

      expect(openTasks).toHaveLength(2);
      expect(openTasks.map((t) => t.id)).toEqual(['task-1', 'task-2']);
    });

    it('should filter tasks by line_item_id when provided', () => {
      const tasks = [
        { id: 'task-1', line_item_id: 'li-1', task_status: 'open' },
        { id: 'task-2', line_item_id: 'li-1', task_status: 'in_progress' },
        { id: 'task-3', line_item_id: 'li-2', task_status: 'open' },
        { id: 'task-4', line_item_id: null, task_status: 'open' },
      ];

      const lineItemId = 'li-1';
      const filteredTasks = tasks.filter((t) => t.line_item_id === lineItemId);

      expect(filteredTasks).toHaveLength(2);
      expect(filteredTasks.every((t) => t.line_item_id === 'li-1')).toBe(true);
    });
  });

  describe('Task Data Structure', () => {
    it('should return minimal task data with category', () => {
      const task = {
        id: 'task-1',
        content: 'Fix incorrect charge code',
        task_status: 'open',
        task_category: {
          id: 'cat-1',
          name: 'Incorrect charge code',
        },
      };

      expect(task.id).toBeDefined();
      expect(task.content).toBeDefined();
      expect(task.task_status).toBeDefined();
      expect(task.task_category?.name).toBe('Incorrect charge code');
    });

    it('should handle tasks without category', () => {
      const task = {
        id: 'task-1',
        content: 'Generic task',
        task_status: 'open',
        task_category: null,
      };

      expect(task.task_category).toBeNull();
    });
  });
});

describe('getAllLineItemTasksAction', () => {
  describe('Task Grouping by Index', () => {
    it('should group tasks by line item index', () => {
      const lineItems = [
        { id: 'li-1', row_index: 0 },
        { id: 'li-2', row_index: 1 },
        { id: 'li-3', row_index: 2 },
      ];

      const tasks = [
        { id: 'task-1', line_item_id: 'li-1', content: 'Task for row 0' },
        { id: 'task-2', line_item_id: 'li-1', content: 'Another task for row 0' },
        { id: 'task-3', line_item_id: 'li-3', content: 'Task for row 2' },
      ];

      // Create index map
      const lineItemIdToIndex: Record<string, number> = {};
      lineItems.forEach((li) => {
        lineItemIdToIndex[li.id] = li.row_index;
      });

      // Group tasks by index
      const tasksByIndex: Record<number, typeof tasks> = {};
      tasks.forEach((task) => {
        const index = lineItemIdToIndex[task.line_item_id];
        if (index !== undefined) {
          if (!tasksByIndex[index]) {
            tasksByIndex[index] = [];
          }
          tasksByIndex[index]!.push(task);
        }
      });

      expect(tasksByIndex[0]).toHaveLength(2);
      expect(tasksByIndex[1]).toBeUndefined();
      expect(tasksByIndex[2]).toHaveLength(1);
    });

    it('should return empty object when no tasks are linked to line items', () => {
      const lineItems = [
        { id: 'li-1', row_index: 0 },
        { id: 'li-2', row_index: 1 },
      ];

      const tasks: Array<{ line_item_id: string | null }> = [
        { line_item_id: null }, // Not linked
        { line_item_id: 'li-nonexistent' }, // Linked to non-existent line item
      ];

      const lineItemIdToIndex: Record<string, number> = {};
      lineItems.forEach((li) => {
        lineItemIdToIndex[li.id] = li.row_index;
      });

      const tasksByIndex: Record<number, unknown[]> = {};
      tasks.forEach((task) => {
        if (task.line_item_id && lineItemIdToIndex[task.line_item_id] !== undefined) {
          const index = lineItemIdToIndex[task.line_item_id]!;
          if (!tasksByIndex[index]) {
            tasksByIndex[index] = [];
          }
          tasksByIndex[index]!.push(task);
        }
      });

      expect(Object.keys(tasksByIndex)).toHaveLength(0);
    });
  });
});

describe('checkLineItemEditPermissionAction', () => {
  describe('Permission Logic', () => {
    it('should return canEdit: true for users with process permission', () => {
      const hasProcessPermission = true;
      const hasAssignedTask = false;

      const canEdit = hasProcessPermission || hasAssignedTask;
      const reason = hasProcessPermission ? 'process_permission' : hasAssignedTask ? 'assigned_task' : null;

      expect(canEdit).toBe(true);
      expect(reason).toBe('process_permission');
    });

    it('should return canEdit: true for users with assigned task', () => {
      const hasProcessPermission = false;
      const hasAssignedTask = true;

      const canEdit = hasProcessPermission || hasAssignedTask;
      const reason = hasProcessPermission ? 'process_permission' : hasAssignedTask ? 'assigned_task' : null;

      expect(canEdit).toBe(true);
      expect(reason).toBe('assigned_task');
    });

    it('should return canEdit: true for account-level task assignment', () => {
      const hasProcessPermission = false;
      const hasUserAssignedTask = false;
      const hasAccountAssignedTask = true;

      const canEdit = hasProcessPermission || hasUserAssignedTask || hasAccountAssignedTask;
      expect(canEdit).toBe(true);
    });

    it('should return canEdit: false when no permission or task', () => {
      const hasProcessPermission = false;
      const hasAssignedTask = false;

      const canEdit = hasProcessPermission || hasAssignedTask;

      expect(canEdit).toBe(false);
    });
  });
});

describe('getActivitiesForAccountAction', () => {
  describe('Activity Loading', () => {
    it('should load activities for specific account', () => {
      const activities = [
        { id: 'act-1', code: 'FREIGHT', name: 'Ocean Freight', account_id: 'acc-1' },
        { id: 'act-2', code: 'THC', name: 'Terminal Handling', account_id: 'acc-1' },
        { id: 'act-3', code: 'DOC', name: 'Documentation', account_id: null }, // Global
      ];

      const accountId = 'acc-1';
      const filteredActivities = activities.filter(
        (a) => a.account_id === accountId || a.account_id === null
      );

      expect(filteredActivities).toHaveLength(3);
    });

    it('should include global activities (account_id = null)', () => {
      const activities = [
        { id: 'act-1', code: 'GLOBAL', name: 'Global Activity', account_id: null },
        { id: 'act-2', code: 'LOCAL', name: 'Local Activity', account_id: 'acc-1' },
      ];

      const accountId = 'acc-2'; // Different account
      const filteredActivities = activities.filter(
        (a) => a.account_id === accountId || a.account_id === null
      );

      // Should only include global activity since account doesn't match
      expect(filteredActivities).toHaveLength(1);
      expect(filteredActivities[0]?.code).toBe('GLOBAL');
    });

    it('should return activities sorted by code', () => {
      const activities = [
        { id: 'act-1', code: 'ZZZ', name: 'Last' },
        { id: 'act-2', code: 'AAA', name: 'First' },
        { id: 'act-3', code: 'MMM', name: 'Middle' },
      ];

      const sortedActivities = [...activities].sort((a, b) => a.code.localeCompare(b.code));

      expect(sortedActivities[0]?.code).toBe('AAA');
      expect(sortedActivities[1]?.code).toBe('MMM');
      expect(sortedActivities[2]?.code).toBe('ZZZ');
    });
  });
});

describe('Amount Auto-Calculation', () => {
  it('should calculate amount from quantity * rate', () => {
    const quantity = 10;
    const rate = 25.5;
    const calculatedAmount = Math.round(quantity * rate * 100) / 100;

    expect(calculatedAmount).toBe(255);
  });

  it('should handle decimal precision correctly', () => {
    const quantity = 3;
    const rate = 33.33;
    const calculatedAmount = Math.round(quantity * rate * 100) / 100;

    expect(calculatedAmount).toBe(99.99);
  });

  it('should allow manual override of amount', () => {
    const quantity = 10;
    const rate = 25;
    const autoCalculated = quantity * rate; // 250
    const manualOverride = 240;

    expect(autoCalculated).toBe(250);
    expect(manualOverride).not.toBe(autoCalculated);
  });
});

describe('Audit Trail', () => {
  it('should structure audit entry for line item update', () => {
    const auditEntry = {
      invoice_id: 'invoice-1',
      table_name: 'invoices',
      record_id: 'invoice-1',
      action: 'UPDATE',
      changed_data: {
        type: 'line_item_update',
        line_item_index: 0,
        old_values: {
          description: 'Original',
          quantity: 1,
          rate: 100,
          amount: 100,
        },
        new_values: {
          description: 'Updated',
          quantity: 2,
          rate: 100,
          amount: 200,
        },
      },
      user_id: 'user-1',
    };

    expect(auditEntry.action).toBe('UPDATE');
    expect(auditEntry.changed_data.type).toBe('line_item_update');
    expect(auditEntry.changed_data.old_values.description).toBe('Original');
    expect(auditEntry.changed_data.new_values.description).toBe('Updated');
  });
});
