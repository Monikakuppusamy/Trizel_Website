'use client';

import { useTransition } from 'react';

import { toast } from '@kit/ui/sonner';

import { Button } from '@kit/ui/button';

import { toggleTaxTypeAction } from '../_lib/tax-actions';

interface ToggleTaxTypeButtonProps {
  id: string;
  isActive: boolean;
}

export function ToggleTaxTypeButton({
  id,
  isActive,
}: ToggleTaxTypeButtonProps) {
  const [isPending, startTransition] = useTransition();

  const handleToggle = () => {
    startTransition(async () => {
      try {
        const result = await toggleTaxTypeAction({
          id,
          is_active: !isActive,
        });

        if (result.success) {
          toast.success(
            `Tax type ${isActive ? 'deactivated' : 'activated'} successfully`
          );
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to toggle tax type'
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
