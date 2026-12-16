'use client';

import { useState } from 'react';
import { Edit, Trash2 } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';
import { Badge } from '@kit/ui/badge';
import { Skeleton } from '@kit/ui/skeleton';
import { EditCarrierDialog } from './edit-carrier-dialog';
import { DeleteCarrierDialog } from './delete-carrier-dialog';

interface Carrier {
  id: string;
  carrier_code: string;
  carrier_name: string;
  description?: string;
  created_at: string;
  updated_at: string;
}

interface CarriersTableProps {
  carriers: Carrier[];
  currentPage?: number;
  totalPages?: number;
  onPageChange?: (page: number) => void;
  isPending?: boolean;
}

export function CarriersTable({ 
  carriers, 
  isPending = false 
}: CarriersTableProps) {
  const [editingCarrier, setEditingCarrier] = useState<Carrier | null>(null);
  const [deletingCarrier, setDeletingCarrier] = useState<Carrier | null>(null);

  if (isPending) {
    return (
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Carrier Code</TableHead>
              <TableHead>Carrier Name</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Created</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {Array.from({ length: 5 }).map((_, i) => (
              <TableRow key={i}>
                <TableCell><Skeleton className="h-6 w-20" /></TableCell>
                <TableCell><Skeleton className="h-6 w-32" /></TableCell>
                <TableCell><Skeleton className="h-6 w-48" /></TableCell>
                <TableCell><Skeleton className="h-6 w-24" /></TableCell>
                <TableCell><Skeleton className="h-6 w-16 ml-auto" /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  }

  return (
    <>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Carrier Code</TableHead>
              <TableHead>Carrier Name</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Created</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {carriers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                  No carriers found
                </TableCell>
              </TableRow>
            ) : (
              carriers.map((carrier) => (
                <TableRow key={carrier.id}>
                  <TableCell className="font-medium">
                    <Badge variant="outline">{carrier.carrier_code}</Badge>
                  </TableCell>
                  <TableCell>{carrier.carrier_name}</TableCell>
                  <TableCell className="max-w-md truncate">
                    {carrier.description || '-'}
                  </TableCell>
                  <TableCell>{new Date(carrier.created_at).toLocaleDateString()}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingCarrier(carrier)}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeletingCarrier(carrier)}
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
      </div>

      {editingCarrier && (
        <EditCarrierDialog
          carrier={editingCarrier}
          open={!!editingCarrier}
          onOpenChange={(open: boolean) => !open && setEditingCarrier(null)}
        />
      )}
      {deletingCarrier && (
        <DeleteCarrierDialog
          carrier={deletingCarrier}
          open={!!deletingCarrier}
          onOpenChange={(open: boolean) => !open && setDeletingCarrier(null)}
        />
      )}
    </>
  );
}