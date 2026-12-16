'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp, Package, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { cn } from '@kit/ui/cn';
import type { ContainerItem } from '../_lib/server/shipment-detail-queries';
import { AddContainerDialog } from './add-container-dialog';
import { RenameContainerDialog } from './rename-container-dialog';
import { DeleteContainerDialog } from './delete-container-dialog';

interface ContainerSectionProps {
  containers: ContainerItem[];
  accountId: string;
  shipmentId: string;
  // Managing parties may add or rename a container.
  canEdit?: boolean;
  // Removing a container is admin/owner only (mirrors the delete RLS).
  canDelete?: boolean;
}

/**
 * ContainerSection — collapsible list of shipment containers.
 *
 * Uploads are add-only, so this is where a wrongly-entered container is
 * corrected: managing parties can rename, admins/owners can remove.
 */
export function ContainerSection({
  containers,
  accountId,
  shipmentId,
  canEdit = false,
  canDelete = false,
}: ContainerSectionProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ContainerItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ContainerItem | null>(null);

  const count = containers.length;
  const showActions = canEdit || canDelete;

  return (
    <div data-test="container-section" className="border-t pt-4">
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setIsOpen((prev) => !prev)}
          className="text-muted-foreground hover:text-foreground flex items-center gap-1.5 px-0 text-sm font-medium"
          aria-expanded={isOpen}
        >
          {isOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0" />
          )}
          Containers ({count})
        </Button>

        {canEdit && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7"
            onClick={() => setAddOpen(true)}
            data-test="container-add-btn"
          >
            <Plus className="mr-1 h-3.5 w-3.5" />
            Add container
          </Button>
        )}
      </div>

      <div
        className={cn(
          'overflow-hidden transition-all duration-200',
          isOpen ? 'mt-3 max-h-screen opacity-100' : 'max-h-0 opacity-0',
        )}
      >
        {count === 0 ? (
          <div className="text-muted-foreground flex items-center gap-2 py-2 text-sm">
            <Package className="h-4 w-4" />
            <span>No containers added yet.</span>
          </div>
        ) : (
          <ul className="space-y-2">
            {containers.map((container) => (
              <li
                key={container.id}
                className="bg-muted/40 flex flex-wrap items-center gap-3 rounded-md px-3 py-2"
                data-test="container-row"
              >
                {/* Container number */}
                <span className="min-w-[8rem] font-mono text-sm font-semibold">
                  {container.container_number}
                </span>

                {/* Type badge */}
                {container.container_type && (
                  <Badge variant="outline" className="text-xs">
                    {container.container_type}
                  </Badge>
                )}

                {/* Seal number */}
                {container.seal_number && (
                  <span className="text-muted-foreground text-xs">
                    Seal: {container.seal_number}
                  </span>
                )}

                {/* Correction actions */}
                {showActions && (
                  <div className="ml-auto flex items-center gap-1">
                    {canEdit && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground hover:text-foreground h-7 px-2"
                        onClick={() => setRenameTarget(container)}
                        data-test="container-rename-btn"
                        aria-label={`Edit container ${container.container_number}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground hover:text-destructive h-7 px-2"
                        onClick={() => setDeleteTarget(container)}
                        data-test="container-delete-btn"
                        aria-label={`Remove container ${container.container_number}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {addOpen && (
        <AddContainerDialog
          accountId={accountId}
          shipmentId={shipmentId}
          onClose={() => setAddOpen(false)}
        />
      )}

      {renameTarget && (
        <RenameContainerDialog
          accountId={accountId}
          container={renameTarget}
          onClose={() => setRenameTarget(null)}
        />
      )}

      {deleteTarget && (
        <DeleteContainerDialog
          accountId={accountId}
          container={deleteTarget}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
