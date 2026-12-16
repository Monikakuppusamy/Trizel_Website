'use client';

import { useState, useEffect, useTransition } from 'react';
import { Button } from '@kit/ui/button';
import { Spinner } from '@kit/ui/spinner';
import { Badge } from '@kit/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { toast } from '@kit/ui/sonner';
import { Link2, Unlink } from 'lucide-react';

import {
  getLinkableChargesPreviewAction,
  backfillLinkTemplateAction,
} from '../_lib/server/charge-template-actions';

interface LinkableCharge {
  rate_card_name: string;
  rate_card_status: string;
  rate_card_account_name: string;
  lane_origin: string;
  lane_pol: string;
  lane_pod: string;
  lane_destination: string;
  charge_id: string;
  charge_code_id: string;
  charge_amount: number;
  charge_currency: string;
  charge_uom: string;
}

interface LinkTemplateDialogProps {
  templateId: string;
  templateName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export function LinkTemplateDialog({
  templateId,
  templateName,
  open,
  onOpenChange,
  onSuccess,
}: LinkTemplateDialogProps) {
  const [preview, setPreview] = useState<{
    charges: LinkableCharge[];
    rateCardCount: number;
    chargeCount: number;
  } | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isLinking, startLinking] = useTransition();

  // Load preview when dialog opens
  useEffect(() => {
    if (!open) {
      setPreview(null);
      return;
    }

    let cancelled = false;

    async function load() {
      setIsLoadingPreview(true);
      setPreview(null);
      try {
        const result = await getLinkableChargesPreviewAction({ templateId });
        if (!cancelled) setPreview(result);
      } catch (err) {
        console.error('Failed to load linkable charges preview:', err);
        if (!cancelled) {
          toast.error('Failed to load preview');
          setPreview({ charges: [], rateCardCount: 0, chargeCount: 0 });
        }
      } finally {
        if (!cancelled) setIsLoadingPreview(false);
      }
    }

    void load();
    return () => { cancelled = true; };
  }, [open, templateId]);

  const handleLink = () => {
    if (!preview) return;

    startLinking(async () => {
      try {
        const result = await backfillLinkTemplateAction({ templateId });

        if (result.success) {
          toast.success(result.message || `Linked ${result.linked_count} charges across ${result.rate_cards_affected} rate cards`);
          onSuccess();
          onOpenChange(false);
          setPreview(null);
        } else {
          toast.error(result.error || 'Failed to link charges');
        }
      } catch {
        toast.error('Failed to link charges');
      }
    });
  };

  // Group charges by rate card for display
  const groupedByRateCard = preview?.charges.reduce<Record<string, LinkableCharge[]>>((acc, charge) => {
    const key = `${charge.rate_card_account_name} — ${charge.rate_card_name}`;
    if (!acc[key]) acc[key] = [];
    acc[key]!.push(charge);
    return acc;
  }, {}) ?? {};

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="h-5 w-5" />
            Link Template to Existing Rate Cards
          </DialogTitle>
          <DialogDescription>
            Find and link existing rate card charges that match <strong>{templateName}</strong>&apos;s scope.
            This establishes the template linkage without changing any charge amounts.
          </DialogDescription>
        </DialogHeader>

        {isLoadingPreview ? (
          <div className="flex items-center justify-center py-12">
            <Spinner className="mr-2" />
            <span className="text-muted-foreground">Scanning rate cards...</span>
          </div>
        ) : preview ? (
          <>
            {preview.chargeCount === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Unlink className="h-10 w-10 text-muted-foreground mb-3" />
                <p className="text-muted-foreground">No matching unlinked charges found.</p>
                <p className="text-sm text-muted-foreground mt-1">
                  All rate card charges matching this template&apos;s scope are either already linked or no matching charges exist.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3 py-2">
                  <Badge variant="secondary">{preview.chargeCount} charges</Badge>
                  <Badge variant="outline">{preview.rateCardCount} rate cards</Badge>
                  <span className="text-sm text-muted-foreground">will be linked to this template</span>
                </div>

                <div className="border rounded-lg max-h-[400px] overflow-y-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Rate Card</TableHead>
                        <TableHead>Lane</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {Object.entries(groupedByRateCard).map(([rcName, charges]) => (
                        charges.map((charge, idx) => (
                          <TableRow key={charge.charge_id}>
                            {idx === 0 ? (
                              <TableCell rowSpan={charges.length} className="align-top font-medium">
                                {rcName}
                              </TableCell>
                            ) : null}
                            <TableCell className="text-xs text-muted-foreground">
                              {charge.lane_origin} → {charge.lane_pol} → {charge.lane_pod} → {charge.lane_destination || '—'}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {Number(charge.charge_amount).toLocaleString(undefined, { minimumFractionDigits: 2 })} {charge.charge_currency}
                            </TableCell>
                            <TableCell>
                              <Badge variant={charge.rate_card_status === 'approved' ? 'default' : 'secondary'} className="text-xs">
                                {charge.rate_card_status}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {preview && preview.chargeCount > 0 && (
            <Button onClick={handleLink} disabled={isLinking}>
              {isLinking ? (
                <>
                  <Spinner className="mr-2 h-4 w-4" />
                  Linking...
                </>
              ) : (
                <>
                  <Link2 className="mr-2 h-4 w-4" />
                  Link {preview.chargeCount} Charges
                </>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
