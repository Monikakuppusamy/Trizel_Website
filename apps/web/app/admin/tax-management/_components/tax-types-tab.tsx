'use client';

import { useState } from 'react';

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

import { CreateTaxTypeDialog } from './create-tax-type-dialog';
import { EditTaxTypeDialog } from './edit-tax-type-dialog';
import { ToggleTaxTypeButton } from './toggle-tax-type-button';

interface TaxType {
  id: string;
  jurisdiction_id: string;
  code: string;
  name: string;
  description: string | null;
  default_rate: number;
  is_active: boolean;
  created_at: string;
  updated_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  jurisdiction: {
    id: string;
    code: string;
    name: string;
  } | null;
}

interface Jurisdiction {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
}

interface TaxTypesTabProps {
  taxTypes: TaxType[];
  jurisdictions: Jurisdiction[];
}

export function TaxTypesTab({ taxTypes, jurisdictions }: TaxTypesTabProps) {
  const [selectedJurisdiction, setSelectedJurisdiction] = useState<string>('all');
  const [editingTaxType, setEditingTaxType] = useState<TaxType | null>(null);

  const filteredTaxTypes =
    selectedJurisdiction === 'all'
      ? taxTypes
      : taxTypes.filter((tt) => tt.jurisdiction_id === selectedJurisdiction);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Tax Types</CardTitle>
          <CardDescription>
            Manage tax types like GST, VAT, CGST, SGST for each jurisdiction
          </CardDescription>
        </div>
        <div className="flex gap-2">
          <Select
            value={selectedJurisdiction}
            onValueChange={setSelectedJurisdiction}
          >
            <SelectTrigger className="w-[200px]">
              <SelectValue placeholder="Filter by jurisdiction" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Jurisdictions</SelectItem>
              {jurisdictions.map((j) => (
                <SelectItem key={j.id} value={j.id}>
                  {j.code} - {j.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <CreateTaxTypeDialog jurisdictions={jurisdictions} />
        </div>
      </CardHeader>
      <CardContent>
        {filteredTaxTypes.length === 0 ? (
          <div className="text-muted-foreground py-8 text-center">
            {selectedJurisdiction === 'all'
              ? 'No tax types found. Create your first tax type to get started.'
              : 'No tax types found for this jurisdiction.'}
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Jurisdiction</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="text-right">Default Rate</TableHead>
                <TableHead className="text-center">Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredTaxTypes.map((taxType) => (
                <TableRow key={taxType.id}>
                  <TableCell>
                    <Badge variant="outline">
                      {taxType.jurisdiction?.code || 'N/A'}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono font-medium">
                    {taxType.code}
                  </TableCell>
                  <TableCell>
                    <div>
                      <div>{taxType.name}</div>
                      {taxType.description && (
                        <div className="text-muted-foreground text-xs">
                          {taxType.description}
                        </div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-mono">
                    {taxType.default_rate}%
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge variant={taxType.is_active ? 'default' : 'outline'}>
                      {taxType.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingTaxType(taxType)}
                      >
                        Edit
                      </Button>
                      <ToggleTaxTypeButton
                        id={taxType.id}
                        isActive={taxType.is_active}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      {editingTaxType && (
        <EditTaxTypeDialog
          taxType={editingTaxType}
          jurisdictions={jurisdictions}
          open={!!editingTaxType}
          onOpenChange={(open) => !open && setEditingTaxType(null)}
        />
      )}
    </Card>
  );
}
