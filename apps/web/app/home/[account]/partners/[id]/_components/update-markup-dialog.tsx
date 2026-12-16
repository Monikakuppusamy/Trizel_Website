'use client';

import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Button } from '@kit/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { Slider } from '@kit/ui/slider';
import { RadioGroup, RadioGroupItem } from '@kit/ui/radio-group';
import { Input } from '@kit/ui/input';
import { toast } from '@kit/ui/sonner';
import { getSupabaseClient } from '@kit/supabase/client';

const UpdateMarkupSchema = z.object({
  markupType: z.enum(['percentage', 'fixed']),
  markupValue: z.number().min(0).max(100),
});

interface UpdateMarkupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  relationship: any;
  onSuccess: () => void;
}

export function UpdateMarkupDialog({
  open,
  onOpenChange,
  relationship,
  onSuccess
}: UpdateMarkupDialogProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<z.infer<typeof UpdateMarkupSchema>>({
    resolver: zodResolver(UpdateMarkupSchema),
    defaultValues: {
      markupType: relationship.markup_type || 'percentage',
      markupValue: relationship.markup_type === 'percentage' 
        ? (relationship.markup_percentage * 100) 
        : relationship.markup_percentage,
    },
  });

  const onSubmit = async (values: z.infer<typeof UpdateMarkupSchema>) => {
    setIsSubmitting(true);
    
    try {
      const supabase = getSupabaseClient();
      
      const markupPercentage = values.markupType === 'percentage'
        ? values.markupValue / 100
        : values.markupValue;

      const { error } = await supabase
        .from('subcontractor_relationships')
        .update({
          markup_type: values.markupType,
          markup_percentage: markupPercentage,
          updated_at: new Date().toISOString(),
        })
        .eq('id', relationship.id);

      if (error) throw error;

      toast.success('Markup updated successfully');
      onSuccess();
      onOpenChange(false);
    } catch (error) {
      console.error('Error updating markup:', error);
      toast.error('Failed to update markup');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Update Markup</DialogTitle>
          <DialogDescription>
            Adjust the markup percentage for {relationship.subcontractor_account.name}.
            This will apply to all future rate cards and invoices.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="markupType"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Markup Type</FormLabel>
                  <FormControl>
                    <RadioGroup
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                      className="flex flex-col space-y-1"
                    >
                      <FormItem className="flex items-center space-x-3 space-y-0">
                        <FormControl>
                          <RadioGroupItem value="percentage" />
                        </FormControl>
                        <FormLabel className="font-normal">
                          Percentage markup
                        </FormLabel>
                      </FormItem>
                      <FormItem className="flex items-center space-x-3 space-y-0">
                        <FormControl>
                          <RadioGroupItem value="fixed" />
                        </FormControl>
                        <FormLabel className="font-normal">
                          Fixed amount per shipment
                        </FormLabel>
                      </FormItem>
                    </RadioGroup>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="markupValue"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    {form.watch('markupType') === 'percentage' 
                      ? 'Markup Percentage' 
                      : 'Fixed Markup Amount ($)'
                    }
                  </FormLabel>
                  <FormControl>
                    {form.watch('markupType') === 'percentage' ? (
                      <div className="space-y-3">
                        <Slider
                          min={0}
                          max={100}
                          step={5}
                          value={[field.value]}
                          onValueChange={([value]) => field.onChange(value)}
                          className="w-full"
                        />
                        <div className="flex justify-between text-sm text-muted-foreground">
                          <span>0%</span>
                          <span className="font-medium text-foreground">
                            {field.value}%
                          </span>
                          <span>100%</span>
                        </div>
                      </div>
                    ) : (
                      <Input
                        type="number"
                        min={0}
                        step={0.01}
                        {...field}
                        onChange={(e) => field.onChange(parseFloat(e.target.value))}
                      />
                    )}
                  </FormControl>
                  <FormDescription>
                    {form.watch('markupType') === 'percentage'
                      ? 'The percentage that will be added to all subcontractor rates'
                      : 'The fixed amount that will be added to each shipment'
                    }
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Updating...' : 'Update Markup'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}