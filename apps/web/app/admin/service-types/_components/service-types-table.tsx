'use client';

import { useState, useMemo } from 'react';
import { Edit, Trash2 } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';
import { Badge } from '@kit/ui/badge';
import { Input } from '@kit/ui/input';
// Removed Pagination import due to missing module

import { EditServiceTypeDialog } from './edit-service-type-dialog';
import { DeleteServiceTypeDialog } from './delete-service-type-dialog';

interface ServiceType {
  id: string;
  service_type: string;
  description: string | null;
  created_at: string;
  last_modified: string;
}

interface ServiceTypesTableProps {
  serviceTypes: ServiceType[];
}

export function ServiceTypesTable({ serviceTypes }: ServiceTypesTableProps) {
  const [editingServiceType, setEditingServiceType] = useState<ServiceType | null>(null);
  const [deletingServiceType, setDeletingServiceType] = useState<ServiceType | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const filtered = useMemo(() => serviceTypes.filter(st =>
    st.service_type.toLowerCase().includes(search.toLowerCase()) ||
    (st.description || '').toLowerCase().includes(search.toLowerCase())
  ), [serviceTypes, search]);
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <>
      <div className="flex items-center justify-between mb-4">
        <Input
          placeholder="Search service types..."
          value={search}
          onChange={e => { setSearch(e.target.value); setPage(1); }}
          className="max-w-xs"
        />
        {/* Pagination component is missing, consider implementing or importing it */}
        {/* <Pagination
          page={page}
          pageSize={pageSize}
          total={filtered.length}
          onPageChange={setPage}
        /> */}
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Service Type</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Created</TableHead>
              <TableHead>Last Modified</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paged.map((serviceType) => (
              <TableRow key={serviceType.id}>
                <TableCell className="font-medium">
                  <Badge variant="secondary">{serviceType.service_type}</Badge>
                </TableCell>
                <TableCell>{serviceType.description || '-'}</TableCell>
                <TableCell>
                  {new Date(serviceType.created_at).toLocaleDateString()}
                </TableCell>
                <TableCell>
                  {new Date(serviceType.last_modified).toLocaleDateString()}
                </TableCell>
                <TableCell className="text-right space-x-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditingServiceType(serviceType)}
                  >
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setDeletingServiceType(serviceType)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {editingServiceType && (
        <EditServiceTypeDialog
          serviceType={editingServiceType}
          open={!!editingServiceType}
          onOpenChange={(open: boolean) => !open && setEditingServiceType(null)}
        />
      )}

      {deletingServiceType && (
        <DeleteServiceTypeDialog
          serviceType={deletingServiceType}
          open={!!deletingServiceType}
          onOpenChange={(open: boolean) => !open && setDeletingServiceType(null)}
        />
      )}
    </>
  );
} 