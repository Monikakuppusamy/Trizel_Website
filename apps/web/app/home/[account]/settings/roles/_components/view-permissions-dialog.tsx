'use client';

import { Shield, X } from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Trans } from '@kit/ui/trans';

interface ViewPermissionsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roleName: string;
  permissions: string[];
  isSystem?: boolean;
}

// Group permissions by category
function groupPermissions(permissions: string[]) {
  const groups: Record<string, string[]> = {};
  
  permissions.forEach(permission => {
    const [category] = permission.split('.') as [string];
    if (!groups[category]) {
      groups[category] = [];
    }
    groups[category]!.push(permission);
  });
  
  return groups;
}

// Get a user-friendly category name
function getCategoryName(category: string): string {
  const categoryNames: Record<string, string> = {
    vendors: 'Vendor Management',
    rate_cards: 'Rate Cards',
    invoices: 'Invoices',
    analytics: 'Analytics',
    members: 'Team Members',
    roles: 'Roles & Permissions',
    settings: 'Settings',
    billing: 'Billing',
    notifications: 'Notifications',
  };
  
  return categoryNames[category] || category.charAt(0).toUpperCase() + category.slice(1);
}

// Get a user-friendly permission description
function getPermissionDescription(permission: string): string {
  const descriptions: Record<string, string> = {
    // Vendors
    'vendors.view': 'View vendor list and details',
    'vendors.manage': 'Add, edit, and remove vendors',
    'vendors.invite': 'Send invitations to new vendors',
    
    // Rate Cards
    'rate_cards.view': 'View rate cards and pricing',
    'rate_cards.create': 'Create new rate cards',
    'rate_cards.edit': 'Edit existing rate cards',
    'rate_cards.approve': 'Approve or reject rate cards',
    'rate_cards.delete': 'Delete rate cards',
    
    // Invoices
    'invoices.view': 'View invoices and details',
    'invoices.create': 'Create new invoices',
    'invoices.approve': 'Approve or reject invoices',
    'invoices.export': 'Export invoice data',
    
    // Analytics
    'analytics.view': 'View analytics dashboards',
    'analytics.export': 'Export analytics data',
    
    // Members
    'members.view': 'View team members',
    'members.manage': 'Add, remove, and update team members',
    
    // Roles
    'roles.manage': 'Create and manage custom roles',
    
    // Settings
    'settings.view': 'View account settings',
    'settings.manage': 'Update account settings',
    
    // Billing
    'billing.view': 'View billing information',
    'billing.manage': 'Update billing and subscriptions',
    
    // Notifications
    'notifications.manage': 'Manage notification preferences',
  };
  
  return descriptions[permission] || permission;
}

export function ViewPermissionsDialog({
  open,
  onOpenChange,
  roleName,
  permissions,
  isSystem = false,
}: ViewPermissionsDialogProps) {
  const groupedPermissions = groupPermissions(permissions);
  const categories = Object.keys(groupedPermissions).sort();
  
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            <Trans i18nKey="teams:roles.permissions.viewTitle" values={{ role: roleName }} />
          </DialogTitle>
          <DialogDescription>
            <Trans i18nKey="teams:roles.permissions.viewDescription" values={{ count: permissions.length }} />
          </DialogDescription>
        </DialogHeader>
        
        <div className="max-h-[60vh] overflow-y-auto -mx-6 px-6">
          <div className="space-y-4 py-4">
            {categories.map(category => (
              <div key={category} className="space-y-2">
                <h3 className="text-sm font-semibold text-foreground">
                  {getCategoryName(category)}
                </h3>
                <div className="space-y-2">
                  {groupedPermissions[category]!.map(permission => (
                    <div 
                      key={permission}
                      className="flex items-start gap-3 rounded-lg border bg-muted/30 p-3"
                    >
                      <Badge 
                        variant={isSystem ? "default" : "secondary"} 
                        className="mt-0.5 shrink-0"
                      >
                        {permission}
                      </Badge>
                      <p className="text-sm text-muted-foreground">
                        {getPermissionDescription(permission)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        
        <div className="flex justify-end pt-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            <Trans i18nKey="common:close" />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}