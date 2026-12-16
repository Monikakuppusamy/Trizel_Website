'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit2, Trash2 } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { toast } from '@kit/ui/sonner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { CreateLimitDefinitionDialog } from './create-limit-definition-dialog';
import { fetchWithCsrf } from '~/lib/csrf';

interface LimitDefinition {
  id: string;
  limit_key: string;
  display_name: string;
  description: string;
  unit_name: string;
  account_types: string[];
  icon_name?: string;
  sort_order: number;
  is_active: boolean;
}

export function LimitDefinitionsManager() {
  const queryClient = useQueryClient();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingLimit, setEditingLimit] = useState<LimitDefinition | null>(null);

  const { data: limits = [], isLoading } = useQuery({
    queryKey: ['pricing-limit-definitions'],
    queryFn: async () => {
      const response = await fetchWithCsrf('/api/admin/pricing-limits');
      if (!response.ok) throw new Error('Failed to fetch limit definitions');
      return response.json();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (limitId: string) => {
      const response = await fetchWithCsrf(`/api/admin/pricing-limits/${limitId}`, {
        method: 'DELETE',
      });
      if (!response.ok) throw new Error('Failed to delete limit');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pricing-limit-definitions'] });
      toast.success('Limit definition deleted');
    },
    onError: () => {
      toast.error('Failed to delete limit definition');
    },
  });

  const handleDelete = (limit: LimitDefinition) => {
    if (confirm(`Are you sure you want to delete "${limit.display_name}"?`)) {
      deleteMutation.mutate(limit.id);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Limit Definitions</CardTitle>
              <CardDescription>
                Define the types of limits that can be configured for pricing tiers
              </CardDescription>
            </div>
            <Button onClick={() => setIsCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Add Limit Type
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Display Name</TableHead>
                <TableHead>Key</TableHead>
                <TableHead>Unit</TableHead>
                <TableHead>Applies To</TableHead>
                <TableHead>Sort Order</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center">
                    Loading...
                  </TableCell>
                </TableRow>
              ) : limits.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center">
                    No limit definitions found
                  </TableCell>
                </TableRow>
              ) : (
                limits.map((limit: LimitDefinition) => (
                  <TableRow key={limit.id}>
                    <TableCell className="font-medium">
                      {limit.display_name}
                    </TableCell>
                    <TableCell>
                      <code className="text-sm">{limit.limit_key}</code>
                    </TableCell>
                    <TableCell>{limit.unit_name}</TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        {limit.account_types.map((type) => (
                          <Badge key={type} variant="secondary" className="text-xs">
                            {type}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell>{limit.sort_order}</TableCell>
                    <TableCell>
                      <Badge variant={limit.is_active ? 'default' : 'secondary'}>
                        {limit.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingLimit(limit)}
                        >
                          <Edit2 className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDelete(limit)}
                          disabled={deleteMutation.isPending}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <CreateLimitDefinitionDialog
        isOpen={isCreateOpen || !!editingLimit}
        onClose={() => {
          setIsCreateOpen(false);
          setEditingLimit(null);
        }}
        limitToEdit={(editingLimit ?? undefined) as any}
      />
    </div>
  );
}