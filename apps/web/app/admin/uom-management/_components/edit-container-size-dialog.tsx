'use client';

import { useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { Input } from '@kit/ui/input';
import { Textarea } from '@kit/ui/textarea';
import { Switch } from '@kit/ui/switch';
import { toast } from '@kit/ui/sonner';

import { UpdateContainerSizeSchema, type UpdateContainerSizeData } from '../_lib/schema/uom-actions.schema';
import { updateContainerSizeAction, type ContainerSize } from '../_lib/uom-actions';

interface EditContainerSizeDialogProps {
  containerSize: ContainerSize;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditContainerSizeDialog({ containerSize, open, onOpenChange }: EditContainerSizeDialogProps) {
  const [isPending, startTransition] = useTransition();

  const form = useForm<UpdateContainerSizeData>({
    resolver: zodResolver(UpdateContainerSizeSchema),
    defaultValues: {
      id: containerSize.id,
      size_code: containerSize.size_code,
      description: containerSize.description,
      length_feet: containerSize.length_feet || undefined,
      width_feet: containerSize.width_feet || undefined,
      height_feet: containerSize.height_feet || undefined,
      teu_factor: containerSize.teu_factor || undefined,
      is_active: containerSize.is_active,
    },
  });

  const onSubmit = (data: UpdateContainerSizeData) => {
    startTransition(async () => {
      try {
        await updateContainerSizeAction(data);
        
        toast.success('Container size updated successfully');
        onOpenChange(false);
      } catch (error) {
        toast.error('Failed to update container size', {
          description: error instanceof Error ? error.message : 'An unexpected error occurred',
        });
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Edit Container Size</DialogTitle>
          <DialogDescription>
            Update the container size details.
          </DialogDescription>
        </DialogHeader>
        
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="size_code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Size Code</FormLabel>
                  <FormControl>
                    <Input 
                      {...field} 
                      onChange={(e) => field.onChange(e.target.value.toUpperCase())}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Textarea {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="length_feet"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Length (feet)</FormLabel>
                    <FormControl>
                      <Input 
                        type="number" 
                        {...field}
                        value={field.value || ''}
                        onChange={(e) => field.onChange(e.target.value ? Number(e.target.value) : undefined)}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="height_feet"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Height (feet)</FormLabel>
                    <FormControl>
                      <Input 
                        type="number" 
                        {...field}
                        value={field.value || ''}
                        onChange={(e) => field.onChange(e.target.value ? Number(e.target.value) : undefined)}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="teu_factor"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>TEU Factor</FormLabel>
                  <FormControl>
                    <Input 
                      type="number" 
                      step="0.1"
                      {...field}
                      value={field.value || ''}
                      onChange={(e) => field.onChange(e.target.value ? Number(e.target.value) : undefined)}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="is_active"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
                  <div className="space-y-0.5">
                    <FormLabel>Active Status</FormLabel>
                    <FormDescription>
                      Whether this container size is available for use
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? 'Updating...' : 'Update Container Size'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}