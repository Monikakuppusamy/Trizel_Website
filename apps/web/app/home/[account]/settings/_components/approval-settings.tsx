'use client';

import { useState, useTransition } from 'react';
import { Clock } from 'lucide-react';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';

import { updateApprovalSettingsAction } from '../_lib/server/settings-actions';

interface ApprovalSettingsProps {
  accountId: string;
  currentSettings: {
    approval_link_validity_hours: number;
  };
}

export function ApprovalSettings({ accountId, currentSettings }: ApprovalSettingsProps) {
  const [validityHours, setValidityHours] = useState(
    currentSettings.approval_link_validity_hours || 48
  );
  const [isPending, startTransition] = useTransition();

  const handleSave = () => {
    if (validityHours < 1 || validityHours > 168) {
      toast.error('Validity hours must be between 1 and 168 (1 week)');
      return;
    }

    startTransition(async () => {
      try {
        await updateApprovalSettingsAction({
          accountId,
          settings: {
            approval_link_validity_hours: validityHours,
          },
        });

        toast.success('Approval settings updated successfully');
      } catch (error) {
        toast.error('Failed to update approval settings');
        console.error('Error updating approval settings:', error);
      }
    });
  };

  const hasChanges = validityHours !== currentSettings.approval_link_validity_hours;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Clock className="h-5 w-5" />
          <CardTitle>Approval Settings</CardTitle>
        </div>
        <CardDescription>
          Configure settings for invoice approval requests
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        <div className="space-y-2">
          <Label htmlFor="validity-hours">
            Approval Link Validity (hours)
          </Label>
          <div className="flex items-center gap-2">
            <Input
              id="validity-hours"
              type="number"
              min="1"
              max="168"
              value={validityHours}
              onChange={(e) => setValidityHours(parseInt(e.target.value) || 48)}
              className="w-32"
              disabled={isPending}
            />
            <span className="text-sm text-muted-foreground">
              hours (max 168)
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            How long approval links sent to external approvers remain valid.
            Links expire after this duration.
          </p>
        </div>

        <div className="rounded-lg bg-muted p-4 space-y-2">
          <h4 className="text-sm font-medium">Link Validity Examples</h4>
          <div className="text-sm text-muted-foreground space-y-1">
            <p>• 24 hours = 1 day</p>
            <p>• 48 hours = 2 days (default)</p>
            <p>• 72 hours = 3 days</p>
            <p>• 168 hours = 1 week (maximum)</p>
          </div>
        </div>
      </CardContent>

      <CardFooter>
        <Button
          onClick={handleSave}
          disabled={isPending || !hasChanges}
          className="ml-auto"
        >
          {isPending ? (
            <>
              <Spinner className="mr-2 h-4 w-4" />
              Saving...
            </>
          ) : (
            'Save Changes'
          )}
        </Button>
      </CardFooter>
    </Card>
  );
}