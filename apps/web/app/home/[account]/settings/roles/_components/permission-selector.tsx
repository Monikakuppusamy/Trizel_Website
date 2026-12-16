'use client';

import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';

import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import { Checkbox } from '@kit/ui/checkbox';
import { Label } from '@kit/ui/label';
import { Spinner } from '@kit/ui/spinner';
import { Badge } from '@kit/ui/badge';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@kit/ui/accordion';

interface PermissionSelectorProps {
  value: string[];
  onChange: (value: string[]) => void;
  accountId: string;
}

interface PermissionGroup {
  category: string;
  permissions: Array<{
    name: string;
    description: string;
  }>;
}

const PERMISSION_DESCRIPTIONS: Record<string, string> = {
  // Member management
  'members.manage': 'Invite, remove, and manage team members',
  'roles.manage': 'Create and manage custom roles',
  'invites.manage': 'Send and manage invitations',
  
  // Billing
  'billing.manage': 'Manage billing and subscriptions',
  
  // Settings
  'settings.manage': 'Manage account settings',
  
  // Invoices
  'invoices.view': 'View invoices',
  'invoices.create': 'Create new invoices',
  'invoices.process': 'Process invoices',
  'invoices.approve': 'Approve invoices',
  'invoices.admin': 'Full invoice administration',
  
  // Rate cards
  'rate_cards.view': 'View rate cards',
  'rate_cards.create': 'Create new rate cards',
  'rate_cards.edit': 'Edit existing rate cards',
  'rate_cards.approve': 'Approve rate card changes',
  'rate_cards.manage': 'Full rate card management',
  
  // Vendors
  'vendors.view': 'View vendor information',
  'vendors.manage': 'Manage vendor relationships',
  
  // Analytics
  'analytics.view': 'View analytics and reports',
  'analytics.export': 'Export analytics data',
  
  // Shipments
  'shipments.create': 'Create new shipments',
  'shipments.track': 'Track shipment status',
  
  // RFQ
  'rfq.create': 'Create requests for quotation',
  'rfq.manage': 'Manage RFQ processes',
  
  // Connections
  'connections.approve': 'Approve connection requests',
  'connections.manage': 'Manage business connections',
  
  // Audit
  'audit.view': 'View audit logs',
  'audit.manage': 'Manage audit settings',
  
  // Carriers
  'carriers.view': 'View carrier information',
  'carriers.manage': 'Manage carriers',
  
  // Organizations
  'organizations.view': 'View organization details',
  'organizations.manage': 'Manage organizations',
  
  // Reports
  'reports.view': 'View reports',
  'reports.export': 'Export reports',
  
  // Email settings
  'email_settings.view': 'View email settings',
  'email_settings.manage': 'Manage email configurations',
};

export function PermissionSelector({ value, onChange, accountId }: PermissionSelectorProps) {
  const supabase = useSupabase();

  const { data: permissions, isLoading } = useQuery({
    queryKey: ['available-permissions'],
    queryFn: async () => {
      // Get all available permissions from the enum
      const { data, error } = await supabase
        .rpc('get_enum_values', { enum_name: 'app_permissions' });

      if (error) throw error;

      // Group permissions by category
      const grouped: Record<string, string[]> = {};
      
      (data || []).forEach((permission: string) => {
        const category = permission.split('.')[0]!;
        if (!grouped[category]) {
          grouped[category] = [];
        }
        grouped[category]!.push(permission);
      });

      return Object.entries(grouped).map(([category, perms]) => ({
        category,
        permissions: perms.map(p => ({
          name: p,
          description: PERMISSION_DESCRIPTIONS[p] || p,
        })),
      }));
    },
  });

  if (isLoading) {
    return (
      <div className="flex justify-center py-4">
        <Spinner />
      </div>
    );
  }

  const handleToggle = (permission: string) => {
    if (value.includes(permission)) {
      onChange(value.filter(p => p !== permission));
    } else {
      onChange([...value, permission]);
    }
  };

  const handleToggleCategory = (category: PermissionGroup) => {
    const categoryPermissions = category.permissions.map(p => p.name);
    const allSelected = categoryPermissions.every(p => value.includes(p));
    
    if (allSelected) {
      onChange(value.filter(p => !categoryPermissions.includes(p)));
    } else {
      const newPermissions = [...value];
      categoryPermissions.forEach(p => {
        if (!newPermissions.includes(p)) {
          newPermissions.push(p);
        }
      });
      onChange(newPermissions);
    }
  };

  return (
    <div className="space-y-2">
      <div className="mb-2">
        <Badge variant="secondary">
          {value.length} permissions selected
        </Badge>
      </div>
      
      <Accordion type="multiple" className="w-full">
        {permissions?.map((group) => {
          const selectedCount = group.permissions.filter(p => 
            value.includes(p.name)
          ).length;
          
          return (
            <AccordionItem key={group.category} value={group.category}>
              <AccordionTrigger className="hover:no-underline">
                <div className="flex items-center justify-between w-full pr-4">
                  <span className="capitalize font-medium">
                    {group.category.replace('_', ' ')}
                  </span>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-xs">
                      {selectedCount}/{group.permissions.length}
                    </Badge>
                    <Checkbox
                      checked={selectedCount === group.permissions.length}
                      onCheckedChange={() => handleToggleCategory(group)}
                      onClick={(e) => e.stopPropagation()}
                    />
                  </div>
                </div>
              </AccordionTrigger>
              <AccordionContent>
                <div className="space-y-2 pt-2">
                  {group.permissions.map((permission) => (
                    <div
                      key={permission.name}
                      className="flex items-start space-x-2 p-2 rounded hover:bg-muted/50"
                    >
                      <Checkbox
                        id={permission.name}
                        checked={value.includes(permission.name)}
                        onCheckedChange={() => handleToggle(permission.name)}
                      />
                      <div className="flex-1">
                        <Label
                          htmlFor={permission.name}
                          className="text-sm font-medium cursor-pointer"
                        >
                          {permission.name}
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          {permission.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </AccordionContent>
            </AccordionItem>
          );
        })}
      </Accordion>
    </div>
  );
}