'use client';

import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, HelpCircle } from 'lucide-react';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { toast } from '@kit/ui/sonner';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';

import { CreateUOMSchema, type CreateUOMData, UOMTypeEnum } from '../_lib/schema/uom-actions.schema';
import { createUOMAction } from '../_lib/uom-actions';

const UOM_TYPE_LABELS: Record<string, string> = {
  CONTAINER: 'Container',
  VOLUME: 'Volume',
  WEIGHT: 'Weight',
  DIMENSION: 'Dimension',
  PIECE: 'Piece',
  TIME: 'Time',
  PERCENTAGE: 'Percentage',
  SHIPMENT: 'Shipment',
};

const UOM_TYPE_DESCRIPTIONS: Record<string, string> = {
  CONTAINER: 'Container-based units (TEU, FEU)',
  VOLUME: 'Volume measurements (CBM, L, GAL)',
  WEIGHT: 'Weight measurements (KG, LB, MT)',
  DIMENSION: 'Length/dimension measurements (M, FT, IN)',
  PIECE: 'Count-based units (PCS, CTN, PLT)',
  TIME: 'Time-based units (HR, DAY)',
  PERCENTAGE: 'Percentage values (%)',
  SHIPMENT: 'Shipment-level charges (Per BL, Per Shipment)',
};

export function CreateUOMDialog() {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const form = useForm<CreateUOMData>({
    resolver: zodResolver(CreateUOMSchema),
    defaultValues: {
      uom_code: '',
      uom_name: '',
      description: '',
      uom_type: 'PIECE',
      base_unit: '',
      conversion_factor: 1.0,
    },
  });

  const onSubmit = (data: CreateUOMData) => {
    startTransition(async () => {
      try {
        await createUOMAction(data);

        toast.success('Unit of Measurement created successfully');
        form.reset();
        setOpen(false);
      } catch (error) {
        toast.error('Failed to create Unit of Measurement', {
          description: error instanceof Error ? error.message : 'An unexpected error occurred',
        });
      }
    });
  };

  const selectedType = form.watch('uom_type');

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="mr-2 h-4 w-4" />
          Add UOM
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Create Unit of Measurement</DialogTitle>
          <DialogDescription>
            Add a new unit of measurement to the global system. This will be available to all accounts.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="uom_code"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>UOM Code</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g., KG, CBM, TEU"
                        {...field}
                        onChange={(e) => field.onChange(e.target.value.toUpperCase())}
                      />
                    </FormControl>
                    <FormDescription>
                      Short code (max 10 chars)
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="uom_name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>UOM Name</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g., Kilogram, Cubic Meter"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      Full name
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="uom_type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>UOM Type</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a type" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {UOMTypeEnum.options.map((type) => (
                        <SelectItem key={type} value={type}>
                          {UOM_TYPE_LABELS[type]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription>
                    {selectedType ? UOM_TYPE_DESCRIPTIONS[selectedType] : 'Category of this unit'}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description (Optional)</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Additional details about this unit..."
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="base_unit"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Base Unit (Optional)</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g., KG for LB"
                        {...field}
                        onChange={(e) => field.onChange(e.target.value.toUpperCase())}
                      />
                    </FormControl>
                    <FormDescription>
                      Reference unit for conversion
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="conversion_factor"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="flex items-center gap-1">
                      Conversion Factor
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <HelpCircle className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                          </TooltipTrigger>
                          <TooltipContent className="max-w-xs">
                            <p className="font-medium mb-1">How conversion works:</p>
                            <p className="text-xs mb-2">value × factor = base unit value</p>
                            <p className="text-xs text-muted-foreground">
                              Examples:<br />
                              • LB → KG: factor 0.4536 (1 LB = 0.4536 KG)<br />
                              • MT → KG: factor 1000 (1 MT = 1000 KG)<br />
                              • FEU → TEU: factor 2 (1 FEU = 2 TEU)
                            </p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        step="0.000001"
                        placeholder="1.0"
                        {...field}
                        value={field.value || ''}
                        onChange={(e) => field.onChange(e.target.value ? Number(e.target.value) : undefined)}
                      />
                    </FormControl>
                    <FormDescription>
                      Multiply by this to get base unit
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? 'Creating...' : 'Create UOM'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
