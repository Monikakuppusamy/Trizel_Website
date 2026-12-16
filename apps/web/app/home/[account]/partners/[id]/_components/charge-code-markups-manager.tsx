'use client';

import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Save, Trash2, Edit3 } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';
import { Badge } from '@kit/ui/badge';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@kit/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@kit/ui/form';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import { toast } from '@kit/ui/sonner';

// Types
interface ChargeCode {
  id: string;
  charge_code: number;
  charge_name: string;
  description?: string;
  category: string;
  segment: string;
}

interface ChargeCodeMarkup {
  id?: string;
  charge_code_id: string;
  markup_percentage: number;
  markup_type: 'percentage' | 'fixed' | 'none';
  fixed_markup_amount?: number;
  minimum_markup_amount?: number;
  maximum_markup_amount?: number;
  is_active: boolean;
  // Populated from join (matching view column names)
  charge_code?: number;
  charge_name?: string;
  charge_description?: string;
  charge_category?: string;
  charge_segment?: string;
  // Alternative names to match direct table access
  category?: string;
  segment?: string;
}

interface SubcontractorRelationship {
  id: string;
  subcontractor_account_id: string;
  primary_lsp_account_id: string;
  markup_percentage: number;
  markup_type: string;
}

// Schemas
const ChargeCodeMarkupSchema = z.object({
  charge_code_id: z.string().uuid(),
  markup_percentage: z.coerce.number().min(-100).max(1000),
  markup_type: z.enum(['percentage', 'fixed', 'none']),
  fixed_markup_amount: z.coerce.number().min(0).optional(),
  minimum_markup_amount: z.coerce.number().min(0).optional(),
  maximum_markup_amount: z.coerce.number().min(0).optional(),
});

interface ChargeCodeMarkupsManagerProps {
  relationship: SubcontractorRelationship;
  accountId: string;
}

export function ChargeCodeMarkupsManager({ 
  relationship, 
  accountId 
}: ChargeCodeMarkupsManagerProps) {
  const supabase = useSupabase();
  const [chargeCodes, setChargeCodes] = useState<ChargeCode[]>([]);
  const [markups, setMarkups] = useState<ChargeCodeMarkup[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [editingMarkup, setEditingMarkup] = useState<ChargeCodeMarkup | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const form = useForm<z.infer<typeof ChargeCodeMarkupSchema>>({
    resolver: zodResolver(ChargeCodeMarkupSchema),
    defaultValues: {
      markup_type: 'percentage',
      markup_percentage: 0,
      fixed_markup_amount: 0,
    },
  });

  // Load charge codes and existing markups
  useEffect(() => {
    loadData();
  }, [relationship.id]);

  const loadData = async () => {
    setIsLoading(true);
    try {
      // Load all charge codes
      const { data: chargeCodesData, error: chargeCodesError } = await supabase
        .from('charge_codes')
        .select('id, charge_code, charge_name, description, category, segment')
        .eq('is_active', true)
        .order('charge_code');

      if (chargeCodesError) throw chargeCodesError;

      // Load existing markups for this relationship
      const { data: markupsData, error: markupsError } = await supabase
        .from('subcontractor_charge_markups_view')
        .select(`
          id,
          charge_code_id,
          markup_percentage,
          markup_type,
          fixed_markup_amount,
          minimum_markup_amount,
          maximum_markup_amount,
          is_active,
          charge_code,
          charge_name,
          charge_description,
          charge_category,
          charge_segment
        `)
        .eq('subcontractor_relationship_id', relationship.id)
        .eq('is_active', true);

      if (markupsError) throw markupsError;

      setChargeCodes((chargeCodesData || []) as any);
      setMarkups((markupsData || []) as any);
    } catch (error) {
      console.error('Error loading data:', error);
      toast.error('Failed to load charge codes and markups');
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddMarkup = () => {
    setEditingMarkup(null);
    form.reset({
      markup_type: 'percentage',
      markup_percentage: relationship.markup_percentage * 100, // Default to relationship markup
      fixed_markup_amount: 0,
    });
    setIsDialogOpen(true);
  };

  const handleEditMarkup = (markup: ChargeCodeMarkup) => {
    setEditingMarkup(markup);
    form.reset({
      charge_code_id: markup.charge_code_id,
      markup_percentage: markup.markup_percentage,
      markup_type: markup.markup_type,
      fixed_markup_amount: markup.fixed_markup_amount || 0,
      minimum_markup_amount: markup.minimum_markup_amount || undefined,
      maximum_markup_amount: markup.maximum_markup_amount || undefined,
    });
    setIsDialogOpen(true);
  };

  const handleDeleteMarkup = async (markupId: string) => {
    try {
      setIsSaving(true);
      
      const { error } = await supabase
        .from('subcontractor_charge_code_markups')
        .update({ is_active: false })
        .eq('id', markupId);

      if (error) throw error;

      toast.success('Markup removed successfully');
      await loadData(); // Reload to show updated list
    } catch (error) {
      console.error('Error deleting markup:', error);
      toast.error('Failed to remove markup');
    } finally {
      setIsSaving(false);
    }
  };

  const onSubmit = async (values: z.infer<typeof ChargeCodeMarkupSchema>) => {
    try {
      setIsSaving(true);

      if (editingMarkup) {
        // Update existing markup
        const { error } = await supabase
          .from('subcontractor_charge_code_markups')
          .update({
            markup_percentage: values.markup_percentage,
            markup_type: values.markup_type,
            fixed_markup_amount: values.fixed_markup_amount,
            minimum_markup_amount: values.minimum_markup_amount,
            maximum_markup_amount: values.maximum_markup_amount,
          })
          .eq('id', editingMarkup.id!);

        if (error) throw error;
        toast.success('Markup updated successfully');
      } else {
        // Create new markup
        const { error } = await supabase
          .from('subcontractor_charge_code_markups')
          .insert({
            subcontractor_relationship_id: relationship.id,
            charge_code_id: values.charge_code_id,
            markup_percentage: values.markup_percentage,
            markup_type: values.markup_type,
            fixed_markup_amount: values.fixed_markup_amount,
            minimum_markup_amount: values.minimum_markup_amount,
            maximum_markup_amount: values.maximum_markup_amount,
            is_active: true,
          });

        if (error) throw error;
        toast.success('Markup added successfully');
      }

      setIsDialogOpen(false);
      await loadData(); // Reload to show updated list
    } catch (error) {
      console.error('Error saving markup:', error);
      toast.error('Failed to save markup');
    } finally {
      setIsSaving(false);
    }
  };

  const handleBulkSave = async () => {
    try {
      setIsSaving(true);

      // Prepare markup data for bulk operation
      const markupData = markups.map(markup => ({
        charge_code_id: markup.charge_code_id,
        markup_percentage: markup.markup_percentage,
        markup_type: markup.markup_type,
        fixed_markup_amount: markup.fixed_markup_amount || 0,
      }));

      const { error } = await supabase.rpc('set_subcontractor_charge_code_markups', {
        p_subcontractor_relationship_id: relationship.id,
        p_markups: markupData,
      });

      if (error) throw error;

      toast.success('All markups saved successfully');
      await loadData();
    } catch (error) {
      console.error('Error bulk saving markups:', error);
      toast.error('Failed to save markups');
    } finally {
      setIsSaving(false);
    }
  };

  const getAvailableChargeCodes = () => {
    const usedChargeCodeIds = new Set(markups.map(m => m.charge_code_id));
    return chargeCodes.filter(cc => !usedChargeCodeIds.has(cc.id));
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  const formatPercentage = (percentage: number) => {
    return `${percentage.toFixed(2)}%`;
  };

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Charge Code Markups</CardTitle>
          <CardDescription>Loading...</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Charge Code Markups</CardTitle>
          <CardDescription>
            Set specific markup percentages for different charge codes. 
            Default markup: {formatPercentage(relationship.markup_percentage * 100)}
          </CardDescription>
        </div>
        <div className="flex gap-2">
          <Button onClick={handleAddMarkup} size="sm">
            <Plus className="h-4 w-4 mr-2" />
            Add Markup
          </Button>
          {markups.length > 0 && (
            <Button 
              onClick={handleBulkSave} 
              variant="outline" 
              size="sm"
              disabled={isSaving}
            >
              <Save className="h-4 w-4 mr-2" />
              Save All
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent>
        {markups.length === 0 ? (
          <Alert>
            <AlertDescription>
              No charge code specific markups configured. All charges will use the default markup of {formatPercentage(relationship.markup_percentage * 100)}.
            </AlertDescription>
          </Alert>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Charge Code</TableHead>
                <TableHead>Charge Name</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Segment</TableHead>
                <TableHead>Markup Type</TableHead>
                <TableHead>Markup Value</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {markups.map((markup) => (
                <TableRow key={markup.id}>
                  <TableCell className="font-medium">{markup.charge_code}</TableCell>
                  <TableCell>{markup.charge_name}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{markup.charge_category}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{markup.charge_segment}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={markup.markup_type === 'percentage' ? 'default' : 'secondary'}>
                      {markup.markup_type}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {markup.markup_type === 'percentage' 
                      ? formatPercentage(markup.markup_percentage)
                      : markup.markup_type === 'fixed'
                      ? formatCurrency(markup.fixed_markup_amount || 0)
                      : 'None'
                    }
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleEditMarkup(markup)}
                      >
                        <Edit3 className="h-3 w-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => markup.id && handleDeleteMarkup(markup.id)}
                        disabled={isSaving}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {/* Add/Edit Markup Dialog */}
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>
                {editingMarkup ? 'Edit Charge Code Markup' : 'Add Charge Code Markup'}
              </DialogTitle>
              <DialogDescription>
                Configure markup for a specific charge code
              </DialogDescription>
            </DialogHeader>

            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                {!editingMarkup && (
                  <FormField
                    control={form.control}
                    name="charge_code_id"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Charge Code</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select a charge code" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {getAvailableChargeCodes().map((chargeCode) => (
                              <SelectItem key={chargeCode.id} value={chargeCode.id}>
                                <div className="flex flex-col">
                                  <span className="font-medium">{chargeCode.charge_code}</span>
                                  <span className="text-sm text-muted-foreground">
                                    {chargeCode.charge_name}
                                  </span>
                                </div>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                <FormField
                  control={form.control}
                  name="markup_type"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Markup Type</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="percentage">Percentage</SelectItem>
                          <SelectItem value="fixed">Fixed Amount</SelectItem>
                          <SelectItem value="none">No Markup</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {form.watch('markup_type') === 'percentage' && (
                  <FormField
                    control={form.control}
                    name="markup_percentage"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Markup Percentage (%)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            step="0.01"
                            min="-100"
                            max="1000"
                            placeholder="15.00"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                {form.watch('markup_type') === 'fixed' && (
                  <FormField
                    control={form.control}
                    name="fixed_markup_amount"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Fixed Markup Amount ($)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="50.00"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isSaving}>
                    {isSaving ? 'Saving...' : editingMarkup ? 'Update' : 'Add'}
                  </Button>
                </DialogFooter>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
} 