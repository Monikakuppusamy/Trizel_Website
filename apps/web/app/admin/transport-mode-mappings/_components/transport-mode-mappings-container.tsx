'use client';
import { fetchWithCsrf } from '~/lib/csrf';

import { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit2, Trash2 } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Card } from '@kit/ui/card';
import { Spinner } from '@kit/ui/spinner';
import { Trans } from '@kit/ui/trans';
import { toast } from '@kit/ui/sonner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Badge } from '@kit/ui/badge';
import { If } from '@kit/ui/if';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';

import { CreateEditMappingModal } from './create-edit-mapping-modal';

interface TransportMode {
  id: string;
  mode: string;
  display_name: string;
}

interface ContainerSize {
  id: string;
  size_code: string;
  display_name: string;
}

interface Mapping {
  id: string;
  transport_mode_id: string;
  container_type: string;
  container_sizes: string[];
  requires_size_selection: boolean;
  display_order: number;
  transport_mode: TransportMode;
}

interface MappingsData {
  mappings: Mapping[];
  transportModes: TransportMode[];
  containerSizes: ContainerSize[];
}

export function TransportModeMappingsContainer() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedMapping, setSelectedMapping] = useState<Mapping | null>(null);
  const [selectedTransportMode, setSelectedTransportMode] = useState<string>('');
  const queryClient = useQueryClient();

  // Fetch mappings data
  const { data, isLoading, error } = useQuery<MappingsData>({
    queryKey: ['transport-mode-mappings'],
    queryFn: async () => {
      const response = await fetchWithCsrf('/api/admin/transport-mode-mappings');
      if (!response.ok) {
        throw new Error('Failed to fetch mappings');
      }
      return response.json();
    },
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async (mappingId: string) => {
      const response = await fetchWithCsrf(`/api/admin/transport-mode-mappings?id=${mappingId}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        throw new Error('Failed to delete mapping');
      }
    },
    onSuccess: () => {
      toast.success('Mapping deleted successfully');
      queryClient.invalidateQueries({ queryKey: ['transport-mode-mappings'] });
    },
    onError: () => {
      toast.error('Failed to delete mapping');
    },
  });

  const handleEdit = (mapping: Mapping) => {
    setSelectedMapping(mapping);
    setIsModalOpen(true);
  };

  const handleCreate = () => {
    setSelectedMapping(null);
    setIsModalOpen(true);
  };

  const handleDelete = (mapping: Mapping) => {
    if (window.confirm(`Are you sure you want to delete the ${mapping.container_type} mapping for ${mapping.transport_mode.display_name}?`)) {
      deleteMutation.mutate(mapping.id);
    }
  };

  const handleModalClose = () => {
    setIsModalOpen(false);
    setSelectedMapping(null);
  };

  // Filter mappings based on selected transport mode
  // eslint-disable-next-line react-hooks/preserve-manual-memoization -- Existing memoization pattern is correct
  const filteredMappings = useMemo(() => {
    if (!selectedTransportMode || !data?.mappings) return [];
    return data.mappings
      .filter(mapping => mapping.transport_mode_id === selectedTransportMode)
      .sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
  }, [selectedTransportMode, data?.mappings]);

  // Set initial transport mode when data loads
  useEffect(() => {
    if (data?.transportModes?.length && !selectedTransportMode) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Initial selection on data load
      setSelectedTransportMode(data.transportModes[0]!.id);
    }
  }, [data?.transportModes, selectedTransportMode]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Spinner />
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center text-red-500 p-8">
        <Trans i18nKey="admin:transportModeMappings.errorLoading" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-semibold">
          <Trans i18nKey="admin:transportModeMappings.title" />
        </h2>
        <Button onClick={handleCreate}>
          <Plus className="w-4 h-4 mr-2" />
          <Trans i18nKey="admin:transportModeMappings.addMapping" />
        </Button>
      </div>

      <If condition={!data?.mappings.length}>
        <Card className="p-8 text-center">
          <p className="text-muted-foreground">
            <Trans i18nKey="admin:transportModeMappings.noMappings" />
          </p>
        </Card>
      </If>

      <If condition={!!data?.transportModes?.length}>
        <div className="space-y-6">
          {/* Transport Mode Selector */}
          <div className="flex items-center gap-4">
            <label className="text-sm font-medium">
              <Trans i18nKey="admin:transportModeMappings.selectTransportMode" />
            </label>
            <Select value={selectedTransportMode} onValueChange={setSelectedTransportMode}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Select transport mode" />
              </SelectTrigger>
              <SelectContent>
                {data?.transportModes.map((mode) => (
                  <SelectItem key={mode.id} value={mode.id}>
                    {mode.display_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Mappings Table */}
          <Card className="p-6">
            <If condition={filteredMappings.length === 0}>
              <p className="text-center text-muted-foreground py-8">
                <Trans i18nKey="admin:transportModeMappings.noMappingsForMode" />
              </p>
            </If>
            
            <If condition={filteredMappings.length > 0}>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead><Trans i18nKey="admin:transportModeMappings.containerType" /></TableHead>
                    <TableHead><Trans i18nKey="admin:transportModeMappings.requiresSize" /></TableHead>
                    <TableHead><Trans i18nKey="admin:transportModeMappings.availableSizes" /></TableHead>
                    <TableHead><Trans i18nKey="admin:transportModeMappings.displayOrder" /></TableHead>
                    <TableHead className="text-right"><Trans i18nKey="common:actions" /></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredMappings.map((mapping) => (
                    <TableRow key={mapping.id}>
                      <TableCell className="font-medium">{mapping.container_type}</TableCell>
                      <TableCell>
                        <Badge variant={mapping.requires_size_selection ? 'default' : 'secondary'}>
                          {mapping.requires_size_selection ? 'Yes' : 'No'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <If condition={mapping.container_sizes.length > 0}>
                          <div className="flex flex-wrap gap-1">
                            {mapping.container_sizes.map((sizeId) => {
                              const size = data?.containerSizes.find(s => s.id === sizeId);
                              return size ? (
                                <Badge key={sizeId} variant="outline" className="text-xs">
                                  {size.size_code}
                                </Badge>
                              ) : null;
                            })}
                          </div>
                        </If>
                        <If condition={mapping.container_sizes.length === 0}>
                          <span className="text-muted-foreground text-sm">-</span>
                        </If>
                      </TableCell>
                      <TableCell>{mapping.display_order || '-'}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleEdit(mapping)}
                          >
                            <Edit2 className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDelete(mapping)}
                            disabled={deleteMutation.isPending}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </If>
          </Card>
        </div>
      </If>

      <If condition={isModalOpen && data}>
        <CreateEditMappingModal
          isOpen={isModalOpen}
          onClose={handleModalClose}
          mapping={selectedMapping}
          transportModes={data!.transportModes}
          containerSizes={data!.containerSizes}
        />
      </If>
    </div>
  );
}