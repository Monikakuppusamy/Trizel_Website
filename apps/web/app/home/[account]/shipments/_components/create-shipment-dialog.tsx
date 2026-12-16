'use client';

import { useEffect, useState, useTransition } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Textarea } from '@kit/ui/textarea';
import { toast } from '@kit/ui/sonner';

import { LocationSearchSelect } from '../../rate-cards/_components/location-search-select';
import { createShipmentAction } from '../_lib/server/shipment-actions';
import { getLinkableCounterpartiesAction } from '../_lib/server/shipment-link-actions';
import type { Counterparty } from '../_lib/server/shipment-scope';
import { PoAutocompleteCombobox } from './po-autocomplete-combobox';

// Stable reference so LocationSearchSelect doesn't re-fetch each render.
const PORT_AIRPORT_TYPES = ['PORT', 'AIRPORT'];

// ----------------------------------------------------------------
// Zod schema for client-side validation
// ----------------------------------------------------------------

const CreateShipmentFormSchema = z.object({
  poNumber: z
    .string()
    .min(1, 'PO number is required')
    .max(50, 'PO number must be 50 characters or less'),
  orderPlacementDate: z
    .string()
    .min(1, 'Order placement date is required'),
  originLocationCode: z.string().max(20).optional(),
  destinationLocationCode: z.string().max(20).optional(),
  notes: z.string().optional(),
});

type CreateShipmentFormValues = z.infer<typeof CreateShipmentFormSchema>;

// ----------------------------------------------------------------
// Component
// ----------------------------------------------------------------

interface CreateShipmentDialogProps {
  accountId: string;
  onCreated: () => void; // Callback to refresh the shipment list
}

export function CreateShipmentDialog({ accountId, onCreated }: CreateShipmentDialogProps) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [selectedPoId, setSelectedPoId] = useState<string | null>(null);
  const [counterparties, setCounterparties] = useState<Counterparty[]>([]);
  const [selectedRelId, setSelectedRelId] = useState<string>('');

  // Load the linkable counterparties (LSPs/customers) when the dialog opens.
  useEffect(() => {
    if (!open) return;
    getLinkableCounterpartiesAction({ accountId }).then((res) => {
      if (res.success) setCounterparties(res.data);
    });
  }, [open, accountId]);

  const form = useForm<CreateShipmentFormValues>({
    resolver: zodResolver(CreateShipmentFormSchema),
    defaultValues: {
      poNumber: '',
      orderPlacementDate: '',
      originLocationCode: '',
      destinationLocationCode: '',
      notes: '',
    },
  });

  const onSubmit = (values: CreateShipmentFormValues) => {
    startTransition(async () => {
      try {
        const result = await createShipmentAction({
          accountId,
          poNumber: values.poNumber,
          orderPlacementDate: values.orderPlacementDate,
          originLocationCode: values.originLocationCode || undefined,
          destinationLocationCode: values.destinationLocationCode || undefined,
          notes: values.notes || undefined,
          purchaseOrderId: selectedPoId || undefined,
          vendorRelationshipId: selectedRelId || undefined,
        });

        toast.success(`Shipment ${result.po_number} created successfully`);
        form.reset();
        setSelectedPoId(null);
        setSelectedRelId('');
        setOpen(false);
        onCreated();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to create shipment';

        // Route business rule errors to the correct form field for inline display
        if (message.toLowerCase().includes('order placement date') && message.toLowerCase().includes('future')) {
          // BR-01: Future date — show on orderPlacementDate field
          form.setError('orderPlacementDate', { message });
        } else {
          // Generic error — show as toast
          toast.error(message);
        }
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" data-test="create-shipment-button">
          <Plus className="mr-2 h-4 w-4" />
          Create Shipment
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Create Shipment</DialogTitle>
          <DialogDescription>
            Enter the shipment details. PO number and order placement date are required.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="poNumber"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>PO Number *</FormLabel>
                  <FormControl>
                    <PoAutocompleteCombobox
                      accountId={accountId}
                      value={field.value}
                      selectedPoId={selectedPoId}
                      onValueChange={(poNumber, poId) => {
                        field.onChange(poNumber);
                        setSelectedPoId(poId);
                      }}
                      disabled={isPending}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="orderPlacementDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Order Placement Date *</FormLabel>
                  <FormControl>
                    <Input
                      type="date"
                      {...field}
                      disabled={isPending}
                      data-test="create-shipment-order-date"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="originLocationCode"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Origin Port</FormLabel>
                  <FormControl>
                    <LocationSearchSelect
                      value={field.value}
                      onChange={field.onChange}
                      locationTypes={PORT_AIRPORT_TYPES}
                      placeholder="Search port or airport…"
                      disabled={isPending}
                      accountId={accountId}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="destinationLocationCode"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Destination Port</FormLabel>
                  <FormControl>
                    <LocationSearchSelect
                      value={field.value}
                      onChange={field.onChange}
                      locationTypes={PORT_AIRPORT_TYPES}
                      placeholder="Search port or airport…"
                      disabled={isPending}
                      accountId={accountId}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Optional notes..."
                      rows={3}
                      {...field}
                      disabled={isPending}
                      data-test="create-shipment-notes"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {counterparties.length > 0 && (
              <FormItem>
                <FormLabel>Share with (optional)</FormLabel>
                <Select
                  value={selectedRelId}
                  onValueChange={setSelectedRelId}
                  disabled={isPending}
                >
                  <FormControl>
                    <SelectTrigger data-test="create-shipment-counterparty">
                      <SelectValue placeholder="Keep private (no counterparty)" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {counterparties.map((c) => (
                      <SelectItem key={c.relationshipId} value={c.relationshipId}>
                        {c.counterpartyName}
                        {c.role === 'lsp' ? ' (LSP)' : ' (Customer)'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormItem>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isPending}
                data-test="create-shipment-submit"
              >
                {isPending ? 'Creating...' : 'Create Shipment'}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
