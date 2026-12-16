'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, ChevronRight, PencilLine } from 'lucide-react';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@kit/ui/dialog';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@kit/ui/collapsible';
import { Label } from '@kit/ui/label';
import { Input } from '@kit/ui/input';
import { Badge } from '@kit/ui/badge';
import { toast } from '@kit/ui/sonner';

import { updateRateCard, getRateCardById } from '../_lib/server/rate-card-actions';
// NOTE: rate-card-versioning-actions.ts also exports a createRateCardVersionAction,
// but it's an untested/dead code path that copies rate_card_id verbatim and hits
// the (account_id, rate_card_id) unique constraint on every call. The vendor-actions
// version below is the one actually wired to the existing "Create Version" button —
// it goes through the create_rate_card_version DB function, which generates a new
// unique rate_card_id and (usefully) stamps original_lane_pair_id on each copied
// lane pair, letting us map edits back onto the new version reliably.
import { createRateCardVersionAction } from '../_lib/server/rate-card-vendor-actions';
import { SimpleLaneValidityFields } from './lane-validity-fields-simple';
import { parseDateFromDatabase } from '~/lib/utils/date-format';

// Format a Date to YYYY-MM-DD on the client's local timezone, matching the
// pattern used by rate-card-creation-form.tsx to avoid UTC day-shift.
function formatDateForClient(date: Date | string | undefined | null): string | undefined {
  if (!date) return undefined;
  if (typeof date === 'string') return date;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

interface QuickUpdateCharge {
  id: string;
  charge_code_id?: string | null;
  charge_code?: { charge_name?: string; charge_code?: number } | null;
  charge_description?: string | null;
  charge_currency: string;
  charge_amount: number;
  charge_segment: string;
  [key: string]: unknown;
}

interface QuickUpdateLanePair {
  id: string;
  service_scope: string;
  port_of_loading_code: string;
  port_of_discharge_code: string;
  effective_from: string;
  effective_to?: string | null;
  lane_valid_from?: string | null;
  lane_valid_to?: string | null;
  charges?: QuickUpdateCharge[];
  [key: string]: unknown;
}

interface RateCardQuickUpdateDialogProps {
  rateCardId: string;
  accountId: string;
  accountSlug: string;
  lanePairs: QuickUpdateLanePair[];
  // When true (approved cards nearing expiry), submitting doesn't mutate this
  // rate card directly — it creates a new draft version first (preserving the
  // approved-card versioning/audit rule) and applies the edited dates/charges
  // to that new version instead, then navigates there.
  createsNewVersion?: boolean;
  trigger?: React.ReactNode;
}

// Per-lane-pair local edit state — only the fields this dialog lets the user touch.
interface LaneEditState {
  effective_from: Date;
  effective_to?: Date;
  lane_valid_from?: Date;
  lane_valid_to?: Date;
  chargeAmounts: Record<string, string>; // charge id -> amount input string
  // True when the locked start date was pulled forward to today because the
  // previous period had already lapsed — only used to pick the right helper copy.
  startsToday?: boolean;
}

// Start of the current day, local time — matches how parseDateFromDatabase
// materialises date-only DB values, so the two are directly comparable.
function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function buildInitialState(
  lanePairs: QuickUpdateLanePair[],
  createsNewVersion: boolean,
): Record<string, LaneEditState> {
  const state: Record<string, LaneEditState> = {};
  const today = startOfToday();

  for (const lp of lanePairs) {
    // When continuing an expiring card into a new version, the new period must
    // start exactly where the old one ended — no gap, no overlap. For a card
    // that has ALREADY expired that end date is in the past, so we start from
    // today instead: the new version shouldn't be born retroactively covering
    // a window during which the card wasn't actually valid.
    const previousEnd = createsNewVersion
      ? parseDateFromDatabase(lp.lane_valid_to ?? lp.effective_to ?? undefined)
      : undefined;

    const alreadyLapsed = Boolean(previousEnd && previousEnd < today);
    const continuationStart = previousEnd
      ? alreadyLapsed
        ? today
        : previousEnd
      : undefined;

    const startDate =
      continuationStart ||
      parseDateFromDatabase(lp.lane_valid_from ?? undefined) ||
      parseDateFromDatabase(lp.effective_from) ||
      new Date();

    state[lp.id] = {
      effective_from: continuationStart || parseDateFromDatabase(lp.effective_from) || new Date(),
      // Don't carry forward the OLD card's effective_to as an upper bound —
      // that date is now in the past relative to the new period and would
      // cap the "Valid To" picker at (or before) the locked start date,
      // making it impossible to select any date. New version = no old cap.
      effective_to: continuationStart ? undefined : parseDateFromDatabase(lp.effective_to ?? undefined),
      lane_valid_from: startDate,
      lane_valid_to: continuationStart ? undefined : parseDateFromDatabase(lp.lane_valid_to ?? undefined),
      chargeAmounts: Object.fromEntries(
        (lp.charges || []).map((c) => [c.id, String(c.charge_amount ?? '')]),
      ),
      startsToday: alreadyLapsed,
    };
  }
  return state;
}

export function RateCardQuickUpdateDialog({
  rateCardId,
  accountId,
  accountSlug,
  lanePairs,
  createsNewVersion = false,
  trigger,
}: RateCardQuickUpdateDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [editState, setEditState] = useState<Record<string, LaneEditState>>(() =>
    buildInitialState(lanePairs, createsNewVersion),
  );
  const [expandedId, setExpandedId] = useState<string | null>(lanePairs[0]?.id ?? null);

  const handleOpenChange = (next: boolean) => {
    if (next) {
      // Reset local edits from the latest server data every time the dialog opens.
      setEditState(buildInitialState(lanePairs, createsNewVersion));
      setExpandedId(lanePairs[0]?.id ?? null);
    }
    setOpen(next);
  };

  // editState is always fully derived from lanePairs (buildInitialState covers
  // every lane pair id), so indexing by a known lane pair's id is safe.
  const getEdit = (lanePairId: string): LaneEditState => editState[lanePairId]!;

  const updateLaneDates = (lanePairId: string, patch: Partial<LaneEditState>) => {
    setEditState((prev) => ({
      ...prev,
      [lanePairId]: { ...prev[lanePairId]!, ...patch },
    }));
  };

  const updateChargeAmount = (lanePairId: string, chargeId: string, value: string) => {
    setEditState((prev) => ({
      ...prev,
      [lanePairId]: {
        ...prev[lanePairId]!,
        chargeAmounts: { ...prev[lanePairId]!.chargeAmounts, [chargeId]: value },
      },
    }));
  };

  const handleSubmit = () => {
    // Validate: lane_valid_to (if set) must not be before lane_valid_from; charge
    // amounts must be non-negative numbers. When continuing an expiring card into
    // a new version, a new end date is mandatory and must be strictly after the
    // (locked) start date — otherwise the new version inherits the old card's
    // effective_to untouched and is born with a zero-day validity window.
    for (const lp of lanePairs) {
      const edit = getEdit(lp.id);
      const validFrom = edit.lane_valid_from || edit.effective_from;
      const validTo = edit.lane_valid_to || edit.effective_to;

      if (createsNewVersion) {
        if (!validTo) {
          toast.error(
            `${lp.port_of_loading_code} → ${lp.port_of_discharge_code}: enter a new valid-to date for this version`,
          );
          return;
        }
        if (validFrom && validTo <= validFrom) {
          toast.error(
            `${lp.port_of_loading_code} → ${lp.port_of_discharge_code}: valid-to date must be after the valid-from date`,
          );
          return;
        }
      } else if (edit.lane_valid_to && validFrom && edit.lane_valid_to < validFrom) {
        toast.error(
          `${lp.port_of_loading_code} → ${lp.port_of_discharge_code}: valid-to date can't be before the valid-from date`,
        );
        return;
      }
      for (const charge of lp.charges || []) {
        const raw = edit.chargeAmounts[charge.id];
        const amount = Number(raw);
        if (raw === '' || Number.isNaN(amount) || amount < 0) {
          toast.error(
            `${lp.port_of_loading_code} → ${lp.port_of_discharge_code}: enter a valid non-negative amount for ${charge.charge_description || charge.charge_code?.charge_name || 'each charge'}`,
          );
          return;
        }
      }
    }

    startTransition(async () => {
      try {
        if (createsNewVersion) {
          // Approved cards can't be mutated directly — create a new draft
          // version first (copies everything, fresh row IDs), then apply the
          // edited dates/charges to that new version. This goes through the
          // create_rate_card_version DB function (the same one the existing
          // "Create Version" button uses) — it generates a fresh unique
          // rate_card_id and stamps original_lane_pair_id on each copied lane
          // pair, which we use to map edits back reliably.
          const versionResult = await createRateCardVersionAction({
            rate_card_id: rateCardId,
            version_notes: 'Quick update: extended validity dates / rates',
          });

          if (!versionResult?.success || !versionResult.data?.newRateCardId) {
            toast.error(versionResult?.error || 'Failed to create a new version of this rate card');
            return;
          }

          const newVersionId = versionResult.data.newRateCardId as string;
          const newVersionData = await getRateCardById(newVersionId, accountSlug);
          const newLanePairs = (newVersionData?.rate_card.lane_pairs || []) as unknown as (QuickUpdateLanePair & {
            original_lane_pair_id?: string | null;
          })[];

          const chargeKey = (c: QuickUpdateCharge) =>
            `${c.charge_code_id ?? ''}|${c.charge_currency}|${c.charge_segment}|${c.charge_description ?? ''}`;

          const newLaneByOriginalId = new Map(
            newLanePairs
              .filter((lp) => lp.original_lane_pair_id)
              .map((lp) => [lp.original_lane_pair_id as string, lp]),
          );

          const payload = lanePairs
            .map((originalLp) => {
              const matchedNewLp = newLaneByOriginalId.get(originalLp.id);
              if (!matchedNewLp) {
                console.error('Could not match lane pair onto new version:', originalLp.id);
                return null;
              }

              const edit = getEdit(originalLp.id);
              const originalChargeByKey = new Map(
                (originalLp.charges || []).map((c) => [chargeKey(c), c]),
              );

              return {
                ...matchedNewLp,
                effective_from: formatDateForClient(edit.effective_from) || matchedNewLp.effective_from,
                effective_to: formatDateForClient(edit.effective_to),
                lane_valid_from: formatDateForClient(edit.lane_valid_from),
                lane_valid_to: formatDateForClient(edit.lane_valid_to),
                charges: (matchedNewLp.charges || []).map((newCharge) => {
                  const originalCharge = originalChargeByKey.get(chargeKey(newCharge));
                  const amount = originalCharge
                    ? Number(edit.chargeAmounts[originalCharge.id])
                    : newCharge.charge_amount;
                  return { ...newCharge, charge_amount: amount };
                }),
              };
            })
            .filter((lp): lp is NonNullable<typeof lp> => lp !== null);

          const updateResult = await updateRateCard(newVersionId, accountId, {
            lane_pairs: payload as any,
          });

          if (updateResult.success) {
            toast.success('New rate card version created with updated dates/rates');
            setOpen(false);
            router.push(`/home/${accountSlug}/rate-cards/${newVersionId}`);
          } else {
            toast.error(
              updateResult.error ||
                'New version was created, but applying your changes failed — please edit it directly',
            );
            setOpen(false);
            router.push(`/home/${accountSlug}/rate-cards/${newVersionId}`);
          }
          return;
        }

        // Spread every original lane pair / charge field so nothing the user
        // didn't touch (ports, carrier, container type, other charge fields,
        // etc.) gets dropped — updateRateCard fully replaces each row.
        const payload = lanePairs.map((lp) => {
          const edit = getEdit(lp.id);
          return {
            ...lp,
            effective_from: formatDateForClient(edit.effective_from) || lp.effective_from,
            effective_to: formatDateForClient(edit.effective_to),
            lane_valid_from: formatDateForClient(edit.lane_valid_from),
            lane_valid_to: formatDateForClient(edit.lane_valid_to),
            charges: (lp.charges || []).map((c) => ({
              ...c,
              charge_amount: Number(edit.chargeAmounts[c.id]),
            })),
          };
        });

        const result = await updateRateCard(rateCardId, accountId, {
          lane_pairs: payload as any,
        });

        if (result.success) {
          toast.success('Rate card updated');
          setOpen(false);
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to update rate card');
        }
      } catch (error) {
        console.error('Error updating rate card:', error);
        toast.error('An unexpected error occurred');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline" data-test="rate-card-quick-update-trigger">
            <PencilLine className="mr-2 h-4 w-4" />
            Update
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[700px] max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Update Validity Dates & Rates</DialogTitle>
          <DialogDescription>
            {createsNewVersion
              ? 'This rate card is approved, so saving here creates a new draft version pre-filled with these changes — the current approved version stays unchanged.'
              : 'Quickly extend validity dates or adjust charge amounts across all lanes on this rate card. For other changes (routes, carriers, adding lanes), use the full Edit page instead.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {lanePairs.map((lp) => {
            const edit = getEdit(lp.id);
            const isExpanded = expandedId === lp.id;

            return (
              <Collapsible
                key={lp.id}
                open={isExpanded}
                onOpenChange={(next) => setExpandedId(next ? lp.id : null)}
                className="rounded-lg border"
              >
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between p-3 text-left hover:bg-muted/50"
                    data-test={`rate-card-quick-update-lane-${lp.id}`}
                  >
                    <span className="font-medium text-sm">
                      {lp.port_of_loading_code} → {lp.port_of_discharge_code}
                    </span>
                    {isExpanded ? (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    )}
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent className="space-y-4 border-t p-3">
                  <SimpleLaneValidityFields
                    effectiveFrom={edit.lane_valid_from || edit.effective_from}
                    effectiveTo={edit.lane_valid_to || edit.effective_to}
                    onEffectiveFromChange={(date) =>
                      date && updateLaneDates(lp.id, { lane_valid_from: date })
                    }
                    onEffectiveToChange={(date) =>
                      updateLaneDates(lp.id, { lane_valid_to: date })
                    }
                    rateCardDates={{
                      effectiveFrom: edit.effective_from,
                      effectiveTo: edit.effective_to,
                    }}
                    lockedFromReason={
                      createsNewVersion
                        ? edit.startsToday
                          ? 'This rate card has already expired, so the new period starts today.'
                          : "Locked to the current rate card's expiry date — the new period must start with no gap or overlap."
                        : undefined
                    }
                  />

                  {lp.charges && lp.charges.length > 0 && (
                    <div className="space-y-2">
                      <Label>Charges</Label>
                      {lp.charges.map((charge) => (
                        <div
                          key={charge.id}
                          className="flex items-center gap-3 rounded-md border p-2"
                        >
                          <div className="flex-1 min-w-0">
                            <p className="truncate text-sm font-medium">
                              {charge.charge_description ||
                                charge.charge_code?.charge_name ||
                                'Charge'}
                            </p>
                            <Badge variant="outline" className="mt-0.5 text-xs">
                              {charge.charge_segment}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-sm text-muted-foreground">
                              {charge.charge_currency}
                            </span>
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              className="w-28"
                              value={edit.chargeAmounts[charge.id] ?? ''}
                              onChange={(e) =>
                                updateChargeAmount(lp.id, charge.id, e.target.value)
                              }
                              data-test={`rate-card-quick-update-charge-${charge.id}`}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CollapsibleContent>
              </Collapsible>
            );
          })}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isPending} data-test="rate-card-quick-update-submit">
            {isPending
              ? (createsNewVersion ? 'Creating version...' : 'Saving...')
              : (createsNewVersion ? 'Create Updated Version' : 'Save Changes')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
