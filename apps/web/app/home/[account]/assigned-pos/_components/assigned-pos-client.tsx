'use client';

import { useState, useTransition } from 'react';

import { useRouter } from 'next/navigation';
import { Clock, Inbox, Package, Ship } from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { If } from '@kit/ui/if';
import { Spinner } from '@kit/ui/spinner';
import { Textarea } from '@kit/ui/textarea';
import { toast } from '@kit/ui/sonner';

import { PoAssignmentStatusBadge } from '../../purchase-orders/_components/po-assignment-status-badge';
import {
  acceptPoAssignmentAction,
  declinePoAssignmentAction,
  getAssignedPoDetailAction,
} from '../_lib/server/assigned-po-actions';
import type {
  AssignedPoDetail,
  AssignedPoListItem,
} from '../_lib/server/assigned-po-queries';

interface AssignedPosClientProps {
  items: AssignedPoListItem[];
  accountId: string;
}

function formatMoney(amount: number | null, currency: string | null) {
  if (amount == null) return '—';
  const value = amount.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency ? `${currency} ${value}` : value;
}

export function AssignedPosClient({ items, accountId }: AssignedPosClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);

  // Detail dialog
  const [detail, setDetail] = useState<AssignedPoDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Decline dialog
  const [declineFor, setDeclineFor] = useState<AssignedPoListItem | null>(null);
  const [declineReason, setDeclineReason] = useState('');

  const openDetail = (assignmentId: string) => {
    setDetail(null);
    setDetailLoading(true);
    startTransition(async () => {
      const result = await getAssignedPoDetailAction({ accountId, assignmentId });
      setDetailLoading(false);
      if (result.success) setDetail(result.data);
      else toast.error(result.error ?? 'Failed to load details');
    });
  };

  const handleAccept = (item: AssignedPoListItem) => {
    setBusyId(item.assignment_id);
    startTransition(async () => {
      const result = await acceptPoAssignmentAction({
        accountId,
        assignmentId: item.assignment_id,
      });
      setBusyId(null);
      if (result.success) {
        toast.success(
          result.data?.createdShipment
            ? `Accepted ${item.po_number}. A draft shipment was created.`
            : `Accepted ${item.po_number}.`,
        );
        router.refresh();
      } else {
        toast.error(result.error ?? 'Failed to accept assignment');
      }
    });
  };

  const handleDecline = () => {
    if (!declineFor) return;
    const item = declineFor;
    setBusyId(item.assignment_id);
    startTransition(async () => {
      const result = await declinePoAssignmentAction({
        accountId,
        assignmentId: item.assignment_id,
        reason: declineReason || undefined,
      });
      setBusyId(null);
      setDeclineFor(null);
      setDeclineReason('');
      if (result.success) {
        toast.success(`Declined ${item.po_number}.`);
        router.refresh();
      } else {
        toast.error(result.error ?? 'Failed to decline assignment');
      }
    });
  };

  if (items.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <Inbox className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-medium">No assigned purchase orders</p>
          <p className="mt-1 text-sm text-muted-foreground">
            When a customer assigns a purchase order to you, it will appear here.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <div className="grid gap-4">
        {items.map((item) => {
          const isBusy = busyId === item.assignment_id && isPending;
          const isPendingStatus = item.status === 'pending';
          return (
            <Card key={item.assignment_id} data-test="assigned-po-card">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Package className="h-4 w-4 text-muted-foreground" />
                    {item.po_number}
                  </CardTitle>
                  <PoAssignmentStatusBadge status={item.status} />
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-muted-foreground">Customer</p>
                    <p className="truncate">{item.shipper_name ?? '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Destination</p>
                    <p className="truncate">
                      {item.store_name ?? item.country ?? '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Transit</p>
                    <p className="flex items-center gap-1">
                      <If condition={item.transit_time_days != null} fallback={<>—</>}>
                        <Clock className="h-3 w-3" />
                        {item.transit_time_days} days
                      </If>
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Total charges</p>
                    <p className="font-medium">
                      {formatMoney(item.total_charge, item.currency)}
                    </p>
                  </div>
                </div>

                <If condition={Boolean(item.lane_label)}>
                  <div className="flex items-center gap-2 text-sm">
                    <Ship className="h-3 w-3 text-muted-foreground" />
                    <span>{item.lane_label}</span>
                    <If condition={Boolean(item.carrier_name)}>
                      <Badge variant="outline">{item.carrier_name}</Badge>
                    </If>
                  </div>
                </If>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => openDetail(item.assignment_id)}
                    data-test="view-assigned-po-detail"
                  >
                    View details
                  </Button>
                  <If condition={isPendingStatus}>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isPending}
                      onClick={() => setDeclineFor(item)}
                      data-test="decline-assigned-po"
                    >
                      Decline
                    </Button>
                    <Button
                      size="sm"
                      disabled={isPending}
                      onClick={() => handleAccept(item)}
                      data-test="accept-assigned-po"
                    >
                      <If condition={isBusy}>
                        <Spinner className="mr-2 h-4 w-4" />
                      </If>
                      Accept
                    </Button>
                  </If>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Detail dialog */}
      <Dialog
        open={detailLoading || detail !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDetail(null);
            setDetailLoading(false);
          }
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          {/* DialogTitle must always render (Radix a11y requirement) */}
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {detail ? (
                <>
                  {detail.po_number}
                  <PoAssignmentStatusBadge status={detail.status} />
                </>
              ) : (
                'Loading…'
              )}
            </DialogTitle>
            <DialogDescription>
              {detail
                ? `Assigned by ${detail.shipper_name ?? 'customer'} · ${detail.store_name ?? detail.country ?? ''}`
                : 'Loading purchase order details'}
            </DialogDescription>
          </DialogHeader>

          <If condition={detailLoading}>
            <div className="flex items-center justify-center py-10">
              <Spinner className="h-6 w-6" />
            </div>
          </If>
          <If condition={detail !== null}>
            {detail && (
              <>
                <div className="flex flex-col gap-4 text-sm">
                  {/* Lane */}
                  <div className="rounded-lg border p-3">
                    <p className="mb-1 text-xs font-medium text-muted-foreground">
                      Lane
                    </p>
                    <p>{detail.lane_label ?? 'Not specified'}</p>
                    <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
                      <If condition={Boolean(detail.carrier_name)}>
                        <Badge variant="outline">{detail.carrier_name}</Badge>
                      </If>
                      <If condition={Boolean(detail.transport_mode)}>
                        <Badge variant="outline">{detail.transport_mode}</Badge>
                      </If>
                      <If condition={Boolean(detail.container_size)}>
                        <Badge variant="outline">{detail.container_size}</Badge>
                      </If>
                      <If condition={detail.transit_time_days != null}>
                        <Badge variant="outline">
                          {detail.transit_time_days} days
                        </Badge>
                      </If>
                    </div>
                  </div>

                  {/* Charges */}
                  <If condition={detail.charges.length > 0}>
                    <div>
                      <p className="mb-1 text-xs font-medium text-muted-foreground">
                        Charges
                      </p>
                      <table className="w-full text-xs">
                        <tbody>
                          {detail.charges.map((c, i) => (
                            <tr key={i} className="border-b last:border-0">
                              <td className="py-1 pr-2">{c.name}</td>
                              <td className="py-1 pr-2 text-muted-foreground">
                                {c.segment ?? ''}
                              </td>
                              <td className="py-1 text-right">
                                {formatMoney(c.amount, c.currency ?? detail.currency)}
                              </td>
                            </tr>
                          ))}
                          <tr className="font-medium">
                            <td className="py-1 pr-2" colSpan={2}>
                              Total
                            </td>
                            <td className="py-1 text-right">
                              {formatMoney(detail.total_charge, detail.currency)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </If>

                  {/* Line items */}
                  <If condition={detail.line_items.length > 0}>
                    <div>
                      <p className="mb-1 text-xs font-medium text-muted-foreground">
                        Cargo ({detail.line_items.length} line items)
                      </p>
                      <div className="max-h-48 overflow-y-auto rounded-lg border">
                        <table className="w-full text-xs">
                          <tbody>
                            {detail.line_items.map((li) => (
                              <tr key={li.id} className="border-b last:border-0">
                                <td className="py-1 pl-2 pr-2">
                                  {li.description ?? li.supplier_item_no ?? '—'}
                                </td>
                                <td className="py-1 pr-2 text-right text-muted-foreground">
                                  {li.qty ?? ''}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </If>

                  <If condition={Boolean(detail.linked_shipment)}>
                    <p className="text-xs text-muted-foreground">
                      Draft shipment created:{' '}
                      <span className="font-medium">
                        {detail.linked_shipment?.shipment_number ??
                          detail.linked_shipment?.id.slice(0, 8)}
                      </span>{' '}
                      ({detail.linked_shipment?.status})
                    </p>
                  </If>

                  <If condition={Boolean(detail.decline_reason)}>
                    <p className="text-xs text-destructive">
                      Decline reason: {detail.decline_reason}
                    </p>
                  </If>
                </div>

                <If condition={detail.status === 'pending'}>
                  <DialogFooter>
                    <Button
                      variant="outline"
                      onClick={() => {
                        const item = items.find(
                          (i) => i.assignment_id === detail.assignment_id,
                        );
                        if (item) setDeclineFor(item);
                        setDetail(null);
                      }}
                    >
                      Decline
                    </Button>
                    <Button
                      disabled={isPending}
                      onClick={() => {
                        const item = items.find(
                          (i) => i.assignment_id === detail.assignment_id,
                        );
                        if (item) {
                          setDetail(null);
                          handleAccept(item);
                        }
                      }}
                    >
                      Accept
                    </Button>
                  </DialogFooter>
                </If>
              </>
            )}
          </If>
        </DialogContent>
      </Dialog>

      {/* Decline reason dialog */}
      <Dialog
        open={declineFor !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeclineFor(null);
            setDeclineReason('');
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Decline {declineFor?.po_number}</DialogTitle>
            <DialogDescription>
              Optionally let the customer know why. They can reassign this PO to
              another LSP.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={declineReason}
            onChange={(e) => setDeclineReason(e.target.value)}
            placeholder="Reason (optional)"
            rows={3}
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setDeclineFor(null);
                setDeclineReason('');
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={isPending}
              onClick={handleDecline}
              data-test="confirm-decline-assigned-po"
            >
              <If condition={isPending}>
                <Spinner className="mr-2 h-4 w-4" />
              </If>
              Decline
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
