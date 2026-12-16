'use client';

import { useState, useTransition } from 'react';

import { useRouter } from 'next/navigation';
import {
  BadgeCheck,
  ChevronDown,
  ChevronUp,
  Clock,
  Ship,
  TrendingDown,
  Truck,
} from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { If } from '@kit/ui/if';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';

import {
  unmatchedLspsForOptions,
  type LspDirectoryEntry,
  type UnmatchedLspRow,
} from '../../../_lib/lsp-assign-rows';
import { cancelPoAssignmentAction } from '../../../_lib/server/po-assignment-actions';
import { assignPoToLspAction } from '../../../_lib/server/po-assignment-actions';
import type {
  MatchedLaneOption,
  PoMatchResult,
} from '../../../_lib/server/po-assignment-queries';
import { PoAssignmentStatusBadge } from '../../../_components/po-assignment-status-badge';
import { UnmatchedLspList } from '../../../_components/unmatched-lsp-list';

interface AssignVendorClientProps {
  match: PoMatchResult;
  accountId: string;
  accountSlug: string;
  lspDirectory?: LspDirectoryEntry[];
}

function formatMoney(amount: number, currency: string | null) {
  const value = amount.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency ? `${currency} ${value}` : value;
}

export function AssignVendorClient({
  match,
  accountId,
  accountSlug,
  lspDirectory = [],
}: AssignVendorClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyLspId, setBusyLspId] = useState<string | null>(null);

  const { po, derived, groups, currentAssignment } = match;
  const hasActiveAssignment =
    currentAssignment &&
    ['pending', 'accepted'].includes(currentAssignment.status);

  // LSPs the shipper can still assign even though no lane matches this PO's route.
  const matchedOptions = groups.flatMap((g) => g.options);
  const unmatched = unmatchedLspsForOptions(matchedOptions, lspDirectory);

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAssign = (option: MatchedLaneOption) => {
    setBusyId(option.lane_pair_id);
    startTransition(async () => {
      const result = await assignPoToLspAction({
        accountId,
        purchaseOrderId: po.id,
        lspAccountId: option.lsp_account_id,
        vendorRelationshipId: option.vendor_relationship_id ?? undefined,
        rateCardId: option.rate_card_id,
        lanePairId: option.lane_pair_id,
      });

      setBusyId(null);

      if (result.success) {
        toast.success(`Purchase order assigned to ${option.lsp_name}`);
        router.push(`/home/${accountSlug}/purchase-orders/${po.id}`);
        router.refresh();
      } else {
        toast.error(result.error ?? 'Failed to assign purchase order');
      }
    });
  };

  // Assign an LSP with no matching lane — lane/rate left null.
  const handleAssignLsp = (row: UnmatchedLspRow) => {
    setBusyLspId(row.lsp_account_id);
    startTransition(async () => {
      const result = await assignPoToLspAction({
        accountId,
        purchaseOrderId: po.id,
        lspAccountId: row.lsp_account_id,
        vendorRelationshipId: row.vendor_relationship_id ?? undefined,
        rateCardId: null,
        lanePairId: null,
      });

      setBusyLspId(null);

      if (result.success) {
        toast.success(`Purchase order assigned to ${row.lsp_name}`);
        router.push(`/home/${accountSlug}/purchase-orders/${po.id}`);
        router.refresh();
      } else {
        toast.error(result.error ?? 'Failed to assign purchase order');
      }
    });
  };

  const handleCancel = () => {
    if (!currentAssignment) return;
    startTransition(async () => {
      const result = await cancelPoAssignmentAction({
        accountId,
        assignmentId: currentAssignment.id,
      });
      if (result.success) {
        toast.success('Assignment cancelled. You can now reassign this PO.');
        router.refresh();
      } else {
        toast.error(result.error ?? 'Failed to cancel assignment');
      }
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Routing summary */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-semibold">
            Assign {po.po_number} to an LSP
          </CardTitle>
          <CardDescription>
            {po.store_name ?? 'No store'} — {po.country ?? 'No destination'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="outline">
              Origin: {derived.originCountryCode ?? 'Any'}
            </Badge>
            <Badge variant="outline">
              Destination:{' '}
              {derived.destinationResolved
                ? derived.destinationCountryCodes.join(', ')
                : `${po.country ?? 'Unknown'} (unmatched)`}
            </Badge>
          </div>
          <If condition={!derived.destinationResolved}>
            <p className="mt-2 text-xs text-muted-foreground">
              We couldn&apos;t map this PO&apos;s destination to a known country, so
              all approved vendor lanes are shown. Pick the lane that matches your
              route.
            </p>
          </If>
        </CardContent>
      </Card>

      {/* Active assignment banner (short-circuit so currentAssignment is never deref'd when null) */}
      {hasActiveAssignment && currentAssignment ? (
        <Card className="border-primary/40">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="flex items-center gap-3">
              <PoAssignmentStatusBadge status={currentAssignment.status} />
              <span className="text-sm">
                Currently assigned to{' '}
                <span className="font-medium">
                  {currentAssignment.lsp_name ?? 'an LSP'}
                </span>
              </span>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={isPending}
              onClick={handleCancel}
              data-test="cancel-po-assignment"
            >
              Cancel assignment
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {/* No LSPs at all (no relationships) */}
      <If condition={groups.length === 0 && unmatched.length === 0}>
        <Card>
          <CardContent className="py-10 text-center">
            <Ship className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-medium">No LSPs available</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Add an LSP relationship to assign this purchase order.
            </p>
          </CardContent>
        </Card>
      </If>

      {/* No matched lanes, but LSPs are still assignable */}
      <If condition={groups.length === 0 && unmatched.length > 0}>
        <p className="text-sm text-muted-foreground">
          No approved vendor rate card matches this PO&apos;s route. You can still
          assign any of your LSPs below.
        </p>
      </If>

      {/* Vendor groups */}
      {groups.map((group, idx) => (
        <Card key={group.lsp_account_id} data-test="vendor-match-group">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Truck className="h-4 w-4 text-muted-foreground" />
                {group.lsp_name}
              </CardTitle>
              <div className="flex items-center gap-2">
                <Badge variant="secondary" className="gap-1">
                  <BadgeCheck className="h-3 w-3" /> Matched
                </Badge>
                <If condition={idx === 0}>
                  <Badge variant="success" className="gap-1">
                    <TrendingDown className="h-3 w-3" /> Lowest rate
                  </Badge>
                </If>
                <Badge variant="outline">
                  {group.options.length} lane
                  {group.options.length > 1 ? 's' : ''}
                </Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {group.options.map((option) => {
              const isOpen = expanded.has(option.lane_pair_id);
              const isBusy = busyId === option.lane_pair_id && isPending;
              return (
                <div
                  key={option.lane_pair_id}
                  className="rounded-lg border p-3"
                  data-test="vendor-lane-option"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        {option.origin_label}
                        <span className="px-1 text-muted-foreground">→</span>
                        {option.destination_label}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <If condition={Boolean(option.carrier_name)}>
                          <span className="flex items-center gap-1">
                            <Ship className="h-3 w-3" />
                            {option.carrier_name}
                          </span>
                        </If>
                        <If condition={option.transit_time_days != null}>
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {option.transit_time_days} days transit
                          </span>
                        </If>
                        <If condition={Boolean(option.transport_mode)}>
                          <span>{option.transport_mode}</span>
                        </If>
                        <If condition={Boolean(option.container_size)}>
                          <span>{option.container_size}</span>
                        </If>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-semibold">
                        {formatMoney(option.total_charge, option.currency)}
                      </p>
                      <p className="text-xs text-muted-foreground">total charges</p>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => toggle(option.lane_pair_id)}
                    >
                      {isOpen ? (
                        <ChevronUp className="mr-1 h-3 w-3" />
                      ) : (
                        <ChevronDown className="mr-1 h-3 w-3" />
                      )}
                      {option.charges.length} charge
                      {option.charges.length > 1 ? 's' : ''}
                    </Button>
                    <Button
                      size="sm"
                      disabled={isPending || Boolean(hasActiveAssignment)}
                      onClick={() => handleAssign(option)}
                      data-test="assign-lane-option"
                    >
                      <If condition={isBusy}>
                        <Spinner className="mr-2 h-4 w-4" />
                      </If>
                      Assign
                    </Button>
                  </div>

                  <If condition={isOpen}>
                    <div className="mt-3 border-t pt-3">
                      <table className="w-full text-xs">
                        <tbody>
                          {option.charges.map((c, i) => (
                            <tr key={i} className="border-b last:border-0">
                              <td className="py-1 pr-2">{c.name}</td>
                              <td className="py-1 pr-2 text-muted-foreground">
                                {c.segment ?? ''}
                              </td>
                              <td className="py-1 text-right">
                                {formatMoney(c.amount, c.currency)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </If>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ))}

      {/* Other LSPs — no matching lane, but still assignable (lane left null) */}
      <If condition={unmatched.length > 0}>
        <Card data-test="other-lsps-card">
          <CardHeader>
            <CardTitle className="text-base">Other LSPs</CardTitle>
            <CardDescription>
              Assignable even though no rate-card lane matches this PO&apos;s route.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <UnmatchedLspList
              rows={unmatched}
              actionLabel="Assign"
              onAssign={handleAssignLsp}
              busyLspId={busyLspId}
              disabled={isPending || Boolean(hasActiveAssignment)}
            />
          </CardContent>
        </Card>
      </If>
    </div>
  );
}
