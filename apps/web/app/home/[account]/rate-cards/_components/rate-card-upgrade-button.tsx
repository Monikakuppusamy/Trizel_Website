'use client';

import { useState, useTransition } from 'react';
import { RefreshCw, AlertTriangle, Check } from 'lucide-react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@kit/ui/alert-dialog';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';

interface RateCardUpgradeButtonProps {
  rateCardId: string;
  rateCardName: string;
  templateId: string;
  templateName: string;
  currentVersion: number;
  latestVersion: number;
  linkedChargesCount: number;
  onUpgradeComplete?: () => void;
}

export function RateCardUpgradeButton({
  rateCardId,
  rateCardName,
  templateId,
  templateName,
  currentVersion,
  latestVersion,
  linkedChargesCount,
  onUpgradeComplete,
}: RateCardUpgradeButtonProps) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const needsUpgrade = latestVersion > currentVersion;

  const handleUpgrade = async () => {
    startTransition(async () => {
      try {
        const response = await fetch(`/api/rate-cards/${rateCardId}/upgrade-template`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            templateId,
            targetVersion: latestVersion,
          }),
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || 'Failed to upgrade rate card');
        }

        toast.success('Rate card upgraded successfully', {
          description: `Updated to template v${latestVersion}`,
        });

        setOpen(false);
        onUpgradeComplete?.();
      } catch (error) {
        toast.error('Failed to upgrade rate card', {
          description: error instanceof Error ? error.message : 'An unexpected error occurred',
        });
      }
    });
  };

  if (!needsUpgrade) {
    return (
      <Badge variant="outline" className="gap-1 text-green-600 border-green-200 bg-green-50">
        <Check className="h-3 w-3" />
        Up to date (v{currentVersion})
      </Badge>
    );
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2 text-amber-600 border-amber-200 hover:bg-amber-50">
          <RefreshCw className="h-4 w-4" />
          Upgrade to v{latestVersion}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            Upgrade Rate Card Template
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3">
              <p>
                You are about to upgrade <strong>{rateCardName}</strong> to use
                the latest version of template <strong>{templateName}</strong>.
              </p>

              <div className="rounded-lg border p-3 bg-muted/50 space-y-2">
                <div className="flex justify-between text-sm">
                  <span>Current Version:</span>
                  <Badge variant="outline">v{currentVersion}</Badge>
                </div>
                <div className="flex justify-between text-sm">
                  <span>New Version:</span>
                  <Badge variant="default">v{latestVersion}</Badge>
                </div>
                <div className="flex justify-between text-sm">
                  <span>Linked Charges:</span>
                  <span className="font-medium">{linkedChargesCount}</span>
                </div>
              </div>

              <p className="text-sm text-amber-600">
                This will update all {linkedChargesCount} linked charge{linkedChargesCount !== 1 ? 's' : ''} to
                match the latest template version. Charges that have been overridden
                will not be affected.
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              handleUpgrade();
            }}
            disabled={isPending}
            className="bg-amber-600 hover:bg-amber-700"
          >
            {isPending ? (
              <>
                <Spinner className="mr-2 h-4 w-4" />
                Upgrading...
              </>
            ) : (
              <>
                <RefreshCw className="mr-2 h-4 w-4" />
                Upgrade Now
              </>
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

interface TemplateVersionStatusProps {
  currentVersion: number;
  latestVersion: number;
  showUpgradeAvailable?: boolean;
}

export function TemplateVersionStatus({
  currentVersion,
  latestVersion,
  showUpgradeAvailable = true,
}: TemplateVersionStatusProps) {
  const needsUpgrade = latestVersion > currentVersion;

  if (!needsUpgrade) {
    return (
      <Badge variant="outline" className="gap-1 text-green-600 border-green-200 bg-green-50">
        <Check className="h-3 w-3" />
        v{currentVersion}
      </Badge>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Badge variant="outline" className="text-muted-foreground">
        v{currentVersion}
      </Badge>
      {showUpgradeAvailable && (
        <Badge variant="outline" className="gap-1 text-amber-600 border-amber-200 bg-amber-50">
          <RefreshCw className="h-3 w-3" />
          v{latestVersion} available
        </Badge>
      )}
    </div>
  );
}
