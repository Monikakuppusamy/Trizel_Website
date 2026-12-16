'use client';

import { useState, useTransition } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';
import {
  CheckCircle,
  AlertCircle,
  Edit2,
  Save,
  X,
  Plus,
  Trash2,
  FileText,
} from 'lucide-react';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { If } from '@kit/ui/if';
import { Trans } from '@kit/ui/trans';
import {
  ExtractedDataSchema,
  type ExtractedData,
  type ExtractedLineItem,
} from '../_lib/schemas/extraction-confirmation.schema';
import { confirmExtractionAction, saveDraftAction } from '../_lib/server/extraction-actions';

interface ExtractionPreviewProps {
  invoiceId: string;
  accountId: string;
  extractedData: ExtractedData;
  fileName?: string;
  onConfirmSuccess?: () => void;
  onCancel?: () => void;
}

/**
 * Extraction Preview Component
 * Displays AI-extracted invoice data with edit capabilities
 * Allows users to confirm or correct extracted information before validation
 */
export function ExtractionPreview({
  invoiceId,
  accountId,
  extractedData,
  fileName,
  onConfirmSuccess,
  onCancel,
}: ExtractionPreviewProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [isPending, startTransition] = useTransition();

  const form = useForm<ExtractedData>({
    resolver: zodResolver(ExtractedDataSchema),
    defaultValues: extractedData,
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'line_items',
  });

  const handleConfirm = (data: ExtractedData) => {
    startTransition(async () => {
      try {
        const resultPromise = confirmExtractionAction({
          invoiceId,
          accountId,
          confirmedData: data,
          isDraft: false,
        });

        await toast.promise(resultPromise, {
          loading: 'Confirming invoice data...',
          success: 'Invoice data confirmed successfully!',
          error: 'Failed to confirm invoice data',
        }).unwrap();

        // Action succeeded, update UI
        setIsEditing(false);
        onConfirmSuccess?.();
      } catch (error) {
        console.error('Error confirming extraction:', error);
      }
    });
  };

  const handleSaveDraft = () => {
    startTransition(async () => {
      try {
        const data = form.getValues();

        await toast.promise(
          saveDraftAction({
            invoiceId,
            accountId,
            draftData: data,
          }),
          {
            loading: 'Saving draft...',
            success: 'Draft saved successfully',
            error: 'Failed to save draft',
          }
        ).unwrap();
      } catch (error) {
        console.error('Error saving draft:', error);
      }
    });
  };

  const addLineItem = () => {
    append({
      description: '',
      quantity: 0,
      rate: 0,
      amount: 0,
    });
  };

  const calculateAmount = (index: number) => {
    const quantity = form.watch(`line_items.${index}.quantity`);
    const rate = form.watch(`line_items.${index}.rate`);
    const amount = quantity * rate;
    form.setValue(`line_items.${index}.amount`, amount);
  };

  const calculateTotalAmount = () => {
    const lineItems = form.watch('line_items');
    const total = lineItems.reduce((sum, item) => sum + (item.amount || 0), 0);
    form.setValue('total_amount', total);
  };

  return (
    <Card className="w-full">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Review Extracted Invoice Data
            </CardTitle>
            <CardDescription>
              {fileName && <span className="text-sm">File: {fileName}</span>}
              <br />
              Review and correct any errors in the AI-extracted data before confirming
            </CardDescription>
          </div>
          <Badge variant={isEditing ? 'default' : 'secondary'}>
            {isEditing ? 'Editing' : 'Review Mode'}
          </Badge>
        </div>
      </CardHeader>

      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleConfirm)} className="space-y-6">
            {/* Invoice Header Information */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold">Invoice Information</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="invoice_number"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Invoice Number <span className="text-red-500">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          disabled={!isEditing || isPending}
                          placeholder="INV-2024-001"
                          data-test="invoice-number-input"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="invoice_date"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Invoice Date <span className="text-red-500">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          type="date"
                          disabled={!isEditing || isPending}
                          data-test="invoice-date-input"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="bol_number"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>BOL Number</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          value={field.value || ''}
                          disabled={!isEditing || isPending}
                          placeholder="BOL123456"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="bol_date"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>BOL Date</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          value={field.value || ''}
                          type="date"
                          disabled={!isEditing || isPending}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="booking_date"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Booking Date</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          value={field.value || ''}
                          type="date"
                          disabled={!isEditing || isPending}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="carrier_name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Carrier Name</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          value={field.value || ''}
                          disabled={!isEditing || isPending}
                          placeholder="Carrier XYZ"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="origin"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Origin</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          value={field.value || ''}
                          disabled={!isEditing || isPending}
                          placeholder="Port/Location"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="destination"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Destination</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          value={field.value || ''}
                          disabled={!isEditing || isPending}
                          placeholder="Port/Location"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="currency"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Currency <span className="text-red-500">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          disabled={!isEditing || isPending}
                          placeholder="USD"
                          maxLength={3}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="total_amount"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Total Amount <span className="text-red-500">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          type="number"
                          step="0.01"
                          disabled={!isEditing || isPending}
                          onChange={(e) => field.onChange(parseFloat(e.target.value))}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold">
                  Line Items <span className="text-red-500">*</span>
                </h3>
                <If condition={isEditing && !isPending}>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addLineItem}
                    data-test="add-line-item-button"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Add Line Item
                  </Button>
                </If>
              </div>

              <div className="space-y-3">
                {fields.map((field, index) => (
                  <Card key={field.id} className="p-4">
                    <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                      <div className="md:col-span-2">
                        <Label htmlFor={`line_items.${index}.description`}>
                          Description <span className="text-red-500">*</span>
                        </Label>
                        <Input
                          {...form.register(`line_items.${index}.description`)}
                          disabled={!isEditing || isPending}
                          placeholder="Service description"
                        />
                        {form.formState.errors.line_items?.[index]?.description && (
                          <p className="text-sm text-red-500 mt-1">
                            {form.formState.errors.line_items[index]?.description?.message}
                          </p>
                        )}
                      </div>

                      <div>
                        <Label htmlFor={`line_items.${index}.quantity`}>
                          Quantity <span className="text-red-500">*</span>
                        </Label>
                        <Input
                          {...form.register(`line_items.${index}.quantity`, {
                            valueAsNumber: true,
                          })}
                          type="number"
                          step="0.01"
                          disabled={!isEditing || isPending}
                          onChange={(e) => {
                            form.setValue(`line_items.${index}.quantity`, parseFloat(e.target.value));
                            calculateAmount(index);
                            calculateTotalAmount();
                          }}
                        />
                      </div>

                      <div>
                        <Label htmlFor={`line_items.${index}.rate`}>
                          Rate <span className="text-red-500">*</span>
                        </Label>
                        <Input
                          {...form.register(`line_items.${index}.rate`, {
                            valueAsNumber: true,
                          })}
                          type="number"
                          step="0.01"
                          disabled={!isEditing || isPending}
                          onChange={(e) => {
                            form.setValue(`line_items.${index}.rate`, parseFloat(e.target.value));
                            calculateAmount(index);
                            calculateTotalAmount();
                          }}
                        />
                      </div>

                      <div className="flex items-end gap-2">
                        <div className="flex-1">
                          <Label htmlFor={`line_items.${index}.amount`}>Amount</Label>
                          <Input
                            {...form.register(`line_items.${index}.amount`, {
                              valueAsNumber: true,
                            })}
                            type="number"
                            step="0.01"
                            disabled={true}
                          />
                        </div>
                        <If condition={isEditing && !isPending && fields.length > 1}>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              remove(index);
                              calculateTotalAmount();
                            }}
                            data-test={`remove-line-item-${index}`}
                          >
                            <Trash2 className="h-4 w-4 text-red-500" />
                          </Button>
                        </If>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-between pt-6 border-t">
              <div className="flex gap-2">
                <If condition={!isEditing}>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsEditing(true)}
                    disabled={isPending}
                    data-test="edit-extraction-button"
                  >
                    <Edit2 className="h-4 w-4 mr-2" />
                    Edit
                  </Button>
                </If>
                <If condition={isEditing}>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleSaveDraft}
                    disabled={isPending}
                    data-test="save-draft-button"
                  >
                    <Save className="h-4 w-4 mr-2" />
                    Save Draft
                  </Button>
                </If>
              </div>

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={onCancel}
                  disabled={isPending}
                >
                  <X className="h-4 w-4 mr-2" />
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isPending}
                  data-test="confirm-extraction-button"
                >
                  <CheckCircle className="h-4 w-4 mr-2" />
                  {isPending ? 'Confirming...' : 'Confirm & Proceed'}
                </Button>
              </div>
            </div>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
