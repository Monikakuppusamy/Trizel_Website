'use client';

import { useState, useTransition } from 'react';

import { AlertCircle, Check, GitMerge, X } from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

import {
  approveCarrierAction,
  rejectCarrierAction,
  mergeCarrierAction,
} from '../_lib/pending-carriers-actions';
import type {
  PendingCarrier,
  ActiveCarrierOption,
} from '../_lib/pending-carriers-actions';

interface PendingCarriersReviewProps {
  pendingCarriers: PendingCarrier[];
  activeCarriers: ActiveCarrierOption[];
}

export function PendingCarriersReview({
  pendingCarriers,
  activeCarriers,
}: PendingCarriersReviewProps) {
  const [isPending, startTransition] = useTransition();
  const [actioningId, setActioningId] = useState<string | null>(null);

  // Reject dialog state
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [carrierToReject, setCarrierToReject] = useState<PendingCarrier | null>(
    null,
  );

  // Merge dialog state
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false);
  const [carrierToMerge, setCarrierToMerge] = useState<PendingCarrier | null>(
    null,
  );
  const [selectedTargetCarrierId, setSelectedTargetCarrierId] = useState('');

  const handleApprove = (carrier: PendingCarrier) => {
    setActioningId(carrier.id);

    startTransition(async () => {
      try {
        await approveCarrierAction(carrier.id);

        toast.success(
          `Carrier "${carrier.carrier_name}" approved successfully.`,
        );
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to approve carrier',
        );
      } finally {
        setActioningId(null);
      }
    });
  };

  const handleRejectConfirm = () => {
    if (!carrierToReject) return;

    setActioningId(carrierToReject.id);

    startTransition(async () => {
      try {
        await rejectCarrierAction(carrierToReject.id);

        toast.success(
          `Carrier "${carrierToReject.carrier_name}" rejected.`,
        );
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to reject carrier',
        );
      } finally {
        setActioningId(null);
        setRejectDialogOpen(false);
        setCarrierToReject(null);
      }
    });
  };

  const handleMergeConfirm = () => {
    if (!carrierToMerge || !selectedTargetCarrierId) return;

    setActioningId(carrierToMerge.id);

    startTransition(async () => {
      try {
        await mergeCarrierAction(carrierToMerge.id, selectedTargetCarrierId);

        const targetCarrier = activeCarriers.find(
          (c) => c.id === selectedTargetCarrierId,
        );

        toast.success(
          `Carrier "${carrierToMerge.carrier_name}" mapped to "${targetCarrier?.carrier_name ?? 'existing carrier'}".`,
        );
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to merge carrier',
        );
      } finally {
        setActioningId(null);
        setMergeDialogOpen(false);
        setCarrierToMerge(null);
        setSelectedTargetCarrierId('');
      }
    });
  };

  if (pendingCarriers.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-12">
          <Check className="h-12 w-12 text-muted-foreground mb-4" />
          <p className="text-muted-foreground text-lg">
            No carriers pending review
          </p>
          <p className="text-muted-foreground text-sm mt-1">
            All carrier submissions have been processed.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 text-orange-500" />
            Pending Carrier Review
            <Badge variant="secondary" data-test="pending-carriers-count">
              {pendingCarriers.length}
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table data-test="pending-carriers-table">
            <TableHeader>
              <TableRow>
                <TableHead>Carrier Code</TableHead>
                <TableHead>Carrier Name</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Submitted By</TableHead>
                <TableHead>Created At</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pendingCarriers.map((carrier) => {
                const isActioning = actioningId === carrier.id && isPending;

                return (
                  <TableRow key={carrier.id} data-test={`pending-carrier-row-${carrier.id}`}>
                    <TableCell className="font-mono font-medium">
                      {carrier.carrier_code}
                    </TableCell>
                    <TableCell>{carrier.carrier_name}</TableCell>
                    <TableCell className="max-w-[200px] truncate text-muted-foreground">
                      {carrier.description || '-'}
                    </TableCell>
                    <TableCell>
                      {carrier.submitted_by_account_name ? (
                        <Badge variant="outline">
                          {carrier.submitted_by_account_name}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {new Date(carrier.created_at).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-green-600 hover:bg-green-50 hover:text-green-700"
                          onClick={() => handleApprove(carrier)}
                          disabled={isActioning}
                          data-test={`approve-carrier-${carrier.id}`}
                        >
                          {isActioning ? (
                            <Spinner className="h-4 w-4" />
                          ) : (
                            <Check className="h-4 w-4 mr-1" />
                          )}
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-red-600 hover:bg-red-50 hover:text-red-700"
                          onClick={() => {
                            setCarrierToReject(carrier);
                            setRejectDialogOpen(true);
                          }}
                          disabled={isActioning}
                          data-test={`reject-carrier-${carrier.id}`}
                        >
                          <X className="h-4 w-4 mr-1" />
                          Reject
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-blue-600 hover:bg-blue-50 hover:text-blue-700"
                          onClick={() => {
                            setCarrierToMerge(carrier);
                            setSelectedTargetCarrierId('');
                            setMergeDialogOpen(true);
                          }}
                          disabled={isActioning}
                          data-test={`merge-carrier-${carrier.id}`}
                        >
                          <GitMerge className="h-4 w-4 mr-1" />
                          Map to Existing
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Reject Confirmation Dialog */}
      <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <DialogContent data-test="reject-carrier-dialog">
          <DialogHeader>
            <DialogTitle>Reject Carrier</DialogTitle>
            <DialogDescription>
              Are you sure you want to reject{' '}
              <strong>{carrierToReject?.carrier_name}</strong> (
              {carrierToReject?.carrier_code})? This carrier will be marked as
              rejected and will not be available for use.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setRejectDialogOpen(false);
                setCarrierToReject(null);
              }}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleRejectConfirm}
              disabled={isPending}
              data-test="confirm-reject-carrier"
            >
              {isPending ? (
                <Spinner className="h-4 w-4 mr-2" />
              ) : (
                <X className="h-4 w-4 mr-1" />
              )}
              Reject Carrier
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Merge Dialog */}
      <Dialog open={mergeDialogOpen} onOpenChange={setMergeDialogOpen}>
        <DialogContent className="max-w-lg" data-test="merge-carrier-dialog">
          <DialogHeader>
            <DialogTitle>Map to Existing Carrier</DialogTitle>
            <DialogDescription>
              Map{' '}
              <strong>
                {carrierToMerge?.carrier_name} ({carrierToMerge?.carrier_code})
              </strong>{' '}
              to an existing active carrier. All references to this pending
              carrier will be updated to point to the selected carrier.
            </DialogDescription>
          </DialogHeader>

          <div className="py-4">
            <label className="text-sm font-medium mb-2 block">
              Select target carrier
            </label>
            <Select
              value={selectedTargetCarrierId}
              onValueChange={setSelectedTargetCarrierId}
            >
              <SelectTrigger data-test="merge-target-select">
                <SelectValue placeholder="Choose an active carrier..." />
              </SelectTrigger>
              <SelectContent>
                {activeCarriers.map((carrier) => (
                  <SelectItem
                    key={carrier.id}
                    value={carrier.id}
                    data-test={`merge-target-option-${carrier.id}`}
                  >
                    {carrier.carrier_name} ({carrier.carrier_code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setMergeDialogOpen(false);
                setCarrierToMerge(null);
                setSelectedTargetCarrierId('');
              }}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              onClick={handleMergeConfirm}
              disabled={isPending || !selectedTargetCarrierId}
              data-test="confirm-merge-carrier"
            >
              {isPending ? (
                <Spinner className="h-4 w-4 mr-2" />
              ) : (
                <GitMerge className="h-4 w-4 mr-1" />
              )}
              Map Carrier
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
