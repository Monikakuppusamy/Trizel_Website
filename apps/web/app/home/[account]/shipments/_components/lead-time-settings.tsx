'use client';

import { useState, useTransition, useEffect } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import { Settings } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@kit/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { Input } from '@kit/ui/input';
import { toast } from '@kit/ui/sonner';

import {
  getOrCreateLeadTimeConfigAction,
  updateLeadTimeConfigAction,
} from '../_lib/server/lead-time-actions';

// ----------------------------------------------------------------
// Schema
// ----------------------------------------------------------------

const LeadTimeFormSchema = z.object({
  originDays: z.coerce.number().int().min(1).max(365),
  p2pDays: z.coerce.number().int().min(1).max(365).nullable(),
  destinationDays: z.coerce.number().int().min(1).max(365),
  riskThresholdDays: z.coerce.number().int().min(1).max(90),
  laneOrigin: z.string().max(10).optional(),
  laneDestination: z.string().max(10).optional(),
});

type LeadTimeFormValues = z.infer<typeof LeadTimeFormSchema>;

// ----------------------------------------------------------------
// Props
// ----------------------------------------------------------------

interface LeadTimeSettingsDialogProps {
  accountId: string;
}

// ----------------------------------------------------------------
// Component
// ----------------------------------------------------------------

export function LeadTimeSettingsDialog({ accountId }: LeadTimeSettingsDialogProps) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [isLoading, setIsLoading] = useState(false);

  const form = useForm<LeadTimeFormValues>({
    resolver: zodResolver(LeadTimeFormSchema),
    defaultValues: {
      originDays: 21,
      p2pDays: null,
      destinationDays: 7,
      riskThresholdDays: 7,
      laneOrigin: '',
      laneDestination: '',
    },
  });

  // Load current config when dialog opens
  useEffect(() => {
    if (!open) return;

    // eslint-disable-next-line react-hooks/set-state-in-effect -- Loading config when dialog opens
    setIsLoading(true);
    getOrCreateLeadTimeConfigAction({ accountId })
      .then((config) => {
        form.reset({
          originDays: config.origin_days,
          p2pDays: config.p2p_days,
          destinationDays: config.destination_days,
          riskThresholdDays: config.risk_threshold_days,
          laneOrigin: config.lane_origin ?? '',
          laneDestination: config.lane_destination ?? '',
        });
      })
      .catch(() => {
        toast.error('Failed to load lead time settings');
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [open, accountId, form]);

  // Submit handler
  const onSubmit = (values: LeadTimeFormValues) => {
    startTransition(async () => {
      try {
        const result = await updateLeadTimeConfigAction({
          accountId,
          originDays: values.originDays,
          p2pDays: values.p2pDays,
          destinationDays: values.destinationDays,
          riskThresholdDays: values.riskThresholdDays,
          laneOrigin: values.laneOrigin || undefined,
          laneDestination: values.laneDestination || undefined,
        });

        if (result.success) {
          toast.success(
            `Lead time benchmarks updated. ${result.updatedCount} shipments recalculated.`,
          );
          setOpen(false);
        }
      } catch {
        toast.error('Failed to save lead time settings');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          data-test="lead-time-settings-btn"
        >
          <Settings className="mr-2 h-4 w-4" />
          Settings
        </Button>
      </DialogTrigger>

      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Lead Time Benchmarks</DialogTitle>
          <DialogDescription>
            Saving will recalculate target delivery dates and at-risk flags for all shipments
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <span className="text-muted-foreground text-sm">Loading...</span>
          </div>
        ) : (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                {/* Origin Days */}
                <FormField
                  control={form.control}
                  name="originDays"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Origin Days</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          min={1}
                          max={365}
                          data-test="origin-days-input"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* P2P Days */}
                <FormField
                  control={form.control}
                  name="p2pDays"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>P2P Days</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          min={1}
                          max={365}
                          placeholder="Optional"
                          data-test="p2p-days-input"
                          value={field.value ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            field.onChange(val === '' ? null : Number(val));
                          }}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Destination Days */}
                <FormField
                  control={form.control}
                  name="destinationDays"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Destination Days</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          min={1}
                          max={365}
                          data-test="destination-days-input"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Risk Threshold Days */}
                <FormField
                  control={form.control}
                  name="riskThresholdDays"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Risk Threshold Days</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          min={1}
                          max={90}
                          data-test="risk-threshold-days-input"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Lane Origin */}
                <FormField
                  control={form.control}
                  name="laneOrigin"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Lane Origin</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="e.g. SHA"
                          maxLength={10}
                          data-test="lane-origin-input"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Lane Destination */}
                <FormField
                  control={form.control}
                  name="laneDestination"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Lane Destination</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="e.g. AUMEL"
                          maxLength={10}
                          data-test="lane-destination-input"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Footer buttons */}
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setOpen(false)}
                  disabled={isPending}
                  data-test="lead-time-cancel-btn"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isPending}
                  data-test="lead-time-save-btn"
                >
                  {isPending ? 'Saving...' : 'Save'}
                </Button>
              </div>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}
