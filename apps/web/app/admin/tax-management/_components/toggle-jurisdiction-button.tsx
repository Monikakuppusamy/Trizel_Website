'use client';

import { useTransition } from 'react';

import { toast } from '@kit/ui/sonner';

import { Button } from '@kit/ui/button';

import { toggleJurisdictionAction } from '../_lib/tax-actions';

interface ToggleJurisdictionButtonProps {
  id: string;
  isActive: boolean;
}

export function ToggleJurisdictionButton({
  id,
  isActive,
}: ToggleJurisdictionButtonProps) {
  const [isPending, startTransition] = useTransition();

  const handleToggle = () => {
    startTransition(async () => {
      try {
        const result = await toggleJurisdictionAction({
          id,
          is_active: !isActive,
        });

        if (result.success) {
          toast.success(
            `Jurisdiction ${isActive ? 'deactivated' : 'activated'} successfully`
          );
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to toggle jurisdiction'
        );
      }
    });
  };

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={handleToggle}
      disabled={isPending}
    >
      {isPending ? '...' : isActive ? 'Deactivate' : 'Activate'}
    </Button>
  );
}
