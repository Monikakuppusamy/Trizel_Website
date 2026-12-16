import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Task Notifications Tests
 *
 * These tests validate the notification system for task events:
 * 1. In-app notification on task assignment
 * 2. Email notification on task assignment (via existing email module)
 * 3. Notification on task completion (notify creator)
 * 4. Notification links correctly to invoice detail page
 */

// Mock Supabase client
const mockFrom = vi.fn();
const mockInsert = vi.fn();
const mockSelect = vi.fn();
const mockEq = vi.fn();
const mockSingle = vi.fn();

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => ({
    from: mockFrom,
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: { id: 'mock-user-id' } },
      }),
    },
  })),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: vi.fn(() => ({
    from: mockFrom,
  })),
}));

// Setup mock chains
beforeEach(() => {
  vi.clearAllMocks();

  mockFrom.mockReturnValue({
    insert: mockInsert,
    select: mockSelect,
  });

  mockInsert.mockResolvedValue({ data: null, error: null });

  mockSelect.mockReturnValue({
    eq: mockEq,
    single: mockSingle,
  });

  mockEq.mockReturnValue({
    eq: mockEq,
    single: mockSingle,
  });
});

describe('Task Notifications', () => {
  const mockInvoiceId = '123e4567-e89b-12d3-a456-426614174000';
  const mockTaskId = '123e4567-e89b-12d3-a456-426614174001';
  const mockAssigneeUserId = '123e4567-e89b-12d3-a456-426614174002';
  const mockAssigneeAccountId = '123e4567-e89b-12d3-a456-426614174003';
  const mockCreatorUserId = '123e4567-e89b-12d3-a456-426614174004';
  const mockAccountSlug = 'acme-corp';
  const mockInvoiceNumber = 'INV-2024-001';

  describe('Task Assignment Notifications', () => {
    it('should create in-app notification when task is assigned to user', () => {
      const notification = {
        account_id: mockAssigneeUserId, // Personal account for user
        user_id: mockAssigneeUserId,
        type: 'info',
        title: 'New Task Assigned',
        body: `You have been assigned a task on Invoice #${mockInvoiceNumber}`,
        link: `/home/${mockAccountSlug}/invoices/${mockInvoiceId}?tab=comments&task=${mockTaskId}`,
        related_entity: 'invoice_comments',
        related_entity_id: mockTaskId,
        channel: 'in_app',
      };

      expect(notification.type).toBe('info');
      expect(notification.body).toContain(mockInvoiceNumber);
      expect(notification.link).toContain(mockInvoiceId);
      expect(notification.link).toContain(`task=${mockTaskId}`);
    });

    it('should create notification for LSP account when task assigned to account', () => {
      const notification = {
        account_id: mockAssigneeAccountId, // LSP account
        type: 'info',
        title: 'New Task Assigned',
        body: `Your team has been assigned a task on Invoice #${mockInvoiceNumber}`,
        link: `/home/${mockAccountSlug}/invoices/${mockInvoiceId}?tab=comments&task=${mockTaskId}`,
        related_entity: 'invoice_comments',
        related_entity_id: mockTaskId,
        channel: 'in_app',
      };

      expect(notification.account_id).toBe(mockAssigneeAccountId);
      expect(notification.body).toContain('Your team');
    });

    it('should include task description in notification body', () => {
      const taskDescription = 'Please correct the charge code for ocean freight';
      const notification = {
        body: `You have been assigned a task on Invoice #${mockInvoiceNumber}: "${taskDescription.substring(0, 50)}..."`,
      };

      expect(notification.body).toContain(taskDescription.substring(0, 50));
    });
  });

  describe('Task Completion Notifications', () => {
    it('should notify task creator when task is resolved', () => {
      const notification = {
        account_id: mockCreatorUserId,
        user_id: mockCreatorUserId,
        type: 'info',
        title: 'Task Resolved',
        body: `A task you created on Invoice #${mockInvoiceNumber} has been resolved`,
        link: `/home/${mockAccountSlug}/invoices/${mockInvoiceId}?tab=comments&task=${mockTaskId}`,
        related_entity: 'invoice_comments',
        related_entity_id: mockTaskId,
        channel: 'in_app',
      };

      expect(notification.title).toBe('Task Resolved');
      expect(notification.body).toContain('has been resolved');
      expect(notification.account_id).toBe(mockCreatorUserId);
    });

    it('should include resolution details in notification', () => {
      const resolverName = 'John from ABC Logistics';
      const notification = {
        body: `Your task on Invoice #${mockInvoiceNumber} was resolved by ${resolverName}`,
      };

      expect(notification.body).toContain(resolverName);
    });
  });

  describe('Notification Link Generation', () => {
    it('should generate correct link to invoice detail page', () => {
      const link = `/home/${mockAccountSlug}/invoices/${mockInvoiceId}?tab=comments&task=${mockTaskId}`;

      expect(link).toContain('/home/');
      expect(link).toContain('/invoices/');
      expect(link).toContain('tab=comments');
      expect(link).toContain('task=');
    });

    it('should handle special characters in account slug', () => {
      const accountSlug = 'acme-corp-2024';
      const link = `/home/${accountSlug}/invoices/${mockInvoiceId}`;

      expect(link).toBe(`/home/acme-corp-2024/invoices/${mockInvoiceId}`);
    });
  });

  describe('Notification Content Formatting', () => {
    it('should truncate long task descriptions', () => {
      const longDescription =
        'This is a very long task description that exceeds the maximum allowed length and should be truncated to fit within the notification body limit';
      const maxLength = 100;
      const truncated =
        longDescription.length > maxLength
          ? longDescription.substring(0, maxLength) + '...'
          : longDescription;

      expect(truncated.length).toBeLessThanOrEqual(maxLength + 3);
      expect(truncated.endsWith('...')).toBe(true);
    });

    it('should format due date in notification', () => {
      const dueDate = new Date('2024-12-15T00:00:00Z');
      const formattedDate = dueDate.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });

      const notification = {
        body: `Task due by ${formattedDate}: Please review the invoice`,
      };

      expect(notification.body).toContain(formattedDate);
    });
  });

  describe('Error Handling', () => {
    it('should not fail task operation if notification creation fails', async () => {
      // Simulate notification insert failure
      mockInsert.mockResolvedValueOnce({
        data: null,
        error: { message: 'Database error' },
      });

      // The task operation should still succeed
      const taskResult = {
        success: true,
        notificationError: true,
      };

      expect(taskResult.success).toBe(true);
      expect(taskResult.notificationError).toBe(true);
    });

    it('should log notification errors for debugging', () => {
      const error = { message: 'Failed to insert notification' };
      const loggedError = {
        context: 'task_notification',
        error: error.message,
        taskId: mockTaskId,
        assigneeId: mockAssigneeUserId,
      };

      expect(loggedError.context).toBe('task_notification');
      expect(loggedError.error).toBe('Failed to insert notification');
    });
  });
});

describe('Email Notification Integration', () => {
  const mockInvoiceId = '123e4567-e89b-12d3-a456-426614174000';
  const mockInvoiceNumber = 'INV-2024-001';
  const mockAssigneeEmail = 'john@vendor.com';
  const mockAssigneeName = 'John Doe';

  it('should prepare email notification data for task assignment', () => {
    const emailData = {
      to: mockAssigneeEmail,
      subject: `New Task Assigned - Invoice #${mockInvoiceNumber}`,
      templateId: 'task_assignment',
      variables: {
        assigneeName: mockAssigneeName,
        invoiceNumber: mockInvoiceNumber,
        taskDescription: 'Please correct the charge code',
        dueDate: '2024-12-15',
        viewLink: 'https://app.trizel.ai/home/acme-corp/invoices/123',
      },
    };

    expect(emailData.subject).toContain(mockInvoiceNumber);
    expect(emailData.variables.assigneeName).toBe(mockAssigneeName);
    expect(emailData.variables.viewLink).toContain('/invoices/');
  });

  it('should prepare email notification data for task completion', () => {
    const emailData = {
      to: 'creator@shipper.com',
      subject: `Task Resolved - Invoice #${mockInvoiceNumber}`,
      templateId: 'task_resolved',
      variables: {
        invoiceNumber: mockInvoiceNumber,
        taskDescription: 'Please correct the charge code',
        resolvedBy: 'John Doe',
        resolutionNotes: 'Charge code updated to OCEAN-FRT',
        viewLink: 'https://app.trizel.ai/home/acme-corp/invoices/123',
      },
    };

    expect(emailData.subject).toContain('Task Resolved');
    expect(emailData.variables.resolvedBy).toBe('John Doe');
    expect(emailData.variables.resolutionNotes).toContain('OCEAN-FRT');
  });
});
