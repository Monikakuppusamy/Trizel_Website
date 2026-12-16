'use client';

import { useState } from 'react';
import { AlertTriangle, Bell, BellOff, FileText, Users } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Checkbox } from '@kit/ui/checkbox';
import { Label } from '@kit/ui/label';
import { Separator } from '@kit/ui/separator';

export interface AffectedRateCard {
  id: string;
  name: string;
  vendor_name: string | null;
  linked_charges_count: number;
  is_linked: boolean;
}

interface TemplateUpdateImpactDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templateName: string;
  nextVersionNumber: number;
  changeSummary: string;
  affectedRateCards: AffectedRateCard[];
  affectedUsersCount: number;
  onSaveWithNotify: () => void;
  onSaveWithoutNotify: () => void;
  onCancel: () => void;
  isPending?: boolean;
}

export function TemplateUpdateImpactDialog({
  open,
  onOpenChange,
  templateName,
  nextVersionNumber,
  changeSummary,
  affectedRateCards,
  affectedUsersCount,
  onSaveWithNotify,
  onSaveWithoutNotify,
  onCancel,
  isPending = false,
}: TemplateUpdateImpactDialogProps) {
  const [notifyUsers, setNotifyUsers] = useState(true);

  const linkedRateCards = affectedRateCards.filter(rc => rc.is_linked);

  const handleSave = () => {
    if (notifyUsers && affectedUsersCount > 0) {
      onSaveWithNotify();
    } else {
      onSaveWithoutNotify();
    }
    onOpenChange(false);
  };

  const handleCancel = () => {
    onCancel();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-blue-500" />
            Save Template Changes
          </DialogTitle>
          <DialogDescription>
            Review the impact of your changes before saving
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Version Info */}
          <div className="rounded-lg border p-4 bg-muted/50">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">New Version</span>
              <Badge variant="secondary">v{nextVersionNumber}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">{changeSummary}</p>
          </div>

          {/* Affected Rate Cards */}
          {affectedRateCards.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-sm font-medium flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                Affected Rate Cards ({linkedRateCards.length})
              </h4>

              {linkedRateCards.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No rate cards will be automatically updated. All related rate cards have overridden charges.
                </p>
              ) : (
                <>
                  <p className="text-xs text-muted-foreground">
                    These rate cards have charges linked to this template:
                  </p>
                  <div className="max-h-[150px] overflow-y-auto space-y-1">
                    {linkedRateCards.slice(0, 5).map((rc) => (
                      <div
                        key={rc.id}
                        className="text-xs bg-background rounded px-2 py-1 flex justify-between"
                      >
                        <span>{rc.name}</span>
                        <span className="text-muted-foreground">
                          {rc.linked_charges_count} linked charge{rc.linked_charges_count > 1 ? 's' : ''}
                        </span>
                      </div>
                    ))}
                    {linkedRateCards.length > 5 && (
                      <p className="text-xs text-muted-foreground text-center py-1">
                        + {linkedRateCards.length - 5} more
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          <Separator />

          {/* Notification Option */}
          {affectedUsersCount > 0 && (
            <div className="flex items-start space-x-3">
              <Checkbox
                id="notify"
                checked={notifyUsers}
                onCheckedChange={(checked) => setNotifyUsers(checked === true)}
              />
              <div className="flex-1">
                <Label htmlFor="notify" className="text-sm font-medium flex items-center gap-2 cursor-pointer">
                  {notifyUsers ? (
                    <Bell className="h-4 w-4 text-blue-500" />
                  ) : (
                    <BellOff className="h-4 w-4 text-muted-foreground" />
                  )}
                  Notify affected users
                </Label>
                <p className="text-xs text-muted-foreground mt-1">
                  <Users className="h-3 w-3 inline mr-1" />
                  {affectedUsersCount} user{affectedUsersCount > 1 ? 's' : ''} will be notified
                </p>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleCancel}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={isPending}
          >
            {isPending ? 'Saving...' : 'Save Changes'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
