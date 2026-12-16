'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@kit/ui/command';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { ScrollArea } from '@kit/ui/scroll-area';
import { Package, FileText, DollarSign } from 'lucide-react';
import { toast } from '@kit/ui/sonner';

interface TemplateCharge {
  id: string;
  charge_code_id: string | null;
  uom: string;
  currency: string;
  amount: number;
  description: string | null;
  sort_order: number;
  charge_code?: {
    id: string;
    charge_code: number;
    charge_name: string;
    segment: string;
  } | null;
}

interface ChargeTemplate {
  id: string;
  name: string;
  origin_location_code: string | null;
  pol_code: string | null;
  pod_code: string | null;
  destination_location_code: string | null;
  transport_mode: string;
  container_size_id?: string | null;
  container_type_id?: string | null;
  container_size?: { id: string; size_code: string; description: string } | null;
  container_type?: { id: string; container_type: string } | null;
  // Junction table data (Phase 2 multi-select)
  container_types?: Array<{ container_type_id: string; container_type?: { id: string; container_type: string } }>;
  container_sizes?: Array<{ container_size_id: string; container_size?: { id: string; size_code: string; description: string } }>;
  transport_modes?: Array<{ transport_mode: string }>;
  is_active: boolean;
  charge_count?: number;
  usage_count?: number;
  charges?: TemplateCharge[];
}

interface ChargeTemplateSelectorProps {
  accountId: string;
  transportMode?: string;
  containerTypeId?: string;
  containerSizeId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectTemplate: (template: ChargeTemplate) => void;
  onCreateManual: () => void;
}

export function ChargeTemplateSelector({
  accountId,
  transportMode,
  containerTypeId,
  containerSizeId,
  open,
  onOpenChange,
  onSelectTemplate,
  onCreateManual,
}: ChargeTemplateSelectorProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTab, setSelectedTab] = useState<'templates' | 'manual'>('templates');

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ['charge-templates', accountId, transportMode],
    queryFn: async () => {
      const params = new URLSearchParams({
        account_id: accountId,
        active_only: 'true',
      });
      
      if (transportMode) {
        params.append('transport_mode', transportMode);
      }

      const response = await fetch(`/api/charge-templates?${params}`);
      if (!response.ok) {
        throw new Error('Failed to fetch charge templates');
      }
      const result = await response.json();
      return result.data as ChargeTemplate[];
    },
    enabled: open,
  });

  const filteredTemplates = templates.filter(template => {
    const searchLower = searchQuery.toLowerCase();

    // Search in template name and location codes
    const matchesSearch = !searchQuery || (
      (template.name && template.name.toLowerCase().includes(searchLower)) ||
      (template.origin_location_code && template.origin_location_code.toLowerCase().includes(searchLower)) ||
      (template.pol_code && template.pol_code.toLowerCase().includes(searchLower)) ||
      (template.pod_code && template.pod_code.toLowerCase().includes(searchLower)) ||
      (template.destination_location_code && template.destination_location_code.toLowerCase().includes(searchLower))
    );

    // Filter by container type and size using junction tables (Phase 2) with legacy fallback
    const templateContainerTypeIds = template.container_types?.map(ct => ct.container_type_id) || [];
    const templateContainerSizeIds = template.container_sizes?.map(cs => cs.container_size_id) || [];

    const matchesContainer = (
      (!containerTypeId && !containerSizeId) || // No container filters provided
      // Wildcard: empty junction table means matches all
      (templateContainerTypeIds.length === 0 && templateContainerSizeIds.length === 0) ||
      // Check junction tables, falling back to legacy fields
      (
        // Container type matches junction table or legacy field, or no filter
        (!containerTypeId || templateContainerTypeIds.includes(containerTypeId) ||
         (templateContainerTypeIds.length === 0 && template.container_type_id === containerTypeId)) &&
        // Container size matches junction table or legacy field, or no filter
        (!containerSizeId || templateContainerSizeIds.includes(containerSizeId) ||
         (templateContainerSizeIds.length === 0 && template.container_size_id === containerSizeId))
      )
    );

    return matchesSearch && matchesContainer;
  });

  const handleSelectTemplate = (template: ChargeTemplate) => {
    onSelectTemplate(template);
    onOpenChange(false);
    toast.success(`Applied template: ${template.name}`);
  };

  const handleCreateManual = () => {
    onCreateManual();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh]">
        <DialogHeader>
          <DialogTitle>Add Charge</DialogTitle>
          <DialogDescription>
            Select a charge template for quick setup or create a custom charge
          </DialogDescription>
        </DialogHeader>

        <Tabs value={selectedTab} onValueChange={(v) => setSelectedTab(v as 'templates' | 'manual')}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="templates">
              <Package className="mr-2 h-4 w-4" />
              Use Template
            </TabsTrigger>
            <TabsTrigger value="manual">
              <FileText className="mr-2 h-4 w-4" />
              Create Custom
            </TabsTrigger>
          </TabsList>

          <TabsContent value="templates" className="mt-4">
            <Command>
              <CommandInput
                placeholder="Search templates..."
                value={searchQuery}
                onValueChange={setSearchQuery}
              />
              <CommandList>
                <CommandEmpty>
                  {isLoading ? 'Loading templates...' : 'No templates found.'}
                </CommandEmpty>
                <CommandGroup heading="Available Templates">
                  <ScrollArea className="h-[400px]">
                    {filteredTemplates.map((template) => {
                      // Build location display string
                      const locations = [
                        template.origin_location_code && `O: ${template.origin_location_code}`,
                        template.pol_code && `POL: ${template.pol_code}`,
                        template.pod_code && `POD: ${template.pod_code}`,
                        template.destination_location_code && `D: ${template.destination_location_code}`,
                      ].filter(Boolean).join(' → ');

                      // Calculate total amount from charges
                      const chargeCount = template.charges?.length || template.charge_count || 0;
                      const totalAmount = template.charges?.reduce((sum, c) => sum + Number(c.amount), 0) || 0;
                      const primaryCurrency = template.charges?.[0]?.currency || 'USD';

                      return (
                        <CommandItem
                          key={template.id}
                          onSelect={() => handleSelectTemplate(template)}
                          className="flex flex-col items-start gap-2 p-4 cursor-pointer"
                        >
                          <div className="flex items-center justify-between w-full">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium">
                                {template.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge variant="secondary">
                                {chargeCount} charge{chargeCount !== 1 ? 's' : ''}
                              </Badge>
                              <Badge variant="outline" className="capitalize">
                                {template.transport_mode}
                              </Badge>
                            </div>
                          </div>

                          {locations && (
                            <div className="text-xs text-muted-foreground font-mono">
                              {locations}
                            </div>
                          )}

                          <div className="flex items-center gap-4 text-sm">
                            {chargeCount > 0 && (
                              <div className="flex items-center gap-1">
                                <DollarSign className="h-3 w-3" />
                                <span className="font-mono">
                                  {primaryCurrency} {totalAmount.toFixed(2)}
                                </span>
                              </div>
                            )}
                            {template.container_size?.size_code && (
                              <span className="text-muted-foreground">
                                Container: {template.container_size.size_code}
                                {template.container_type?.container_type && ` - ${template.container_type.container_type}`}
                              </span>
                            )}
                          </div>

                          {(template.usage_count ?? 0) > 0 && (
                            <div className="text-xs text-muted-foreground">
                              Used {template.usage_count} times
                            </div>
                          )}
                        </CommandItem>
                      );
                    })}
                  </ScrollArea>
                </CommandGroup>
              </CommandList>
            </Command>
          </TabsContent>

          <TabsContent value="manual" className="mt-4">
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <FileText className="h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">Create Custom Charge</h3>
              <p className="text-sm text-muted-foreground mb-6">
                Define a custom charge with your specific requirements
              </p>
              <Button onClick={handleCreateManual}>
                Create Custom Charge
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}