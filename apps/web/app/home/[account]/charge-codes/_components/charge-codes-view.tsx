'use client';

import { useState, useMemo } from 'react';
import { 
  Card, 
  CardContent, 
  CardDescription, 
  CardHeader, 
  CardTitle 
} from '@kit/ui/card';
import { Input } from '@kit/ui/input';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Search, Filter, FileText, DollarSign, Package } from 'lucide-react';
import { cn } from '@kit/ui/cn';

interface ChargeCode {
  id: string;
  charge_code: number;
  charge_name: string;
  charge_display_name?: string;
  description?: string;
  segment: string;
  category?: string;
  sub_category?: string;
  unit_of_measurement?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface ChargeCodesViewProps {
  chargeCodes: ChargeCode[];
  accountType?: string;
}

const segmentConfig: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  ORG: { 
    label: 'Origin', 
    color: 'bg-blue-100 text-blue-800 border-blue-200',
    icon: <Package className="h-4 w-4" />
  },
  PTP: { 
    label: 'Port to Port', 
    color: 'bg-green-100 text-green-800 border-green-200',
    icon: <FileText className="h-4 w-4" />
  },
  DEST: { 
    label: 'Destination', 
    color: 'bg-purple-100 text-purple-800 border-purple-200',
    icon: <DollarSign className="h-4 w-4" />
  },
  MGMT: {
    label: 'Management',
    color: 'bg-orange-100 text-orange-800 border-orange-200',
    icon: <FileText className="h-4 w-4" />
  },
  other: { 
    label: 'Other', 
    color: 'bg-gray-100 text-gray-800 border-gray-200',
    icon: <FileText className="h-4 w-4" />
  },
};

export function ChargeCodesView({ chargeCodes, accountType }: ChargeCodesViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSegment, setSelectedSegment] = useState<string>('all');
  const [showActiveOnly, setShowActiveOnly] = useState(true);

  // Filter charge codes based on search and filters
  const filteredChargeCodes = useMemo(() => {
    return chargeCodes.filter(code => {
      // Search filter - search by code number, name, or description
      const matchesSearch = searchTerm === '' || 
        code.charge_code.toString().includes(searchTerm) ||
        code.charge_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (code.description && code.description.toLowerCase().includes(searchTerm.toLowerCase()));

      // Segment filter
      const matchesSegment = selectedSegment === 'all' || code.segment === selectedSegment;

      // Active filter
      const matchesActive = !showActiveOnly || code.is_active;

      return matchesSearch && matchesSegment && matchesActive;
    });
  }, [chargeCodes, searchTerm, selectedSegment, showActiveOnly]);

  // Group charge codes by segment
  const groupedChargeCodes = useMemo(() => {
    const groups: Record<string, ChargeCode[]> = {};
    filteredChargeCodes.forEach(code => {
      const segment = code.segment || 'other';
      if (!groups[segment]) {
        groups[segment] = [];
      }
      groups[segment].push(code);
    });
    return groups;
  }, [filteredChargeCodes]);

  // Get unique segments for filter
  const availableSegments = useMemo(() => {
    const segments = new Set(chargeCodes.map(code => code.segment || 'other'));
    return Array.from(segments).sort();
  }, [chargeCodes]);

  const totalActive = chargeCodes.filter(c => c.is_active).length;
  const totalInactive = chargeCodes.filter(c => !c.is_active).length;

  return (
    <Card>
        <CardHeader>
          <CardTitle>Charge Codes</CardTitle>
          <CardDescription>
            View all available charge codes in the system. These codes are used for categorizing charges in rate cards.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col md:flex-row gap-4 mb-6">
            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by code, name, or description..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            
            <Select value={selectedSegment} onValueChange={setSelectedSegment}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="All Segments" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Segments</SelectItem>
                {availableSegments.map(segment => (
                  <SelectItem key={segment} value={segment}>
                    <div className="flex items-center gap-2">
                      {segmentConfig[segment]?.icon}
                      {segmentConfig[segment]?.label || segment}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              variant={showActiveOnly ? "default" : "outline"}
              size="sm"
              onClick={() => setShowActiveOnly(!showActiveOnly)}
            >
              {showActiveOnly ? 'Active Only' : 'All Status'}
            </Button>
          </div>

          {/* Charge Codes Table */}
          {Object.keys(groupedChargeCodes).length === 0 ? (
            <div className="text-center py-12">
              <FileText className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <p className="text-lg font-medium">No charge codes found</p>
              <p className="text-sm text-muted-foreground">Try adjusting your search or filters</p>
            </div>
          ) : (
            <div className="space-y-6">
              {Object.entries(groupedChargeCodes).map(([segment, codes]) => (
                <div key={segment}>
                  <div className="flex items-center gap-2 mb-3">
                    <Badge 
                      variant="outline" 
                      className={cn(
                        "font-semibold",
                        segmentConfig[segment]?.color || 'bg-gray-100 text-gray-800'
                      )}
                    >
                      {segmentConfig[segment]?.icon}
                      {segmentConfig[segment]?.label || segment}
                    </Badge>
                    <span className="text-sm text-muted-foreground">
                      ({codes.length} codes)
                    </span>
                  </div>

                  <div className="border rounded-lg overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-[100px]">Code</TableHead>
                          <TableHead className="w-[200px]">Name</TableHead>
                          <TableHead>Description</TableHead>
                          <TableHead className="w-[120px]">Category</TableHead>
                          <TableHead className="w-[100px]">UOM</TableHead>
                          <TableHead className="w-[80px]">Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {codes.map((code) => (
                          <TableRow key={code.id}>
                            <TableCell className="font-mono text-sm">{code.charge_code}</TableCell>
                            <TableCell className="font-medium">{code.charge_name}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              {code.description || '-'}
                            </TableCell>
                            <TableCell>
                              {code.category ? (
                                <Badge variant="outline" className="text-xs">
                                  {code.category}
                                </Badge>
                              ) : '-'}
                            </TableCell>
                            <TableCell className="text-sm">
                              {code.unit_of_measurement || '-'}
                            </TableCell>
                            <TableCell>
                              <Badge 
                                variant={code.is_active ? "default" : "secondary"}
                                className={cn(
                                  "text-xs",
                                  code.is_active && "bg-green-100 text-green-800"
                                )}
                              >
                                {code.is_active ? 'Active' : 'Inactive'}
                              </Badge>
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