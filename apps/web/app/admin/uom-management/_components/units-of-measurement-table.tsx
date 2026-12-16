'use client';

import { Badge } from '@kit/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

import type { UnitOfMeasurement } from '../_lib/uom-actions';

interface UnitsOfMeasurementTableProps {
  unitsOfMeasurement: UnitOfMeasurement[];
}

export function UnitsOfMeasurementTable({ unitsOfMeasurement }: UnitsOfMeasurementTableProps) {
  const groupedUOMs = unitsOfMeasurement.reduce((acc, uom) => {
    const type = uom.uom_type;
    if (!acc[type]) {
      acc[type] = [];
    }
    acc[type]!.push(uom);
    return acc;
  }, {} as Record<string, UnitOfMeasurement[]>);

  return (
    <div className="space-y-6">
      {Object.entries(groupedUOMs).map(([type, uoms]) => (
        <div key={type} className="space-y-2">
          <h3 className="text-lg font-medium">{type.replace('_', ' ')} Units</h3>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Conversion Factor</TableHead>
                  <TableHead>Base Unit</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {uoms.map((uom) => (
                  <TableRow key={uom.id}>
                    <TableCell className="font-medium">{uom.uom_code}</TableCell>
                    <TableCell>{uom.uom_name}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {uom.description || 'N/A'}
                    </TableCell>
                    <TableCell>{uom.conversion_factor || 'N/A'}</TableCell>
                    <TableCell>{uom.base_unit || 'N/A'}</TableCell>
                    <TableCell>
                      <Badge variant={uom.is_active ? 'default' : 'secondary'}>
                        {uom.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      ))}
      
      {unitsOfMeasurement.length === 0 && (
        <div className="text-center text-muted-foreground py-8">
          No units of measurement found. Create your first UOM to get started.
        </div>
      )}
    </div>
  );
}