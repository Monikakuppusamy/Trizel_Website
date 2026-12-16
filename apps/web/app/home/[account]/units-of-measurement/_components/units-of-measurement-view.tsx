'use client';

import { useMemo, useState } from 'react';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Input } from '@kit/ui/input';
import { Badge } from '@kit/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import {
  Box,
  Clock,
  FileText,
  Hash,
  Package,
  Percent,
  Ruler,
  Scale,
  Search,
  Ship,
} from 'lucide-react';
import { cn } from '@kit/ui/cn';

interface UnitOfMeasurement {
  id: string;
  uom_code: string;
  uom_name: string;
  description: string | null;
  uom_type: string;
  is_active: boolean | null;
}

interface UnitsOfMeasurementViewProps {
  units: UnitOfMeasurement[];
}

// Visual config per UOM type. Falls back to a neutral style for any type not
// listed here, so new types added in the DB still render sensibly.
const typeConfig: Record<
  string,
  { label: string; color: string; icon: React.ReactNode }
> = {
  CONTAINER: {
    label: 'Container',
    color: 'bg-blue-100 text-blue-800 border-blue-200',
    icon: <Box className="h-4 w-4" />,
  },
  VOLUME: {
    label: 'Volume',
    color: 'bg-cyan-100 text-cyan-800 border-cyan-200',
    icon: <Package className="h-4 w-4" />,
  },
  WEIGHT: {
    label: 'Weight',
    color: 'bg-amber-100 text-amber-800 border-amber-200',
    icon: <Scale className="h-4 w-4" />,
  },
  DIMENSION: {
    label: 'Dimension',
    color: 'bg-green-100 text-green-800 border-green-200',
    icon: <Ruler className="h-4 w-4" />,
  },
  PIECE: {
    label: 'Piece',
    color: 'bg-purple-100 text-purple-800 border-purple-200',
    icon: <Hash className="h-4 w-4" />,
  },
  TIME: {
    label: 'Time',
    color: 'bg-orange-100 text-orange-800 border-orange-200',
    icon: <Clock className="h-4 w-4" />,
  },
  PERCENTAGE: {
    label: 'Percentage',
    color: 'bg-pink-100 text-pink-800 border-pink-200',
    icon: <Percent className="h-4 w-4" />,
  },
  SHIPMENT: {
    label: 'Shipment',
    color: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    icon: <Ship className="h-4 w-4" />,
  },
  other: {
    label: 'Other',
    color: 'bg-gray-100 text-gray-800 border-gray-200',
    icon: <FileText className="h-4 w-4" />,
  },
};

export function UnitsOfMeasurementView({ units }: UnitsOfMeasurementViewProps) {
  const [searchTerm, setSearchTerm] = useState('');

  const filteredUnits = useMemo(() => {
    if (searchTerm === '') return units;

    const term = searchTerm.toLowerCase();
    return units.filter(
      (unit) =>
        unit.uom_code.toLowerCase().includes(term) ||
        unit.uom_name.toLowerCase().includes(term) ||
        (unit.description?.toLowerCase().includes(term) ?? false) ||
        unit.uom_type.toLowerCase().includes(term),
    );
  }, [units, searchTerm]);

  // Group by UOM type for readability.
  const groupedUnits = useMemo(() => {
    const groups: Record<string, UnitOfMeasurement[]> = {};
    filteredUnits.forEach((unit) => {
      const type = unit.uom_type || 'other';
      if (!groups[type]) {
        groups[type] = [];
      }
      groups[type].push(unit);
    });
    return groups;
  }, [filteredUnits]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Units of Measurement</CardTitle>
        <CardDescription>
          Reference list of all units of measurement (UOM) available in the
          system. Use these exact codes when preparing a rate card so your
          charges match the platform&apos;s expected values.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="mb-6">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 transform text-muted-foreground" />
            <Input
              placeholder="Search by code, name, type, or description..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9"
              data-test="uom-search-input"
            />
          </div>
        </div>

        {Object.keys(groupedUnits).length === 0 ? (
          <div className="py-12 text-center">
            <FileText className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
            <p className="text-lg font-medium">No units of measurement found</p>
            <p className="text-sm text-muted-foreground">
              Try adjusting your search
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {Object.entries(groupedUnits).map(([type, typeUnits]) => (
              <div key={type}>
                <div className="mb-3 flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className={cn(
                      'font-semibold',
                      typeConfig[type]?.color || typeConfig.other!.color,
                    )}
                  >
                    {typeConfig[type]?.icon ?? typeConfig.other!.icon}
                    {typeConfig[type]?.label || type}
                  </Badge>
                  <span className="text-sm text-muted-foreground">
                    ({typeUnits.length} {typeUnits.length === 1 ? 'unit' : 'units'})
                  </span>
                </div>

                <div className="overflow-hidden rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[120px]">Code</TableHead>
                        <TableHead className="w-[220px]">Name</TableHead>
                        <TableHead>Description</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {typeUnits.map((unit) => (
                        <TableRow key={unit.id}>
                          <TableCell className="font-mono text-sm font-medium">
                            {unit.uom_code}
                          </TableCell>
                          <TableCell className="font-medium">
                            {unit.uom_name}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {unit.description || '-'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
