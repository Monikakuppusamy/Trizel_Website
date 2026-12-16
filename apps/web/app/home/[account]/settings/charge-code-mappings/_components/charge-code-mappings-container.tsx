'use client';

import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

import { Button } from '@kit/ui/button';
import { DataTable } from '@kit/ui/data-table';
import { useTeamAccountWorkspace } from '@kit/team-accounts/hooks/use-team-account-workspace';

import { fetchWithCsrf } from '~/lib/csrf';
import { CreateEditMappingModal } from './create-edit-mapping-modal';

function useChargeCodeMappings(accountId: string) {
  const queryKey = useMemo(() => ['charge-code-mappings', accountId], [accountId]);

  const { data, isLoading, error } = useQuery({
    queryKey: queryKey,
    queryFn: async () => {
      const response = await fetchWithCsrf(`/api/vendor/charge-code-mappings?account_id=${accountId}`);
      if (!response.ok) {
        throw new Error('Failed to fetch charge code mappings');
      }
      return response.json();
    },
  });

  return { data, isLoading, error };
}

interface ChargeCodeMapping {
  id: string;
  vendor_charge_code: string;
  trizel_charge_code: {
    id: string;
    charge_code: string;
    description: string;
  };
}

export function ChargeCodeMappingsContainer() {
  const { account } = useTeamAccountWorkspace();
  const { data, isLoading, error } = useChargeCodeMappings(account.id);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedMapping, setSelectedMapping] = useState<ChargeCodeMapping | null>(null);

  const queryClient = useQueryClient();

  // eslint-disable-next-line react-hooks/preserve-manual-memoization -- Existing memoization pattern
  const columns = useMemo(() => [
    {
      header: 'Vendor Charge Code',
      accessorKey: 'vendor_charge_code',
    },
    {
      header: 'Trizel Charge Code',
      accessorKey: 'trizel_charge_code.charge_code',
    },
    {
        header: 'Trizel Charge Description',
        accessorKey: 'trizel_charge_code.description',
    },
    {
        id: 'actions',
        cell: ({ row }: { row: any }) => {
            const mapping = row.original;
            return (
                <div className="flex space-x-2">
                    <Button variant="outline" size="sm" onClick={() => {
                        setSelectedMapping(mapping);
                        setIsModalOpen(true);
                    }}>Edit</Button>
                    <Button variant="destructive" size="sm" onClick={() => handleDelete(mapping.id)}>Delete</Button>
                </div>
            )
        }
    }
  ], []);

  const deleteMutation = useMutation({
    mutationFn: async (mappingId: string) => {
      const response = await fetchWithCsrf(`/api/vendor/charge-code-mappings?mapping_id=${mappingId}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        throw new Error('Failed to delete mapping');
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['charge-code-mappings', account.id] });
    },
  });

  const handleDelete = (mappingId: string) => {
    if (window.confirm('Are you sure you want to delete this mapping?')) {
      deleteMutation.mutate(mappingId);
    }
  };

  if (isLoading) {
    return <div>Loading...</div>;
  }

  if (error) {
    return <div>Error fetching data</div>;
  }

  return (
    <>
        <div className="flex justify-end mb-4">
            <Button onClick={() => {
                setSelectedMapping(null);
                setIsModalOpen(true);
            }}>Add New Mapping</Button>
        </div>
        <DataTable 
          columns={columns}
          data={data || []}
        />
        <CreateEditMappingModal 
            isOpen={isModalOpen}
            setIsOpen={setIsModalOpen}
            mapping={selectedMapping}
            accountId={account.id}
        />
    </>
  );
}