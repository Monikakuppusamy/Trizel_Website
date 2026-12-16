'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Edit } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';
import { Badge } from '@kit/ui/badge';
import { Skeleton } from '@kit/ui/skeleton';
import { toast } from '@kit/ui/sonner';
import { formatCurrency } from '~/lib/utils/format';
import { CreateOverageRuleDialog } from './create-overage-rule-dialog';
import { fetchWithCsrf } from '~/lib/csrf';

interface OverageRule {
  id: string;
  resource_type: string;
  pricing_tier_id?: string;
  from_quantity: number;
  to_quantity: number | null;
  price_per_unit: number;
  created_at: string;
}

export function MeteredPricingRules() {
  const queryClient = useQueryClient();
  const [editingRule, setEditingRule] = useState<OverageRule | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const { data: rules, isLoading: isLoadingRules } = useQuery({
    queryKey: ['overage-rules'],
    queryFn: async () => {
      const response = await fetchWithCsrf('/api/admin/overage-rules');
      if (!response.ok) throw new Error('Failed to fetch overage rules');
      return response.json();
    }
  });

  // Fetch available limit definitions
  const { data: limitDefinitions, isLoading: isLoadingLimits } = useQuery({
    queryKey: ['pricing-limit-definitions'],
    queryFn: async () => {
      const response = await fetchWithCsrf('/api/admin/pricing-limits');
      if (!response.ok) throw new Error('Failed to fetch limit definitions');
      return response.json();
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetchWithCsrf(`/api/admin/overage-rules/${id}`, {
        method: 'DELETE',
      });
      if (!response.ok) throw new Error('Failed to delete rule');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['overage-rules'] });
      toast.success('Overage rule deleted successfully');
    },
    onError: (error) => {
      toast.error(`Failed to delete rule: ${error.message}`);
    },
  });

  const isLoading = isLoadingRules || isLoadingLimits;

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Metered Pricing Rules</CardTitle>
          <CardDescription>
            Configure overage pricing for resources that exceed plan limits
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  const groupedRules = rules?.reduce((acc: Record<string, OverageRule[]>, rule: OverageRule) => {
    if (!acc[rule.resource_type]) {
      acc[rule.resource_type] = [];
    }
    acc[rule.resource_type]!.push(rule);
    return acc;
  }, {} as Record<string, OverageRule[]>);

  // Get resource types from limit definitions
  const resourceTypes = (limitDefinitions as any[])?.map((def: any) => ({
    key: def.limit_key,
    displayName: def.display_name,
    description: def.description,
    unitName: def.unit_name,
  })) || [];

  return (
    <>
      <Card>
        <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>Metered Pricing Rules</CardTitle>
            <CardDescription>
              Configure overage pricing for resources that exceed plan limits
            </CardDescription>
          </div>
          <Button onClick={() => setIsCreateOpen(true)} size="sm">
            <Plus className="mr-2 h-4 w-4" />
            Add Rule
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-6">
          {resourceTypes.map((resourceType: any) => {
            const resourceRules = groupedRules?.[resourceType.key] || [];
            
            return (
              <div key={resourceType.key} className="space-y-2">
                <div>
                  <h3 className="font-medium">
                    {resourceType.displayName} Overage Pricing
                  </h3>
                  {resourceType.description && (
                    <p className="text-sm text-muted-foreground">{resourceType.description}</p>
                  )}
                </div>
                
                {resourceRules.length === 0 ? (
                  <div className="text-sm text-muted-foreground p-4 border rounded-lg">
                    No overage rules configured for {resourceType.displayName.toLowerCase()}
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Quantity Range</TableHead>
                        <TableHead>Price per {resourceType.unitName}</TableHead>
                        <TableHead>Pricing Tier</TableHead>
                        <TableHead className="w-[100px]">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {resourceRules
                        .sort((a: OverageRule, b: OverageRule) => a.from_quantity - b.from_quantity)
                        .map((rule: OverageRule) => (
                          <TableRow key={rule.id}>
                            <TableCell>
                              {rule.from_quantity.toLocaleString()}
                              {rule.to_quantity ? ` - ${rule.to_quantity.toLocaleString()}` : '+'}
                            </TableCell>
                            <TableCell>{formatCurrency(rule.price_per_unit)}</TableCell>
                            <TableCell>
                              {rule.pricing_tier_id ? (
                                <Badge variant="outline">Tier Specific</Badge>
                              ) : (
                                <Badge variant="secondary">All Tiers</Badge>
                              )}
                            </TableCell>
                            <TableCell>
                              <div className="flex gap-2">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => setEditingRule(rule)}
                                >
                                  <Edit className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => deleteMutation.mutate(rule.id)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                    </TableBody>
                  </Table>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-6 p-4 bg-muted rounded-lg">
          <h4 className="font-medium mb-2">How Overage Pricing Works</h4>
          <ul className="text-sm text-muted-foreground space-y-1">
            <li>• When a customer exceeds their plan limits, overage charges apply</li>
            <li>• Pricing tiers are based on total usage, not just the overage amount</li>
            <li>• Lower price per unit for higher volumes encourages growth</li>
            <li>• Charges are calculated and billed at the end of each billing cycle</li>
          </ul>
        </div>
      </CardContent>
      </Card>

      <CreateOverageRuleDialog
        open={isCreateOpen || !!editingRule}
        onOpenChange={(open) => {
          if (!open) {
            setIsCreateOpen(false);
            setEditingRule(null);
          }
        }}
        editingRule={editingRule}
      />
    </>
  );
}