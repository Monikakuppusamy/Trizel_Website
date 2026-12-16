'use client';

import { useState } from 'react';

import { format } from 'date-fns';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

import { CreateTaxRateDialog } from './create-tax-rate-dialog';
import { EditTaxRateDialog } from './edit-tax-rate-dialog';
import { DeleteTaxRateButton } from './delete-tax-rate-button';

interface TaxType {
  id: string;
  code: string;
  name: string;
  default_rate: number | null;
  jurisdiction: {
    id: string;
    code: string;
    name: string;
  } | null;
}

interface AccountTaxRate {
  id: string;
  account_id: string;
  tax_type_id: string;
  rate: number;
  effective_from: string | null;
  effective_to: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
  is_active: boolean;
  tax_type: TaxType | null;
}

interface TaxRatesContainerProps {
  accountId: string;
  accountSlug: string;
  taxRates: AccountTaxRate[];
  availableTaxTypes: TaxType[];
}

export function TaxRatesContainer({
  accountId,
  accountSlug,
  taxRates,
  availableTaxTypes,
}: TaxRatesContainerProps) {
  const [editingRate, setEditingRate] = useState<AccountTaxRate | null>(null);

  // Separate active and expired rates
  const now = new Date();
  const activeRates = taxRates.filter(
    (rate) => !rate.effective_to || new Date(rate.effective_to) >= now
  );
  const expiredRates = taxRates.filter(
    (rate) => rate.effective_to && new Date(rate.effective_to) < now
  );

  // Get tax types that don't have an active rate
  const taxTypesWithActiveRate = new Set(
    activeRates
      .filter((rate) => !rate.effective_to)
      .map((rate) => rate.tax_type_id)
  );

  const availableTaxTypesForNew = availableTaxTypes.filter(
    (tt) => !taxTypesWithActiveRate.has(tt.id)
  );

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Tax Rates</CardTitle>
            <CardDescription>
              Configure custom tax rates for your organization. These rates will
              be used when calculating taxes on invoices and charges.
            </CardDescription>
          </div>
          <CreateTaxRateDialog availableTaxTypes={availableTaxTypesForNew} />
        </CardHeader>
        <CardContent>
          {activeRates.length === 0 ? (
            <div className="text-muted-foreground py-8 text-center">
              <p>No tax rates configured.</p>
              <p className="text-sm">
                Add tax rates to customize how taxes are calculated for your
                organization.
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Jurisdiction</TableHead>
                  <TableHead>Tax Type</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead>Effective From</TableHead>
                  <TableHead>Effective To</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {activeRates.map((rate) => (
                  <TableRow key={rate.id}>
                    <TableCell>
                      <Badge variant="outline">
                        {rate.tax_type?.jurisdiction?.code || 'N/A'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div>
                        <div className="font-mono font-medium">
                          {rate.tax_type?.code || 'Unknown'}
                        </div>
                        <div className="text-muted-foreground text-xs">
                          {rate.tax_type?.name}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {rate.rate}%
                      {rate.tax_type &&
                        rate.rate !== rate.tax_type.default_rate && (
                          <span className="text-muted-foreground ml-1 text-xs">
                            (default: {rate.tax_type.default_rate}%)
                          </span>
                        )}
                    </TableCell>
                    <TableCell>
                      {rate.effective_from
                        ? format(new Date(rate.effective_from), 'MMM d, yyyy')
                        : 'N/A'}
                    </TableCell>
                    <TableCell>
                      {rate.effective_to ? (
                        format(new Date(rate.effective_to), 'MMM d, yyyy')
                      ) : (
                        <Badge variant="secondary">Ongoing</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingRate(rate)}
                        >
                          Edit
                        </Button>
                        <DeleteTaxRateButton
                          id={rate.id}
                          taxTypeName={rate.tax_type?.name || 'this tax rate'}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {expiredRates.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Expired Tax Rates</CardTitle>
            <CardDescription>
              Historical tax rates that are no longer in effect.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Jurisdiction</TableHead>
                  <TableHead>Tax Type</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead>Period</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {expiredRates.map((rate) => (
                  <TableRow key={rate.id} className="opacity-60">
                    <TableCell>
                      <Badge variant="outline">
                        {rate.tax_type?.jurisdiction?.code || 'N/A'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div>
                        <div className="font-mono font-medium">
                          {rate.tax_type?.code || 'Unknown'}
                        </div>
                        <div className="text-muted-foreground text-xs">
                          {rate.tax_type?.name}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {rate.rate}%
                    </TableCell>
                    <TableCell>
                      {rate.effective_from
                        ? format(new Date(rate.effective_from), 'MMM d, yyyy')
                        : 'N/A'}{' '}
                      -{' '}
                      {rate.effective_to
                        ? format(new Date(rate.effective_to), 'MMM d, yyyy')
                        : 'N/A'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {editingRate && (
        <EditTaxRateDialog
          taxRate={editingRate}
          open={!!editingRate}
          onOpenChange={(open) => !open && setEditingRate(null)}
        />
      )}
    </div>
  );
}
