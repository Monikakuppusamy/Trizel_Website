'use client';

import { useState, useMemo } from 'react';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Input } from '@kit/ui/input';
import { Badge } from '@kit/ui/badge';
import { User, Building2, Search, Star } from 'lucide-react';

interface Assignee {
  id: string;
  name: string;
  email?: string;
  type: 'user' | 'vendor' | 'lsp';
  role?: string;
  isDefault?: boolean;
}

interface AssigneeSelectorProps {
  assignees: {
    teamMembers: Assignee[];
    vendors: Assignee[];
    lspPartners: Assignee[];
  };
  value?: {
    userId?: string | null;
    accountId?: string | null;
  };
  onChange: (value: { userId?: string | null; accountId?: string | null }) => void;
  placeholder?: string;
  disabled?: boolean;
}

export function AssigneeSelector({
  assignees,
  value,
  onChange,
  placeholder = 'Select assignee',
  disabled = false,
}: AssigneeSelectorProps) {
  const [searchQuery, setSearchQuery] = useState('');

  // Combine all assignees with their types
  const allAssignees = useMemo(() => {
    return [
      ...assignees.teamMembers.map((a) => ({ ...a, type: 'user' as const })),
      ...assignees.vendors.map((a) => ({ ...a, type: 'vendor' as const })),
      ...assignees.lspPartners.map((a) => ({ ...a, type: 'lsp' as const })),
    ];
  }, [assignees]);

  // Filter assignees by search query
  const filteredAssignees = useMemo(() => {
    if (!searchQuery) {
      return {
        teamMembers: assignees.teamMembers,
        vendors: assignees.vendors,
        lspPartners: assignees.lspPartners,
      };
    }

    const query = searchQuery.toLowerCase();
    return {
      teamMembers: assignees.teamMembers.filter(
        (a) =>
          a.name.toLowerCase().includes(query) ||
          a.email?.toLowerCase().includes(query)
      ),
      vendors: assignees.vendors.filter((a) =>
        a.name.toLowerCase().includes(query)
      ),
      lspPartners: assignees.lspPartners.filter((a) =>
        a.name.toLowerCase().includes(query)
      ),
    };
  }, [assignees, searchQuery]);

  // Get current selected value for display
  const selectedAssignee = useMemo(() => {
    if (value?.userId) {
      return allAssignees.find((a) => a.id === value.userId && a.type === 'user');
    }
    if (value?.accountId) {
      return allAssignees.find(
        (a) => a.id === value.accountId && (a.type === 'vendor' || a.type === 'lsp')
      );
    }
    return null;
  }, [value, allAssignees]);

  // Handle selection
  const handleSelect = (selectedValue: string) => {
    const [type, id] = selectedValue.split(':');

    if (type === 'user') {
      onChange({ userId: id, accountId: null });
    } else {
      onChange({ userId: null, accountId: id });
    }
  };

  // Get current value for the select
  const currentValue = useMemo(() => {
    if (value?.userId) {
      return `user:${value.userId}`;
    }
    if (value?.accountId) {
      const assignee = allAssignees.find((a) => a.id === value.accountId);
      return assignee ? `${assignee.type}:${value.accountId}` : '';
    }
    return '';
  }, [value, allAssignees]);

  const hasResults =
    filteredAssignees.teamMembers.length > 0 ||
    filteredAssignees.vendors.length > 0 ||
    filteredAssignees.lspPartners.length > 0;

  return (
    <Select
      value={currentValue}
      onValueChange={handleSelect}
      disabled={disabled}
    >
      <SelectTrigger className="w-full">
        <SelectValue placeholder={placeholder}>
          {selectedAssignee && (
            <div className="flex items-center gap-2">
              {selectedAssignee.type === 'user' ? (
                <User className="h-4 w-4" />
              ) : (
                <Building2 className="h-4 w-4" />
              )}
              <span>{selectedAssignee.name}</span>
              {selectedAssignee.isDefault && (
                <Star className="h-3 w-3 text-yellow-500" />
              )}
            </div>
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent className="max-h-[300px]">
        {/* Search input */}
        <div className="px-2 py-2 border-b">
          <div className="relative">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search assignees..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 h-8"
              onKeyDown={(e) => e.stopPropagation()}
            />
          </div>
        </div>

        {!hasResults && (
          <div className="py-4 text-center text-sm text-muted-foreground">
            No assignees found
          </div>
        )}

        {/* Team Members */}
        {filteredAssignees.teamMembers.length > 0 && (
          <SelectGroup>
            <SelectLabel className="flex items-center gap-2">
              <User className="h-4 w-4" />
              Team Members
            </SelectLabel>
            {filteredAssignees.teamMembers.map((member) => (
              <SelectItem key={`user:${member.id}`} value={`user:${member.id}`}>
                <div className="flex items-center gap-2">
                  <span>{member.name}</span>
                  {member.email && (
                    <span className="text-xs text-muted-foreground">
                      ({member.email})
                    </span>
                  )}
                  {member.isDefault && (
                    <Badge variant="outline" className="text-xs px-1 py-0">
                      <Star className="h-3 w-3 mr-1 text-yellow-500" />
                      Default
                    </Badge>
                  )}
                  {member.role && (
                    <Badge variant="secondary" className="text-xs px-1 py-0">
                      {member.role}
                    </Badge>
                  )}
                </div>
              </SelectItem>
            ))}
          </SelectGroup>
        )}

        {/* Vendors */}
        {filteredAssignees.vendors.length > 0 && (
          <SelectGroup>
            <SelectLabel className="flex items-center gap-2">
              <Building2 className="h-4 w-4" />
              Vendors
            </SelectLabel>
            {filteredAssignees.vendors.map((vendor) => (
              <SelectItem
                key={`vendor:${vendor.id}`}
                value={`vendor:${vendor.id}`}
              >
                <div className="flex items-center gap-2">
                  <span>{vendor.name}</span>
                  <Badge variant="outline" className="text-xs px-1 py-0">
                    Vendor
                  </Badge>
                </div>
              </SelectItem>
            ))}
          </SelectGroup>
        )}

        {/* LSP Partners */}
        {filteredAssignees.lspPartners.length > 0 && (
          <SelectGroup>
            <SelectLabel className="flex items-center gap-2">
              <Building2 className="h-4 w-4" />
              LSP Partners
            </SelectLabel>
            {filteredAssignees.lspPartners.map((lsp) => (
              <SelectItem key={`lsp:${lsp.id}`} value={`lsp:${lsp.id}`}>
                <div className="flex items-center gap-2">
                  <span>{lsp.name}</span>
                  <Badge variant="outline" className="text-xs px-1 py-0">
                    LSP
                  </Badge>
                </div>
              </SelectItem>
            ))}
          </SelectGroup>
        )}
      </SelectContent>
    </Select>
  );
}
