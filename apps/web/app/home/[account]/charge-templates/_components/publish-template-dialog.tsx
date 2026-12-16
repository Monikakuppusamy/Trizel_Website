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
import { Input } from '@kit/ui/input';
import { Checkbox } from '@kit/ui/checkbox';
import { toast } from '@kit/ui/sonner';
import { Send, AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';

import {
  getPublishImpactAction,
  publishTemplateAction,
} from '../_lib/server/charge-template-actions';

interface PublishTemplateDialogProps {
  templateId: string;
  templateName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export function PublishTemplateDialog({
  templateId,
  templateName,
  open,
  onOpenChange,
  onSuccess,
}: PublishTemplateDialogProps) {
  const [impact, setImpact] = useState<{
    templateId: string;
    templateName: string;
    totalRateCards: number;
    linkedRateCards: number;
    overriddenChargesCount: number;
    rateCards: Array<{
      id: string;
      name: string;
      vendor_name: string | null;
      linked_charges_count: number;
      overridden_charges_count: number;
      is_linked: boolean;
    }>;
  } | null>(null);
  const [isLoadingImpact, setIsLoadingImpact] = useState(false);
  const [isPublishing, startPublishing] = useTransition();
  const [notes, setNotes] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) {
      setImpact(null);
      setNotes('');
      return;
    }

    let cancelled = false;

    async function load() {
      setIsLoadingImpact(true);
      try {
        const result = await getPublishImpactAction({ templateId });
        if (!cancelled) {
          setImpact(result);
          // Select all linked rate cards by default
          setSelectedIds(new Set(result.rateCards.filter((rc) => rc.is_linked).map((rc) => rc.id)));
        }
      } catch {
        if (!cancelled) toast.error('Failed to load impact preview');
      } finally {
        if (!cancelled) setIsLoadingImpact(false);
      }
    }

    void load();
    return () => { cancelled = true; };
  }, [open, templateId]);

  const handlePublish = () => {
    startPublishing(async () => {
      try {
        const result = await publishTemplateAction({
          templateId,
          notes: notes || undefined,
          rateCardIds: [...selectedIds],
        });

        if (result.success) {
          toast.success(
            `Published! ${result.versionsCreated} new rate card version${result.versionsCreated !== 1 ? 's' : ''} created. ${result.overridesPreserved} negotiated rates preserved.`,
          );
          onSuccess();
          onOpenChange(false);
        } else {
          toast.error('Propagation completed with errors. Check rate cards for details.');
          onSuccess();
          onOpenChange(false);
        }
      } catch {
        toast.error('Failed to publish template');
      }
    });
  };

  const linkedCards = impact?.rateCards.filter((rc) => rc.is_linked) ?? [];
  const selectedCards = linkedCards.filter((rc) => selectedIds.has(rc.id));
  const totalLinkedCharges = selectedCards.reduce((sum, rc) => sum + rc.linked_charges_count, 0);
  const totalOverriddenCharges = selectedCards.reduce((sum, rc) => sum + rc.overridden_charges_count, 0);
  const allSelected = linkedCards.length > 0 && selectedIds.size === linkedCards.length;
  const someSelected = selectedIds.size > 0 && selectedIds.size < linkedCards.length;

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(linkedCards.map((rc) => rc.id)));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Send className="h-5 w-5" />
            Publish &amp; Propagate Template
          </DialogTitle>
          <DialogDescription>
            Publish changes to <strong>{templateName}</strong> and propagate to all linked rate cards.
            Approved rate cards will get a new draft version. Negotiated rates are preserved.
          </DialogDescription>
        </DialogHeader>

        {isLoadingImpact ? (
          <div className="flex items-center justify-center py-12">
            <Spinner className="mr-2" />
            <span className="text-muted-foreground">Analyzing impact...</span>
          </div>
        ) : impact ? (
          <div className="space-y-4">
            {linkedCards.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <CheckCircle2 className="h-10 w-10 text-muted-foreground mb-3" />
                <p className="text-muted-foreground">No linked rate cards found.</p>
                <p className="text-sm text-muted-foreground mt-1">
                  This template has no linked charges on any rate cards. Link charges first using &quot;Link to Rate Cards&quot;.
                </p>
              </div>
            ) : (
              <>
                {/* Impact summary — reflects selection */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg border p-3 text-center">
                    <div className="text-2xl font-bold">{selectedCards.length}<span className="text-sm font-normal text-muted-foreground">/{linkedCards.length}</span></div>
                    <div className="text-xs text-muted-foreground">Rate Cards Selected</div>
                  </div>
                  <div className="rounded-lg border p-3 text-center">
                    <div className="text-2xl font-bold">{totalLinkedCharges}</div>
                    <div className="text-xs text-muted-foreground">Linked Charges</div>
                  </div>
                  <div className="rounded-lg border p-3 text-center">
                    <div className="text-2xl font-bold text-amber-600">{totalOverriddenCharges}</div>
                    <div className="text-xs text-muted-foreground">Negotiated (Preserved)</div>
                  </div>
                </div>

                {/* What will happen */}
                <div className="rounded-lg border bg-muted/30 p-3 space-y-2 text-sm">
                  <div className="font-medium">What will happen:</div>
                  <ul className="space-y-1 text-muted-foreground">
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5 shrink-0" />
                      New draft versions created for {selectedCards.length} approved rate card{selectedCards.length !== 1 ? 's' : ''}
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5 shrink-0" />
                      {totalLinkedCharges - totalOverriddenCharges} charge{totalLinkedCharges - totalOverriddenCharges !== 1 ? 's' : ''} updated to new template values
                    </li>
                    {totalOverriddenCharges > 0 && (
                      <li className="flex items-start gap-2">
                        <ShieldCheck className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                        {totalOverriddenCharges} negotiated rate{totalOverriddenCharges !== 1 ? 's' : ''} preserved (not overwritten)
                      </li>
                    )}
                    <li className="flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                      Existing approved versions remain active until new versions are approved
                    </li>
                  </ul>
                </div>

                {/* Rate card list with selection */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-medium">Select Rate Cards to Propagate:</div>
                    <button
                      type="button"
                      className="text-xs text-primary hover:underline"
                      onClick={toggleAll}
                    >
                      {allSelected ? 'Deselect All' : 'Select All'}
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-[200px] overflow-y-auto">
                    {linkedCards.map((rc) => {
                      const isSelected = selectedIds.has(rc.id);
                      return (
                        <label
                          key={rc.id}
                          className={`flex items-center gap-3 rounded border px-3 py-2 text-sm cursor-pointer transition-colors ${isSelected ? 'border-primary/50 bg-primary/5' : 'opacity-60'}`}
                        >
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={() => toggleOne(rc.id)}
                          />
                          <div className="flex-1 flex items-center justify-between min-w-0">
                            <div className="truncate">
                              <span className="font-medium">{rc.name}</span>
                              {rc.name && (
                                <span className="text-muted-foreground ml-2">({rc.name})</span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0 ml-2">
                              <Badge variant="secondary" className="text-xs">
                                {rc.linked_charges_count} charge{rc.linked_charges_count !== 1 ? 's' : ''}
                              </Badge>
                              {rc.overridden_charges_count > 0 && (
                                <Badge variant="outline" className="text-xs text-amber-600">
                                  {rc.overridden_charges_count} negotiated
                                </Badge>
                              )}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Optional notes */}
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Publish Notes (optional)</label>
                  <Input
                    placeholder="e.g., Q2 fuel surcharge update"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
              </>
            )}
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {impact && linkedCards.length > 0 && (
            <Button onClick={handlePublish} disabled={isPublishing || selectedIds.size === 0}>
              {isPublishing ? (
                <>
                  <Spinner className="mr-2 h-4 w-4" />
                  Publishing...
                </>
              ) : (
                <>
                  <Send className="mr-2 h-4 w-4" />
                  Publish to {selectedIds.size} Rate Card{selectedIds.size !== 1 ? 's' : ''}
                </>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
