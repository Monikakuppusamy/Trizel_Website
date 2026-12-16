import { useQuery } from '@tanstack/react-query';

import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import { LoadingOverlay } from '@kit/ui/loading-overlay';

import { filterGrantableRoles } from './grantable-roles';

export function RolesDataProvider(props: {
  maxRoleHierarchy: number;
  accountId: string;
  children: (roles: string[]) => React.ReactNode;
}) {
  const rolesQuery = useFetchRoles(props);

  if (rolesQuery.isLoading) {
    return <LoadingOverlay fullPage={false} />;
  }

  if (rolesQuery.isError) {
    return null;
  }

  return <>{props.children(rolesQuery.data ?? [])}</>;
}

function useFetchRoles(props: { maxRoleHierarchy: number; accountId: string }) {
  const supabase = useSupabase();

  return useQuery({
    queryKey: ['roles', props.maxRoleHierarchy, props.accountId],
    queryFn: async () => {
      // First, get the account type
      const { data: accountData } = await supabase
        .from('accounts')
        .select('account_type')
        .eq('id', props.accountId)
        .single();

      const accountType = accountData?.account_type;

      // Fetch appropriate roles based on account type
      let query = supabase
        .from('roles')
        .select('name, hierarchy_level')
        .gte('hierarchy_level', props.maxRoleHierarchy)
        .order('hierarchy_level', { ascending: true });

      // Filter roles based on account type
      if (accountType === 'lsp') {
        // Owner + LSP roles. `customer` is not offered: it belongs to a party outside the account and
        // the invitation and role-change checks refuse it. Customers are invited from the customers
        // screen.
        query = query.in('name', [
          'owner',
          'lsp_account_manager',
          'lsp_owner',
          'lsp_operations_manager',
          'lsp_billing_specialist',
          'lsp_viewer',
        ]);
      } else if (accountType === 'shipper' || !accountType) {
        // Show owner + shipper roles only for the Members screen.
        // The 'vendor' role is intentionally excluded here — vendors can only
        // be invited through the dedicated Vendor Management screen.
        query = query.in('name', [
          'owner',
          'shipper_account_manager',
          'shipper_procurement_manager',
          'shipper_operations_coordinator',
          'shipper_finance_controller',
          'shipper_auditor',
        ]);
      }

      const { error, data: systemRoles } = await query;

      if (error) {
        throw error;
      }

      // Offer only roles the checks will accept: not a party outside the account (a customer is
      // invited from the customers screen, a vendor from vendor management), and `owner` only to
      // the primary owner. This list feeds the team-invite and role-change dialogs only.
      const grantableSystemRoles = await filterGrantableRoles(
        supabase,
        props.accountId,
        systemRoles.map((item) => item.name),
      );

      // Custom roles (account_custom_roles) are not offered: update_account_member_role requires a role
      // in public.roles and the invitation check compares ranks in public.roles, so both refuse them.
      const allRoles = grantableSystemRoles;

      return allRoles;
    },
    staleTime: 1000 * 60 * 30, // 30 minutes
  });
}
