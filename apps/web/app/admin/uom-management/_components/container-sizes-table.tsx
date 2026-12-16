'use client';

import { useState } from 'react';
import { MoreHorizontal, Edit, Trash2 } from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

import { EditContainerSizeDialog } from './edit-container-size-dialog';
import { DeleteContainerSizeDialog } from './delete-container-size-dialog';

import type { ContainerSize } from '../_lib/uom-actions';

interface ContainerSizesTableProps {
  containerSizes: ContainerSize[];
}

export function ContainerSizesTable({ containerSizes }: ContainerSizesTableProps) {
  const [editingContainerSize, setEditingContainerSize] = useState<ContainerSize | null>(null);
  const [deletingContainerSize, setDeletingContainerSize] = useState<ContainerSize | null>(null);

  const formatDimensions = (length: number | null, width: number | null, height: number | null) => {
    const parts = [];
    if (length) parts.push(`${length}ft`);
    if (width) parts.push(`${width}ft`);
    if (height) parts.push(`${height}ft`);
    return parts.length > 0 ? parts.join(' × ') : 'N/A';
  };

  return (
    <>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Size Code</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Dimensions (L×W×H)</TableHead>
              <TableHead>TEU Factor</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-[50px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {containerSizes.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                  No container sizes found. Create your first container size to get started.
                </TableCell>
              </TableRow>
            ) : (
              containerSizes.map((containerSize) => (
                <TableRow key={containerSize.id}>
                  <TableCell className="font-medium">
                    {containerSize.size_code}
                  </TableCell>
                  <TableCell>{containerSize.description}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {formatDimensions(containerSize.length_feet, containerSize.width_feet, containerSize.height_feet)}
                  </TableCell>
                  <TableCell>
                    {containerSize.teu_factor ? `${containerSize.teu_factor} TEU` : 'N/A'}
                  </TableCell>
                  <TableCell>
                    <Badge variant={containerSize.is_active ? 'default' : 'secondary'}>
                      {containerSize.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Open menu</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuLabel>Actions</DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => setEditingContainerSize(containerSize)}
                        >
                          <Edit className="mr-2 h-4 w-4" />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => setDeletingContainerSize(containerSize)}
                          className="text-destructive focus:text-destructive"
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {editingContainerSize && (
        <EditContainerSizeDialog
          containerSize={editingContainerSize}
          open={!!editingContainerSize}
          onOpenChange={(open) => !open && setEditingContainerSize(null)}
        />
      )}

      {deletingContainerSize && (
        <DeleteContainerSizeDialog
          containerSize={deletingContainerSize}
          open={!!deletingContainerSize}
          onOpenChange={(open) => !open && setDeletingContainerSize(null)}
        />
      )}
    </>
  );
}