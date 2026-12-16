'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, Pencil } from 'lucide-react';
import { cn } from '@kit/ui/cn';
import type { MilestoneItem } from '../_lib/server/shipment-detail-queries';
import { MilestoneEditDialog } from './milestone-edit-dialog';

interface MilestoneTimelineProps {
  milestones: MilestoneItem[];
  shipmentId: string;
  accountId: string;
  accountSlug: string;
  canEditMilestones: boolean;
  mblNumber?: string | null;
  masterBillId?: string | null;
}

type Phase = 'origin' | 'in_transit' | 'final_mile';

const PHASE_CONFIG: Record<
  Phase,
  { label: string; headerClass: string; dotClass: string }
> = {
  origin: {
    label: 'Origin',
    headerClass: 'bg-blue-100 text-blue-800 border-blue-300',
    dotClass: 'border-blue-300',
  },
  in_transit: {
    label: 'In Transit',
    headerClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'border-amber-200',
  },
  final_mile: {
    label: 'Destination',
    headerClass: 'bg-green-50 text-green-800 border-green-200',
    dotClass: 'border-green-200',
  },
};

const PHASE_ORDER: Phase[] = ['origin', 'in_transit', 'final_mile'];

function formatMilestoneDate(dateStr: string | null): string {
  if (!dateStr) return 'Pending';
  // Parse as local date to avoid UTC timezone shift
  const [year, month, day] = dateStr.split('-').map(Number);
  const d = new Date(year!, month! - 1, day!);
  return d.toLocaleDateString('en-AU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function MilestoneTimeline({
  milestones,
  shipmentId,
  accountId,
  accountSlug,
  canEditMilestones,
  mblNumber,
  masterBillId,
}: MilestoneTimelineProps) {
  const [editingMilestone, setEditingMilestone] = useState<{
    key: string;
    label: string;
    date: string | null;
  } | null>(null);

  // Group milestones by phase
  const grouped = PHASE_ORDER.reduce<Record<Phase, MilestoneItem[]>>(
    (acc, phase) => {
      acc[phase] = milestones.filter((m) => m.phase === phase);
      return acc;
    },
    { origin: [], in_transit: [], final_mile: [] },
  );

  const totalMilestones = milestones.length;

  if (totalMilestones === 0) {
    return (
      <div
        className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm"
        data-test="milestone-timeline"
      >
        No milestone dates recorded yet
      </div>
    );
  }

  return (
    <>
      <div className="space-y-6" data-test="milestone-timeline">
        {PHASE_ORDER.map((phase) => {
          const phaseMilestones = grouped[phase];
          if (phaseMilestones.length === 0) return null;

          const config = PHASE_CONFIG[phase];

          return (
            <div key={phase}>
              {/* Phase header */}
              <div
                className={cn(
                  'mb-4 inline-flex items-center rounded-full border px-3 py-1 text-sm font-semibold',
                  config.headerClass,
                )}
              >
                {config.label} &mdash; {phaseMilestones.length}{' '}
                {phaseMilestones.length === 1 ? 'milestone' : 'milestones'}
              </div>

              {/* Inheritance note for In Transit phase when linked to MBL */}
              {phase === 'in_transit' && mblNumber && masterBillId && (
                <p className="text-muted-foreground mt-1 mb-2 text-xs">
                  Vessel milestones inherited from MBL:{' '}
                  <Link
                    href={`/home/${accountSlug}/shipments/mbl/${masterBillId}`}
                    className="font-mono text-purple-400 hover:underline"
                  >
                    {mblNumber}
                  </Link>
                </p>
              )}

              {/* Milestone rows with vertical connecting line */}
              <div className="relative ml-3">
                {/* Vertical line */}
                <div className="absolute left-3 top-0 h-full w-0.5 bg-gray-200" />

                <div className="space-y-0">
                  {phaseMilestones.map((milestone, idx) => {
                    const isLast = idx === phaseMilestones.length - 1;
                    const isComplete = milestone.status === 'complete';

                    return (
                      <div
                        key={milestone.key}
                        className={cn(
                          'relative flex items-center gap-4 py-3',
                          !isLast && 'pb-3',
                        )}
                        data-test={`milestone-${milestone.key}`}
                      >
                        {/* Status dot on the vertical line */}
                        <div className="relative z-10 shrink-0">
                          {isComplete ? (
                            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-green-500">
                              <Check
                                className="h-4 w-4 text-white"
                                strokeWidth={2.5}
                              />
                            </div>
                          ) : (
                            <div className="h-7 w-7 rounded-full border-2 border-gray-300 bg-white" />
                          )}
                        </div>

                        {/* Milestone label */}
                        <div className="min-w-0 flex-1">
                          <p
                            className={cn(
                              'text-base font-medium',
                              !isComplete && 'text-muted-foreground',
                            )}
                          >
                            {milestone.label}
                          </p>
                        </div>

                        {/* Date or Pending */}
                        <div className="flex shrink-0 items-center gap-2 text-right">
                          {isComplete ? (
                            <p
                              className={cn(
                                'text-sm font-medium',
                                milestone.inherited
                                  ? 'italic text-purple-400'
                                  : 'text-gray-700',
                              )}
                            >
                              {formatMilestoneDate(milestone.date)}
                            </p>
                          ) : (
                            <p className="text-muted-foreground text-sm">
                              Pending
                            </p>
                          )}

                          {/* Pencil icon — only for users with edit permissions, not for inherited milestones */}
                          {canEditMilestones && !milestone.inherited && (
                            <button
                              type="button"
                              className="text-muted-foreground/50 hover:text-primary transition-colors"
                              onClick={() =>
                                setEditingMilestone({
                                  key: milestone.key,
                                  label: milestone.label,
                                  date: milestone.date,
                                })
                              }
                              data-test={`edit-milestone-${milestone.key}`}
                              aria-label={`Edit ${milestone.label}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Edit dialog — rendered once, controlled by editingMilestone state */}
      {editingMilestone && (
        <MilestoneEditDialog
          shipmentId={shipmentId}
          accountId={accountId}
          accountSlug={accountSlug}
          milestoneKey={editingMilestone.key}
          milestoneLabel={editingMilestone.label}
          currentValue={editingMilestone.date}
          open={!!editingMilestone}
          onOpenChange={(open) => {
            if (!open) setEditingMilestone(null);
          }}
        />
      )}
    </>
  );
}
