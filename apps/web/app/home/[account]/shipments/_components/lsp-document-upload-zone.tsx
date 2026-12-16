'use client';

import { useState, useTransition, useEffect } from 'react';
import { FileUp, Upload } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Card, CardContent } from '@kit/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { toast } from '@kit/ui/sonner';

import { UploadDocumentModal } from '../[shipmentId]/_components/upload-document-modal';
import {
  fetchLspContainersAction,
  fetchLspHblsAction,
} from '../_lib/server/lsp-entity-queries';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

interface LspDocumentUploadZoneProps {
  accountId: string;
  accountSlug: string;
}

interface EntityOption {
  id: string;
  label: string;
}

// ----------------------------------------------------------------
// LspDocumentUploadZone
// ----------------------------------------------------------------

/**
 * LspDocumentUploadZone — dashed-border card for LSP users to upload documents
 * directly to a specific HBL or container from the shipment dashboard.
 *
 * Features:
 * - Two-step entity selector: select HBL first, then optionally a container
 * - HBL list fetched on mount; container list fetched when an HBL is selected
 * - Upload Document button opens UploadDocumentModal with correct entityId/entityType
 * - Success toast shown after upload; stays on dashboard (no navigation)
 */
export function LspDocumentUploadZone({
  accountId,
  accountSlug: _accountSlug,
}: LspDocumentUploadZoneProps) {
  // Entity lists
  const [hbls, setHbls] = useState<EntityOption[]>([]);
  const [containers, setContainers] = useState<EntityOption[]>([]);

  // Selections
  const [selectedHblId, setSelectedHblId] = useState<string | null>(null);
  const [selectedContainerId, setSelectedContainerId] = useState<string | null>(null);

  // Modal state
  const [uploadModalOpen, setUploadModalOpen] = useState(false);

  // Loading states
  const [isLoadingHbls, startHblTransition] = useTransition();
  const [isLoadingContainers, startContainerTransition] = useTransition();

  // ----------------------------------------------------------------
  // Fetch HBLs on mount
  // ----------------------------------------------------------------
  useEffect(() => {
    startHblTransition(async () => {
      try {
        const result = await fetchLspHblsAction({ accountId });
        setHbls(result);
      } catch {
        // Non-fatal: show empty state
        setHbls([]);
      }
    });
  }, [accountId]);

  // ----------------------------------------------------------------
  // HBL selection handler
  // ----------------------------------------------------------------
  function handleHblChange(value: string) {
    setSelectedHblId(value);
    setSelectedContainerId(null);
    setContainers([]);

    startContainerTransition(async () => {
      try {
        const result = await fetchLspContainersAction({
          accountId,
          shipmentId: value,
        });
        setContainers(result);
      } catch {
        // Non-fatal: container dropdown stays disabled/empty
        setContainers([]);
      }
    });
  }

  // ----------------------------------------------------------------
  // Container selection handler
  // ----------------------------------------------------------------
  function handleContainerChange(value: string) {
    setSelectedContainerId(value);
  }

  // ----------------------------------------------------------------
  // Upload success handler
  // ----------------------------------------------------------------
  function handleUploadSuccess() {
    toast.success('Document uploaded successfully');
  }

  // ----------------------------------------------------------------
  // Derived state
  // ----------------------------------------------------------------
  const entityId = selectedContainerId ?? selectedHblId;
  const entityType: 'hbl' | 'container' = selectedContainerId ? 'container' : 'hbl';
  const canUpload = entityId !== null;
  const showContainerDropdown =
    selectedHblId !== null && (isLoadingContainers || containers.length > 0);

  // ----------------------------------------------------------------
  // Render
  // ----------------------------------------------------------------
  return (
    <>
      <Card
        className="border-muted-foreground/20 border-2 border-dashed"
        data-test="lsp-document-upload-zone"
      >
        <CardContent className="flex flex-col gap-3 pt-4">
          {/* Header */}
          <div className="flex items-start gap-3">
            <FileUp className="text-muted-foreground mt-0.5 h-5 w-5 shrink-0" />
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium">Upload Shipment Document</p>
              <p className="text-muted-foreground text-xs">
                Select HBL and optionally a container, then upload
              </p>
            </div>
          </div>

          {/* HBL dropdown */}
          <Select
            value={selectedHblId ?? ''}
            onValueChange={handleHblChange}
            disabled={isLoadingHbls}
          >
            <SelectTrigger data-test="hbl-select">
              <SelectValue placeholder={isLoadingHbls ? 'Loading...' : 'Select HBL...'} />
            </SelectTrigger>
            <SelectContent>
              {hbls.map((hbl) => (
                <SelectItem key={hbl.id} value={hbl.id}>
                  {hbl.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Container dropdown — only visible when HBL selected and containers exist or loading */}
          {showContainerDropdown && (
            <Select
              value={selectedContainerId ?? ''}
              onValueChange={handleContainerChange}
              disabled={isLoadingContainers || containers.length === 0}
            >
              <SelectTrigger data-test="container-select">
                <SelectValue
                  placeholder={
                    isLoadingContainers ? 'Loading containers...' : 'Select container (optional)...'
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {containers.map((container) => (
                  <SelectItem key={container.id} value={container.id}>
                    {container.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* Upload Document button */}
          <Button
            variant="outline"
            size="sm"
            disabled={!canUpload}
            onClick={() => setUploadModalOpen(true)}
            data-test="upload-document-btn"
          >
            <Upload className="mr-2 h-4 w-4" />
            Upload Document
          </Button>

          {/* Empty state */}
          {!isLoadingHbls && hbls.length === 0 && (
            <p className="text-muted-foreground text-xs">
              No shipments assigned to this account.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Upload modal — rendered outside the card to avoid nesting issues */}
      {canUpload && (
        <UploadDocumentModal
          open={uploadModalOpen}
          onOpenChange={setUploadModalOpen}
          accountId={accountId}
          entityId={entityId!}
          entityType={entityType}
          onUploadSuccess={handleUploadSuccess}
        />
      )}
    </>
  );
}
