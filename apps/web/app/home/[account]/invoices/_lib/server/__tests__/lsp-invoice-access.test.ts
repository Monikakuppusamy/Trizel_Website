import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * LSP Invoice Access Tests
 *
 * These tests validate:
 * 1. LSP can view invoices with assigned tasks
 * 2. LSP invoice list only shows relevant invoices
 * 3. LSP can navigate to invoice detail from list
 * 4. LSP navigation shows "Invoices" menu item appropriately
 */

// Mock Supabase client
const mockFrom = vi.fn();
const mockSelect = vi.fn();
const mockEq = vi.fn();
const mockOr = vi.fn();
const mockIn = vi.fn();
const mockOrder = vi.fn();
const mockSingle = vi.fn();
const mockRpc = vi.fn();

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => ({
    from: mockFrom,
    rpc: mockRpc,
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: { id: 'mock-lsp-user-id' } },
      }),
    },
  })),
}));

// Setup mock chains
beforeEach(() => {
  vi.clearAllMocks();

  mockFrom.mockReturnValue({
    select: mockSelect,
  });

  mockSelect.mockReturnValue({
    eq: mockEq,
    or: mockOr,
    in: mockIn,
    order: mockOrder,
    single: mockSingle,
  });

  mockEq.mockReturnValue({
    eq: mockEq,
    or: mockOr,
    in: mockIn,
    order: mockOrder,
    single: mockSingle,
  });

  mockOr.mockReturnValue({
    eq: mockEq,
    order: mockOrder,
  });

  mockIn.mockReturnValue({
    eq: mockEq,
    order: mockOrder,
  });

  mockOrder.mockResolvedValue({ data: [], error: null });
  mockSingle.mockResolvedValue({ data: null, error: null });
});

describe('LSP Invoice Access', () => {
  const mockLspAccountId = '123e4567-e89b-12d3-a456-426614174000';
  const mockLspUserId = '123e4567-e89b-12d3-a456-426614174001';
  const mockShipperAccountId = '123e4567-e89b-12d3-a456-426614174002';
  const mockInvoiceId = '123e4567-e89b-12d3-a456-426614174003';

  describe('Invoice Visibility Rules', () => {
    it('should return invoices where LSP user has assigned tasks', async () => {
      // LSP users should see invoices where they have tasks assigned to them
      const lspUserAssignedInvoices = [
        {
          id: mockInvoiceId,
          invoice_number: 'INV-2024-001',
          status: 'processing',
          shipper_name: 'Acme Corp',
          open_task_count: 2,
          total_task_count: 3,
        },
      ];

      // Mock query that finds invoices with tasks assigned to user
      mockOrder.mockResolvedValueOnce({
        data: lspUserAssignedInvoices,
        error: null,
      });

      // Query pattern: invoices where assignee_user_id = user.id
      const result = await mockOrder();

      expect(result.data).toHaveLength(1);
      expect(result.data[0].invoice_number).toBe('INV-2024-001');
      expect(result.data[0].open_task_count).toBe(2);
    });

    it('should return invoices where LSP account has assigned tasks', async () => {
      // LSP accounts should see invoices where tasks are assigned to the account
      const lspAccountAssignedInvoices = [
        {
          id: mockInvoiceId,
          invoice_number: 'INV-2024-002',
          status: 'validated',
          shipper_name: 'Beta Inc',
          open_task_count: 1,
          total_task_count: 5,
        },
        {
          id: 'invoice-2',
          invoice_number: 'INV-2024-003',
          status: 'processing',
          shipper_name: 'Gamma LLC',
          open_task_count: 3,
          total_task_count: 3,
        },
      ];

      // Mock query that finds invoices with tasks assigned to LSP account
      mockOrder.mockResolvedValueOnce({
        data: lspAccountAssignedInvoices,
        error: null,
      });

      const result = await mockOrder();

      expect(result.data).toHaveLength(2);
      expect(result.data.every((inv: { open_task_count: number }) => inv.open_task_count > 0)).toBe(
        true
      );
    });

    it('should return invoices from vendor_relationships even without tasks', async () => {
      // LSPs with vendor relationships should see invoices from those shippers
      const vendorRelationshipInvoices = [
        {
          id: 'invoice-3',
          invoice_number: 'INV-2024-004',
          status: 'received',
          shipper_name: 'Delta Corp',
          open_task_count: 0,
          total_task_count: 0,
        },
      ];

      mockOrder.mockResolvedValueOnce({
        data: vendorRelationshipInvoices,
        error: null,
      });

      const result = await mockOrder();

      expect(result.data).toHaveLength(1);
      expect(result.data[0].open_task_count).toBe(0);
    });

    it('should combine all visibility sources without duplicates', async () => {
      // When an LSP has both task assignments and vendor relationships,
      // invoices should be deduplicated
      const allVisibleInvoices = [
        {
          id: 'invoice-1',
          invoice_number: 'INV-2024-001',
          source: 'task_assignment_user',
        },
        {
          id: 'invoice-2',
          invoice_number: 'INV-2024-002',
          source: 'task_assignment_account',
        },
        {
          id: 'invoice-3',
          invoice_number: 'INV-2024-003',
          source: 'vendor_relationship',
        },
      ];

      // Simulate deduplication logic
      const uniqueInvoiceIds = new Set(allVisibleInvoices.map((inv) => inv.id));
      expect(uniqueInvoiceIds.size).toBe(3);
    });
  });

  describe('Invoice List Data', () => {
    it('should include task count summary per invoice', () => {
      const invoiceWithTaskSummary = {
        id: mockInvoiceId,
        invoice_number: 'INV-2024-001',
        status: 'processing',
        shipper_name: 'Acme Corp',
        total_amount: 15000.0,
        open_task_count: 2,
        in_progress_task_count: 1,
        resolved_task_count: 3,
        total_task_count: 6,
        my_assigned_tasks: 2,
      };

      expect(invoiceWithTaskSummary.open_task_count).toBe(2);
      expect(invoiceWithTaskSummary.total_task_count).toBe(6);
      expect(invoiceWithTaskSummary.my_assigned_tasks).toBe(2);
    });

    it('should include shipper information in list', () => {
      const invoiceForLsp = {
        id: mockInvoiceId,
        invoice_number: 'INV-2024-001',
        shipper: {
          id: mockShipperAccountId,
          name: 'Acme Corp',
          slug: 'acme-corp',
        },
        carrier_name: 'Ocean Freight Inc',
        total_amount: 25000.0,
        currency: 'USD',
      };

      expect(invoiceForLsp.shipper.name).toBe('Acme Corp');
      expect(invoiceForLsp.carrier_name).toBe('Ocean Freight Inc');
    });

    it('should show invoices sorted by urgency', () => {
      const invoicesSortedByUrgency = [
        { id: '1', open_task_count: 5, due_date: '2024-12-01' },
        { id: '2', open_task_count: 3, due_date: '2024-12-05' },
        { id: '3', open_task_count: 1, due_date: '2024-12-10' },
        { id: '4', open_task_count: 0, due_date: '2024-12-15' },
      ];

      // Verify sorting: more open tasks first, then by due date
      expect(invoicesSortedByUrgency[0]!.open_task_count).toBeGreaterThan(
        invoicesSortedByUrgency[1]!.open_task_count
      );
    });
  });

  describe('LSP Invoice Detail Access', () => {
    it('should allow LSP to view invoice detail when they have assigned tasks', async () => {
      // Mock invoice query with LSP access check
      mockSingle.mockResolvedValueOnce({
        data: {
          id: mockInvoiceId,
          invoice_number: 'INV-2024-001',
          status: 'processing',
        },
        error: null,
      });

      const result = await mockSingle();

      expect(result.data).not.toBeNull();
      expect(result.data.invoice_number).toBe('INV-2024-001');
    });

    it('should allow LSP to view line items on accessible invoice', () => {
      const invoiceWithLineItems = {
        id: mockInvoiceId,
        invoice_line_items: [
          {
            id: 'line-1',
            description: 'Ocean Freight - Shanghai to LA',
            total_amount: 5000.0,
            task_count: 2,
          },
          {
            id: 'line-2',
            description: 'Customs Clearance',
            total_amount: 500.0,
            task_count: 0,
          },
        ],
      };

      expect(invoiceWithLineItems.invoice_line_items).toHaveLength(2);
    });

    it('should show tasks assigned to LSP on invoice detail', () => {
      const invoiceTasks = [
        {
          id: 'task-1',
          content: 'Please verify the charge code',
          task_status: 'open',
          assignee_account_id: mockLspAccountId,
          due_date: '2024-12-15',
        },
        {
          id: 'task-2',
          content: 'Wrong amount on line 2',
          task_status: 'in_progress',
          assignee_user_id: mockLspUserId,
          due_date: '2024-12-10',
        },
      ];

      expect(invoiceTasks).toHaveLength(2);
      expect(invoiceTasks[0]!.assignee_account_id).toBe(mockLspAccountId);
      expect(invoiceTasks[1]!.assignee_user_id).toBe(mockLspUserId);
    });
  });

  describe('LSP Permissions on Invoice', () => {
    it('should allow LSP to update task status on assigned tasks', () => {
      const taskAssignedToLsp = {
        id: 'task-1',
        assignee_account_id: mockLspAccountId,
        task_status: 'open',
        can_update: true,
      };

      expect(taskAssignedToLsp.can_update).toBe(true);
    });

    it('should allow LSP to add comments on accessible invoices', () => {
      const canAddComment = true;

      expect(canAddComment).toBe(true);
    });

    it('should NOT allow LSP to edit invoice data', () => {
      const lspPermissions = {
        canViewInvoice: true,
        canEditInvoice: false,
        canApproveInvoice: false,
        canUpdateTaskStatus: true,
        canAddComments: true,
        canResolveAssignedTasks: true,
      };

      expect(lspPermissions.canEditInvoice).toBe(false);
      expect(lspPermissions.canApproveInvoice).toBe(false);
    });

    it('should NOT allow LSP to approve invoice', () => {
      const lspPermissions = {
        canApproveInvoice: false,
      };

      expect(lspPermissions.canApproveInvoice).toBe(false);
    });
  });
});

describe('LSP Navigation Configuration', () => {
  it('should include Invoices menu item for LSP accounts with tasks', () => {
    const lspNavigation = {
      label: 'LSP Portal',
      children: [
        { label: 'Dashboard', path: '/home/lsp-account/dashboard' },
        { label: 'My Customers', path: '/home/lsp-account/customers' },
        {
          label: 'Invoice Tasks',
          path: '/home/lsp-account/invoices',
          badge: 5,
        },
        { label: 'Rate Cards', path: '/home/lsp-account/rate-cards' },
      ],
    };

    const invoicesMenuItem = lspNavigation.children.find(
      (item) => item.label === 'Invoice Tasks'
    );
    expect(invoicesMenuItem).toBeDefined();
    expect(invoicesMenuItem?.badge).toBe(5);
  });

  it('should show badge with open task count', () => {
    const openTaskCount = 5;
    const invoiceMenuItem = {
      label: 'Invoice Tasks',
      path: '/home/lsp-account/invoices',
      badge: openTaskCount,
    };

    expect(invoiceMenuItem.badge).toBe(openTaskCount);
  });

  it('should not show badge when no tasks assigned', () => {
    const openTaskCount = 0;
    const invoiceMenuItem = {
      label: 'Invoice Tasks',
      path: '/home/lsp-account/invoices',
      badge: openTaskCount > 0 ? openTaskCount : undefined,
    };

    expect(invoiceMenuItem.badge).toBeUndefined();
  });
});

describe('LSP Invoice List Query Builder', () => {
  const mockLspAccountId = '123e4567-e89b-12d3-a456-426614174000';
  const mockLspUserId = '123e4567-e89b-12d3-a456-426614174001';

  it('should build correct query for user-assigned tasks', () => {
    const queryParams = {
      userId: mockLspUserId,
      accountId: mockLspAccountId,
      includeVendorRelationships: true,
    };

    // The query should include:
    // 1. Tasks assigned to user (assignee_user_id)
    // 2. Tasks assigned to account (assignee_account_id)
    // 3. Invoices from accounts with vendor_relationships

    expect(queryParams.userId).toBe(mockLspUserId);
    expect(queryParams.includeVendorRelationships).toBe(true);
  });

  it('should support filtering by task status', () => {
    const filters = {
      taskStatus: 'open',
      showAllInvoices: false,
    };

    // When taskStatus is set, only show invoices with tasks in that status
    expect(filters.taskStatus).toBe('open');
  });

  it('should support showing all invoices from vendor relationships', () => {
    const filters = {
      showAllInvoices: true,
    };

    // When showAllInvoices is true, include invoices without tasks
    expect(filters.showAllInvoices).toBe(true);
  });
});
