import { cva } from 'class-variance-authority';

import { Badge } from '@kit/ui/badge';
import { Trans } from '@kit/ui/trans';

import { getRoleInfo } from '../../lib/role-helpers';

type Role = string;

const roles = {
  // Shipper roles
  owner: '',
  shipper_procurement_manager:
    'bg-purple-50 hover:bg-purple-50 text-purple-600 dark:bg-purple-500/10 dark:hover:bg-purple-500/10',
  shipper_operations_coordinator:
    'bg-green-50 hover:bg-green-50 text-green-600 dark:bg-green-500/10 dark:hover:bg-green-500/10',
  shipper_finance_controller:
    'bg-orange-50 hover:bg-orange-50 text-orange-600 dark:bg-orange-500/10 dark:hover:bg-orange-500/10',
  shipper_auditor:
    'bg-red-50 hover:bg-red-50 text-red-600 dark:bg-red-500/10 dark:hover:bg-red-500/10',
  
  // LSP/Vendor roles
  lsp_owner:
    'bg-indigo-50 hover:bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:hover:bg-indigo-500/10',
  lsp_operations_manager:
    'bg-teal-50 hover:bg-teal-50 text-teal-600 dark:bg-teal-500/10 dark:hover:bg-teal-500/10',
  lsp_account_manager:
    'bg-cyan-50 hover:bg-cyan-50 text-cyan-600 dark:bg-cyan-500/10 dark:hover:bg-cyan-500/10',
  lsp_billing_specialist:
    'bg-amber-50 hover:bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:hover:bg-amber-500/10',
  lsp_viewer:
    'bg-gray-50 hover:bg-gray-50 text-gray-600 dark:bg-gray-500/10 dark:hover:bg-gray-500/10',
  
  // General roles
  member:
    'bg-blue-50 hover:bg-blue-50 text-blue-500 dark:bg-blue-500/10 dark:hover:bg-blue-500/10',
  vendor:
    'bg-slate-50 hover:bg-slate-50 text-slate-600 dark:bg-slate-500/10 dark:hover:bg-slate-500/10',
};

const roleClassNameBuilder = cva('font-medium capitalize shadow-none', {
  variants: {
    role: roles,
  },
});

export function RoleBadge({ role }: { role: Role }) {
  // @ts-expect-error: hard to type this since users can add custom roles
  const className = roleClassNameBuilder({ role });
  const isCustom = !(role in roles);
  const roleInfo = getRoleInfo(role);

  return (
    <Badge className={className} variant={isCustom ? 'outline' : 'default'}>
      <span data-test={'member-role-badge'}>
        <Trans 
          i18nKey={`common:roles.${role}.label`} 
          defaults={roleInfo.label} 
        />
      </span>
    </Badge>
  );
}
