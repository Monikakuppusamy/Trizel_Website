// Role display information helper

export interface RoleInfo {
  name: string;
  label: string;
  description: string;
  category: 'vendor' | 'shipper' | 'general';
}

export const ROLE_DISPLAY_INFO: Record<string, RoleInfo> = {
  // LSP/Vendor Roles
  lsp_account_manager: {
    name: 'lsp_account_manager',
    label: 'Account Manager',
    description: 'Full administrative control over the LSP account',
    category: 'vendor',
  },
  lsp_owner: {
    name: 'lsp_owner',
    label: 'LSP Owner',
    description: 'Full control over LSP account, pricing, and team',
    category: 'vendor',
  },
  lsp_operations_manager: {
    name: 'lsp_operations_manager',
    label: 'Operations Manager',
    description: 'Manage rate cards and operational settings',
    category: 'vendor',
  },
  lsp_billing_specialist: {
    name: 'lsp_billing_specialist',
    label: 'Billing Specialist',
    description: 'Process invoices and handle billing',
    category: 'vendor',
  },
  lsp_viewer: {
    name: 'lsp_viewer',
    label: 'Viewer',
    description: 'Read-only access to approved data',
    category: 'vendor',
  },
  vendor: {
    name: 'vendor',
    label: 'Vendor',
    description: 'Vendor access to shipper account',
    category: 'vendor',
  },

  // Shipper Roles
  owner: {
    name: 'owner',
    label: 'Owner',
    description: 'Full control over account and team',
    category: 'shipper',
  },
  shipper_account_manager: {
    name: 'shipper_account_manager',
    label: 'Account Manager',
    description: 'Full control over Shipper account (owner-level permissions)',
    category: 'shipper',
  },
  shipper_procurement_manager: {
    name: 'shipper_procurement_manager',
    label: 'Procurement Manager',
    description: 'Manage RFQs, negotiate rates, and approve vendors',
    category: 'shipper',
  },
  shipper_operations_coordinator: {
    name: 'shipper_operations_coordinator',
    label: 'Operations Coordinator',
    description: 'Create shipments and manage daily operations',
    category: 'shipper',
  },
  shipper_finance_controller: {
    name: 'shipper_finance_controller',
    label: 'Finance Controller',
    description: 'Approve invoices and manage budgets',
    category: 'shipper',
  },
  shipper_auditor: {
    name: 'shipper_auditor',
    label: 'Auditor',
    description: 'Review invoices and access audit trails',
    category: 'shipper',
  },

  // General Roles
  member: {
    name: 'member',
    label: 'Team Member',
    description: 'Basic team member access',
    category: 'general',
  },
  customer: {
    name: 'customer',
    label: 'Customer',
    description: 'Customer access to LSP account',
    category: 'general',
  },
};

export function getRoleInfo(role: string): RoleInfo {
  // Check if it's a system role
  const systemRole = ROLE_DISPLAY_INFO[role];
  if (systemRole) {
    return systemRole;
  }

  // For custom roles, return a default structure
  // The actual display name and description should be fetched from the database
  return {
    name: role,
    label: role.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
    description: 'Custom role',
    category: 'general',
  };
}

export function getRoleLabel(role: string): string {
  return getRoleInfo(role).label;
}

export function getRoleDescription(role: string): string {
  return getRoleInfo(role).description;
}