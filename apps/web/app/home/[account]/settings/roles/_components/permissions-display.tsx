'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp, Shield } from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@kit/ui/collapsible';
import { cn } from '@kit/ui/cn';

interface PermissionsDisplayProps {
  permissions: string[];
  isSystem?: boolean;
  className?: string;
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
    roles: 'Roles',
    settings: 'Settings',
    billing: 'Billing',
    notifications: 'Notifications',
  };
  
  return categoryNames[category] || category.charAt(0).toUpperCase() + category.slice(1);
}

// Get a user-friendly permission name
function getPermissionName(permission: string): string {
  const [, action] = permission.split('.');
  return action ? action.charAt(0).toUpperCase() + action.slice(1) : permission;
}

export function PermissionsDisplay({ 
  permissions, 
  isSystem = false,
  className 
}: PermissionsDisplayProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const groupedPermissions = groupPermissions(permissions);
  const categories = Object.keys(groupedPermissions).sort();
  
  // For short permission lists, show inline
  if (permissions.length <= 4) {
    return (
      <div className={cn("flex flex-wrap gap-1", className)}>
        {permissions.map((permission) => (
          <Badge 
            key={permission} 
            variant={isSystem ? "default" : "secondary"} 
            className="text-xs"
          >
            {permission}
          </Badge>
        ))}
      </div>
    );
  }
  
  // For longer lists, show expandable grouped view
  return (
    <Collapsible 
      open={isExpanded} 
      onOpenChange={setIsExpanded}
      className={className}
    >
      <div className="space-y-2">
        <CollapsibleTrigger asChild>
          <Button 
            variant="ghost" 
            size="sm" 
            className="h-auto p-1 hover:bg-transparent"
          >
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Shield className="h-3 w-3" />
              <span>{permissions.length} permissions</span>
              {isExpanded ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </div>
          </Button>
        </CollapsibleTrigger>
        
        <CollapsibleContent>
          <div className="mt-2 space-y-3 rounded-lg border bg-muted/30 p-3">
            {categories.map(category => (
              <div key={category}>
                <h4 className="mb-1.5 text-xs font-medium text-muted-foreground">
                  {getCategoryName(category)}
                </h4>
                <div className="flex flex-wrap gap-1">
                  {groupedPermissions[category]!.map(permission => (
                    <Badge 
                      key={permission} 
                      variant={isSystem ? "default" : "secondary"} 
                      className="text-xs"
                    >
                      {getPermissionName(permission)}
                    </Badge>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}