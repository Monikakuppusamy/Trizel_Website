'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Edit2, Shield, Users, Trash2, Eye } from 'lucide-react';

import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import { Button } from '@kit/ui/button';
import { Spinner } from '@kit/ui/spinner';
import { Badge } from '@kit/ui/badge';
import { Trans } from '@kit/ui/trans';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';
import { getRoleInfo } from '@kit/team-accounts/role-helpers';
import { PermissionsDisplay } from './permissions-display';
import { ViewPermissionsDialog } from './view-permissions-dialog';
import { filterRolesByAccountType, getRoleDisplayInfo } from '../_lib/role-filters';

interface RolesListProps {
  accountId: string;
  accountType: 'lsp' | 'shipper' | null;
  canManage: boolean;
  onEditRole: (roleName: string) => void;
}

export function RolesList({ accountId, accountType, canManage, onEditRole }: RolesListProps) {
  const supabase = useSupabase();
  const [viewingRole, setViewingRole] = useState<{ name: string; permissions: string[]; isSystem: boolean } | null>(null);

  const { data: roles, isLoading } = useQuery({
    queryKey: ['account-roles', accountId],
    queryFn: async () => {
      // First get account roles
      const { data: accountRoles, error: rolesError } = await supabase
        .from('account_custom_roles')
        .select('*')
        .eq('account_id', accountId)
        .order('created_at', { ascending: false });

      if (rolesError) throw rolesError;

      // Then get permissions for each role
      const rolesWithPermissions = await Promise.all(
        (accountRoles || []).map(async (role) => {
          const { data: permissions } = await supabase
            .from('account_role_permissions')
            .select('permission')
            .eq('account_id', accountId)
            .eq('role_name', role.role_name);

          return {
            ...role,
            permissions: permissions?.map(p => p.permission) || [],
          };
        })
      );

      // Also include system roles
      const { data: systemRoles } = await supabase
        .from('roles')
        .select('name, hierarchy_level')
        .order('hierarchy_level', { ascending: true });

      const systemRolesWithPermissions = await Promise.all(
        (systemRoles || []).map(async (role) => {
          const { data: permissions } = await supabase
            .from('role_permissions')
            .select('permission')
            .eq('role', role.name);

          // Use custom display info for account-specific roles
          const displayInfo = getRoleDisplayInfo(role.name);
          const roleInfo = getRoleInfo(role.name);

          return {
            role_name: role.name,
            display_name: displayInfo.label || roleInfo.label,
            description: displayInfo.description || roleInfo.description,
            is_system: true,
            hierarchy_level: role.hierarchy_level,
            permissions: permissions?.map(p => p.permission) || [],
          };
        })
      );

      // Filter roles based on account type
      const allRoles = [...rolesWithPermissions, ...systemRolesWithPermissions];
      return filterRolesByAccountType(allRoles, accountType);
    },
  });

  if (isLoading) {
    return (
      <div className="flex justify-center py-8">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>
              <Trans i18nKey="teams:roles.table.name" />
            </TableHead>
            <TableHead>
              <Trans i18nKey="teams:roles.table.description" />
            </TableHead>
            <TableHead>
              <Trans i18nKey="teams:roles.table.permissions" />
            </TableHead>
            <TableHead>
              <Trans i18nKey="teams:roles.table.type" />
            </TableHead>
            <TableHead className="text-right">
              <Trans i18nKey="teams:roles.table.actions" />
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {roles?.map((role) => (
            <TableRow key={role.role_name}>
              <TableCell className="font-medium">
                <div className="flex items-center gap-2">
                  <Shield className={`h-4 w-4 ${role.is_system ? 'text-primary' : 'text-muted-foreground'}`} />
                  <span className={role.is_system ? 'text-primary font-semibold' : ''}>
                    {role.display_name}
                  </span>
                </div>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {(role as any).description}
              </TableCell>
              <TableCell>
                <PermissionsDisplay
                  permissions={(role as any).permissions}
                  isSystem={role.is_system}
                />
              </TableCell>
              <TableCell>
                <Badge variant={role.is_system ? 'default' : 'outline'}>
                  <Trans i18nKey={role.is_system ? 'teams:roles.systemRole' : 'teams:roles.customRole'} />
                </Badge>
              </TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-2">
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setViewingRole({
                            name: role.display_name,
                            permissions: (role as any).permissions,
                            isSystem: role.is_system ?? false
                          })}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        <Trans i18nKey="teams:roles.permissions.viewAll" />
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                  
                  {canManage && !role.is_system && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onEditRole(role.role_name)}
                    >
                      <Edit2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      
      {viewingRole && (
        <ViewPermissionsDialog
          open={!!viewingRole}
          onOpenChange={(open) => !open && setViewingRole(null)}
          roleName={viewingRole.name}
          permissions={viewingRole.permissions}
          isSystem={viewingRole.isSystem}
        />
      )}
    </div>
  );
}