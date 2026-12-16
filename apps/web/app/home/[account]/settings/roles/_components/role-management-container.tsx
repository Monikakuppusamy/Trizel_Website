'use client';

import { useState } from 'react';
import { Shield, Plus } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Card } from '@kit/ui/card';
import { Trans } from '@kit/ui/trans';

import { useTeamAccountWorkspace } from '@kit/team-accounts/hooks/use-team-account-workspace';
import { RolesList } from './roles-list';
import { CreateRoleDialog } from './create-role-dialog';
import { EditRoleDialog } from './edit-role-dialog';

interface RoleManagementContainerProps {
  accountSlug: string;
}

export function RoleManagementContainer({ accountSlug }: RoleManagementContainerProps) {
  const { account, user } = useTeamAccountWorkspace();
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<string | null>(null);

  // Check if user has permission to manage roles
  // Check if user is primary owner or has role management permissions
  const isOwner = account.primary_owner_user_id === user.id;
  const canManageRoles = isOwner || 
    account.role === 'owner' || 
    account.role === 'shipper_account_manager' || 
    account.role === 'lsp_account_manager' ||
    account.permissions?.includes('roles.manage' as any);

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <div className="flex items-start justify-between mb-6">
          <div>
            <h2 className="text-2xl font-semibold flex items-center gap-2">
              <Shield className="h-6 w-6" />
              <Trans i18nKey="teams:roles.management.title" />
            </h2>
            <p className="text-muted-foreground mt-2">
              <Trans i18nKey="teams:roles.management.description" />
            </p>
          </div>
          
          {canManageRoles && (
            <Button onClick={() => setCreateDialogOpen(true)}>
              <Plus className="h-4 w-4 mr-2" />
              <Trans i18nKey="teams:roles.createNew" />
            </Button>
          )}
        </div>

        <RolesList 
          accountId={account.id}
          accountType={account.account_type as 'lsp' | 'shipper' | null}
          canManage={canManageRoles}
          onEditRole={setEditingRole}
        />
      </Card>

      {canManageRoles && (
        <>
          <CreateRoleDialog
            open={createDialogOpen}
            onOpenChange={setCreateDialogOpen}
            accountId={account.id}
          />

          {editingRole && (
            <EditRoleDialog
              open={!!editingRole}
              onOpenChange={(open) => !open && setEditingRole(null)}
              accountId={account.id}
              roleName={editingRole}
            />
          )}
        </>
      )}
    </div>
  );
}