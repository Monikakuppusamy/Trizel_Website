/**
 * Filter roles based on account type
 * Hide backend/system roles from client views
 */

interface Role {
  role_name: string;
  display_name: string;
  hierarchy_level?: number;
  is_system?: boolean;
}

// Backend/system roles that should never be shown to clients
const HIDDEN_BACKEND_ROLES = [
  'owner',           // Generic owner role (use account-specific ones)
  'member',          // Generic member role
  'invoice_admin',   // Invoice specific roles
  'invoice_approver',
  'invoice_creator',
  'invoice_viewer',
  'invoice_manager',
];

// LSP-specific roles (hierarchy 11-15) + customer role
const LSP_ROLES = [
  'lsp_account_manager',
  'lsp_owner',
  'lsp_operations_manager', 
  'lsp_billing_specialist',
  'lsp_viewer',
  'customer',        // LSPs have customers who access their account
];

// Shipper-specific roles (hierarchy 19-23) + vendor role
const SHIPPER_ROLES = [
  'shipper_account_manager',
  'shipper_procurement_manager',
  'shipper_operations_coordinator',
  'shipper_finance_controller',
  'shipper_auditor',
  'vendor',          // Shippers have vendors who access their account
];

/**
 * Get display-friendly role labels
 */
export const ROLE_DISPLAY_NAMES: Record<string, { label: string; description: string }> = {
  // LSP Roles
  lsp_account_manager: {
    label: 'Account Manager',
    description: 'Full administrative access to manage the LSP account',
  },
  lsp_owner: {
    label: 'Owner (Legacy)',
    description: 'Legacy owner role for backward compatibility',
  },
  lsp_operations_manager: {
    label: 'Operations Manager',
    description: 'Manage rate cards, shipments, and operational tasks',
  },
  lsp_billing_specialist: {
    label: 'Billing Specialist', 
    description: 'Handle invoicing, payments, and financial operations',
  },
  lsp_viewer: {
    label: 'Viewer',
    description: 'Read-only access to view LSP information',
  },
  
  // Shipper Roles
  shipper_account_manager: {
    label: 'Account Manager',
    description: 'Full administrative access to manage the shipper account',
  },
  shipper_procurement_manager: {
    label: 'Procurement Manager',
    description: 'Manage vendors, rate cards, and procurement activities',
  },
  shipper_operations_coordinator: {
    label: 'Operations Coordinator',
    description: 'Coordinate shipments and operational workflows',
  },
  shipper_finance_controller: {
    label: 'Finance Controller',
    description: 'Manage billing, invoices, and financial approvals',
  },
  shipper_auditor: {
    label: 'Auditor',
    description: 'Review and audit account activities and compliance',
  },
  
  // Cross-account roles
  customer: {
    label: 'Customer',
    description: 'Customer access to view shipments, rates, and place bookings',
  },
  vendor: {
    label: 'Vendor',
    description: 'Vendor access to manage rates, view shipments, and handle invoices',
  },
};

/**
 * Filter roles based on account type
 * @param roles - All roles from the database
 * @param accountType - 'lsp' or 'shipper' 
 * @returns Filtered roles appropriate for the account type
 */
export function filterRolesByAccountType(
  roles: Role[],
  accountType: 'lsp' | 'shipper' | null
): Role[] {
  return roles.filter(role => {
    // Always hide backend/system roles
    if (HIDDEN_BACKEND_ROLES.includes(role.role_name)) {
      return false;
    }
    
    // If no account type, show no roles (safety)
    if (!accountType) {
      return false;
    }
    
    // For LSP accounts, show only LSP roles
    if (accountType === 'lsp') {
      return LSP_ROLES.includes(role.role_name);
    }
    
    // For shipper accounts, show only shipper roles
    if (accountType === 'shipper') {
      return SHIPPER_ROLES.includes(role.role_name);
    }
    
    // Default: hide the role
    return false;
  });
}

/**
 * Get appropriate role display info
 */
export function getRoleDisplayInfo(roleName: string) {
  return ROLE_DISPLAY_NAMES[roleName] || {
    label: roleName,
    description: 'Custom role',
  };
}