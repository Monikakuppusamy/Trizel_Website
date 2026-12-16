'use client';

import { useState, useEffect, useTransition } from 'react';
import {
  SlidersHorizontal,
  Plus,
  Trash2,
  Pencil,
  Save,
  X,
} from 'lucide-react';

import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Badge } from '@kit/ui/badge';
import { Separator } from '@kit/ui/separator';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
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
  getToleranceSettingsAction,
  updateAccountToleranceAction,
  upsertVendorToleranceAction,
  deleteVendorToleranceAction,
} from '../_lib/server/tolerance-actions';

type Strategy = 'whichever_greater' | 'percentage_only' | 'fixed_only';

interface VendorOverride {
  id: string;
  vendorAccountId: string;
  vendorName: string;
  tolerancePercent: number;
  toleranceFixed: number;
  strategy: string;
  isActive: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

interface AccountDefaults {
  ruleId: string | null;
  tolerancePercent: number;
  toleranceFixed: number;
  strategy: string;
}

interface ToleranceSettingsProps {
  accountId: string;
  vendors?: { id: string; name: string }[];
}

const STRATEGY_LABELS: Record<Strategy, string> = {
  whichever_greater: 'Whichever is Greater (more lenient)',
  percentage_only: 'Percentage Only',
  fixed_only: 'Fixed Amount Only',
};

/**
 * ToleranceSettings Component
 *
 * Provides a settings UI for configuring tolerance thresholds used during
 * invoice validation against approved rate cards.
 *
 * Section 1: Account Default Tolerance - form with percentage, fixed amount, and strategy
 * Section 2: Vendor Overrides - table with add/edit/delete capabilities
 */
export function ToleranceSettings({ accountId, vendors = [] }: ToleranceSettingsProps) {
  const [isPending, startTransition] = useTransition();
  const [isLoading, setIsLoading] = useState(true);

  // Account defaults state
  const [accountDefaults, setAccountDefaults] = useState<AccountDefaults>({
    ruleId: null,
    tolerancePercent: 5,
    toleranceFixed: 10,
    strategy: 'whichever_greater',
  });
  const [originalDefaults, setOriginalDefaults] = useState<AccountDefaults>(accountDefaults);

  // Vendor overrides state
  const [vendorOverrides, setVendorOverrides] = useState<VendorOverride[]>([]);

  // Add/edit vendor override dialog state
  const [isVendorDialogOpen, setIsVendorDialogOpen] = useState(false);
  const [editingVendorOverride, setEditingVendorOverride] = useState<VendorOverride | null>(null);
  const [vendorForm, setVendorForm] = useState({
    vendorAccountId: '',
    tolerancePercent: 5,
    toleranceFixed: 10,
    strategy: 'whichever_greater' as Strategy,
    notes: '',
  });

  // Load settings on mount
  useEffect(() => {
    const loadSettings = async () => {
      try {
        const result = await getToleranceSettingsAction({ accountId });
        if (result.success && result.data) {
          const defaults = result.data.accountDefaults;
          setAccountDefaults(defaults);
          setOriginalDefaults(defaults);
          setVendorOverrides(result.data.vendorOverrides);
        }
      } catch (error) {
        console.error('Failed to load tolerance settings:', error);
        toast.error('Failed to load tolerance settings');
      } finally {
        setIsLoading(false);
      }
    };

    loadSettings();
  }, [accountId]);

  const handleSaveDefaults = () => {
    startTransition(async () => {
      try {
        await updateAccountToleranceAction({
          accountId,
          tolerancePercent: accountDefaults.tolerancePercent,
          toleranceFixed: accountDefaults.toleranceFixed,
          strategy: accountDefaults.strategy as Strategy,
        });

        setOriginalDefaults({ ...accountDefaults });
        toast.success('Account tolerance defaults updated');
      } catch (error) {
        console.error('Error saving defaults:', error);
        toast.error('Failed to update tolerance defaults');
      }
    });
  };

  const handleOpenAddVendor = () => {
    setEditingVendorOverride(null);
    setVendorForm({
      vendorAccountId: '',
      tolerancePercent: 5,
      toleranceFixed: 10,
      strategy: 'whichever_greater',
      notes: '',
    });
    setIsVendorDialogOpen(true);
  };

  const handleOpenEditVendor = (override: VendorOverride) => {
    setEditingVendorOverride(override);
    setVendorForm({
      vendorAccountId: override.vendorAccountId,
      tolerancePercent: override.tolerancePercent,
      toleranceFixed: override.toleranceFixed,
      strategy: override.strategy as Strategy,
      notes: override.notes ?? '',
    });
    setIsVendorDialogOpen(true);
  };

  const handleSaveVendorOverride = () => {
    if (!vendorForm.vendorAccountId) {
      toast.error('Please select a vendor');
      return;
    }

    if (vendorForm.tolerancePercent < 0 || vendorForm.tolerancePercent > 100) {
      toast.error('Tolerance percentage must be between 0 and 100');
      return;
    }

    if (vendorForm.toleranceFixed < 0) {
      toast.error('Tolerance fixed amount must be non-negative');
      return;
    }

    startTransition(async () => {
      try {
        await upsertVendorToleranceAction({
          accountId,
          vendorAccountId: vendorForm.vendorAccountId,
          tolerancePercent: vendorForm.tolerancePercent,
          toleranceFixed: vendorForm.toleranceFixed,
          strategy: vendorForm.strategy,
          notes: vendorForm.notes || undefined,
        });

        // Reload settings
        const result = await getToleranceSettingsAction({ accountId });
        if (result.success && result.data) {
          setVendorOverrides(result.data.vendorOverrides);
        }

        setIsVendorDialogOpen(false);
        toast.success(
          editingVendorOverride
            ? 'Vendor tolerance override updated'
            : 'Vendor tolerance override added',
        );
      } catch (error) {
        console.error('Error saving vendor override:', error);
        toast.error('Failed to save vendor tolerance override');
      }
    });
  };

  const handleDeleteVendorOverride = (override: VendorOverride) => {
    startTransition(async () => {
      try {
        await deleteVendorToleranceAction({
          accountId,
          vendorAccountId: override.vendorAccountId,
        });

        setVendorOverrides((prev) =>
          prev.filter((v) => v.vendorAccountId !== override.vendorAccountId),
        );

        toast.success(`Tolerance override removed for ${override.vendorName}`);
      } catch (error) {
        console.error('Error deleting vendor override:', error);
        toast.error('Failed to remove vendor tolerance override');
      }
    });
  };

  const hasDefaultChanges =
    accountDefaults.tolerancePercent !== originalDefaults.tolerancePercent ||
    accountDefaults.toleranceFixed !== originalDefaults.toleranceFixed ||
    accountDefaults.strategy !== originalDefaults.strategy;

  // Filter vendors that already have overrides
  const availableVendors = vendors.filter(
    (v) =>
      !vendorOverrides.some((o) => o.vendorAccountId === v.id) ||
      editingVendorOverride?.vendorAccountId === v.id,
  );

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5" />
            <CardTitle>Tolerance Settings</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="flex items-center justify-center py-8">
          <Spinner className="h-6 w-6" />
          <span className="ml-2 text-muted-foreground">Loading tolerance settings...</span>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Section 1: Account Default Tolerance */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5" />
            <CardTitle>Account Default Tolerance</CardTitle>
          </div>
          <CardDescription>
            Configure the default tolerance thresholds applied during invoice validation.
            Differences within tolerance are treated as a match.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label htmlFor="tolerance-percent">
                Percentage Tolerance (%)
              </Label>
              <Input
                id="tolerance-percent"
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={accountDefaults.tolerancePercent}
                onChange={(e) =>
                  setAccountDefaults((prev) => ({
                    ...prev,
                    tolerancePercent: parseFloat(e.target.value) || 0,
                  }))
                }
                disabled={isPending}
                data-test="tolerance-percent-input"
              />
              <p className="text-xs text-muted-foreground">
                e.g. 5 means charges within 5% of the rate card amount are accepted
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="tolerance-fixed">
                Fixed Amount Tolerance ($)
              </Label>
              <Input
                id="tolerance-fixed"
                type="number"
                min="0"
                step="1"
                value={accountDefaults.toleranceFixed}
                onChange={(e) =>
                  setAccountDefaults((prev) => ({
                    ...prev,
                    toleranceFixed: parseFloat(e.target.value) || 0,
                  }))
                }
                disabled={isPending}
                data-test="tolerance-fixed-input"
              />
              <p className="text-xs text-muted-foreground">
                e.g. 10 means charges within $10 of the rate card amount are accepted
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="tolerance-strategy">
              Tolerance Strategy
            </Label>
            <Select
              value={accountDefaults.strategy}
              onValueChange={(value) =>
                setAccountDefaults((prev) => ({
                  ...prev,
                  strategy: value,
                }))
              }
              disabled={isPending}
            >
              <SelectTrigger id="tolerance-strategy" data-test="tolerance-strategy-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(STRATEGY_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              &quot;Whichever is greater&quot; uses the more lenient of the two thresholds.
              e.g. if 5% = $2.50 and fixed = $10, a $7 difference would pass (under $10).
            </p>
          </div>

          <div className="rounded-lg bg-muted p-4 space-y-2">
            <h4 className="text-sm font-medium">Current Tolerance</h4>
            <p className="text-sm text-muted-foreground">
              Charges that differ by less than{' '}
              <span className="font-medium text-foreground">
                {accountDefaults.tolerancePercent}%
              </span>
              {accountDefaults.strategy === 'whichever_greater' && ' or '}
              {accountDefaults.strategy !== 'percentage_only' && (
                <span className="font-medium text-foreground">
                  ${accountDefaults.toleranceFixed}
                </span>
              )}
              {accountDefaults.strategy === 'whichever_greater' &&
                ' (whichever is greater)'}
              {' '}from the rate card will be treated as a match.
            </p>
          </div>
        </CardContent>

        <CardFooter>
          <Button
            onClick={handleSaveDefaults}
            disabled={isPending || !hasDefaultChanges}
            className="ml-auto"
            data-test="save-tolerance-defaults"
          >
            {isPending ? (
              <>
                <Spinner className="mr-2 h-4 w-4" />
                Saving...
              </>
            ) : (
              <>
                <Save className="mr-2 h-4 w-4" />
                Save Changes
              </>
            )}
          </Button>
        </CardFooter>
      </Card>

      {/* Section 2: Vendor Overrides */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Vendor Tolerance Overrides</CardTitle>
              <CardDescription>
                Set vendor-specific tolerance thresholds that override the account defaults above.
              </CardDescription>
            </div>
            <Dialog open={isVendorDialogOpen} onOpenChange={setIsVendorDialogOpen}>
              <DialogTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleOpenAddVendor}
                  data-test="add-vendor-override"
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add Override
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>
                    {editingVendorOverride ? 'Edit Vendor Override' : 'Add Vendor Override'}
                  </DialogTitle>
                  <DialogDescription>
                    Set custom tolerance thresholds for a specific vendor.
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-4">
                  <div className="space-y-2">
                    <Label htmlFor="vendor-select">Vendor</Label>
                    {editingVendorOverride ? (
                      <Input
                        value={editingVendorOverride.vendorName}
                        disabled
                      />
                    ) : (
                      <Select
                        value={vendorForm.vendorAccountId}
                        onValueChange={(value) =>
                          setVendorForm((prev) => ({ ...prev, vendorAccountId: value }))
                        }
                      >
                        <SelectTrigger id="vendor-select" data-test="vendor-select">
                          <SelectValue placeholder="Select a vendor" />
                        </SelectTrigger>
                        <SelectContent>
                          {availableVendors.length === 0 ? (
                            <div className="px-2 py-1.5 text-sm text-muted-foreground">
                              No vendors available
                            </div>
                          ) : (
                            availableVendors.map((vendor) => (
                              <SelectItem key={vendor.id} value={vendor.id}>
                                {vendor.name}
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="vendor-tolerance-percent">Percentage (%)</Label>
                      <Input
                        id="vendor-tolerance-percent"
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={vendorForm.tolerancePercent}
                        onChange={(e) =>
                          setVendorForm((prev) => ({
                            ...prev,
                            tolerancePercent: parseFloat(e.target.value) || 0,
                          }))
                        }
                        data-test="vendor-tolerance-percent"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="vendor-tolerance-fixed">Fixed Amount ($)</Label>
                      <Input
                        id="vendor-tolerance-fixed"
                        type="number"
                        min="0"
                        step="1"
                        value={vendorForm.toleranceFixed}
                        onChange={(e) =>
                          setVendorForm((prev) => ({
                            ...prev,
                            toleranceFixed: parseFloat(e.target.value) || 0,
                          }))
                        }
                        data-test="vendor-tolerance-fixed"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="vendor-strategy">Strategy</Label>
                    <Select
                      value={vendorForm.strategy}
                      onValueChange={(value) =>
                        setVendorForm((prev) => ({
                          ...prev,
                          strategy: value as Strategy,
                        }))
                      }
                    >
                      <SelectTrigger id="vendor-strategy" data-test="vendor-strategy-select">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(STRATEGY_LABELS).map(([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="vendor-notes">Notes (optional)</Label>
                    <Input
                      id="vendor-notes"
                      value={vendorForm.notes}
                      onChange={(e) =>
                        setVendorForm((prev) => ({ ...prev, notes: e.target.value }))
                      }
                      placeholder="e.g. Agreed to tighter tolerance per contract"
                      data-test="vendor-notes"
                    />
                  </div>
                </div>

                <DialogFooter>
                  <Button
                    variant="outline"
                    onClick={() => setIsVendorDialogOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handleSaveVendorOverride}
                    disabled={isPending}
                    data-test="save-vendor-override"
                  >
                    {isPending ? (
                      <>
                        <Spinner className="mr-2 h-4 w-4" />
                        Saving...
                      </>
                    ) : (
                      <>
                        <Save className="mr-2 h-4 w-4" />
                        {editingVendorOverride ? 'Update' : 'Add'} Override
                      </>
                    )}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>

        <CardContent>
          {vendorOverrides.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <SlidersHorizontal className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p>No vendor-specific overrides configured.</p>
              <p className="text-sm mt-1">
                All vendors will use the account default tolerance above.
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vendor</TableHead>
                  <TableHead className="text-right">Percentage</TableHead>
                  <TableHead className="text-right">Fixed Amount</TableHead>
                  <TableHead>Strategy</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead className="w-[100px]">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {vendorOverrides.map((override) => (
                  <TableRow key={override.id} data-test={`vendor-override-row-${override.vendorAccountId}`}>
                    <TableCell className="font-medium">
                      {override.vendorName}
                    </TableCell>
                    <TableCell className="text-right">
                      {override.tolerancePercent}%
                    </TableCell>
                    <TableCell className="text-right">
                      ${override.toleranceFixed}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-xs">
                        {STRATEGY_LABELS[override.strategy as Strategy] ?? override.strategy}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-[200px] truncate text-muted-foreground">
                      {override.notes || '-'}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleOpenEditVendor(override)}
                          title="Edit override"
                          data-test={`edit-vendor-override-${override.vendorAccountId}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteVendorOverride(override)}
                          title="Remove override"
                          className="text-destructive hover:text-destructive"
                          data-test={`delete-vendor-override-${override.vendorAccountId}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
