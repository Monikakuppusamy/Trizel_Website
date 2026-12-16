'use client';

import { useState } from 'react';
import { format } from 'date-fns';
import { 
  Calendar,
  DollarSign,
  Building2,
  FileText,
  MoreVertical,
  Edit,
  Trash2,
  Clock
} from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';
import { Separator } from '@kit/ui/separator';
import { toast } from '@kit/ui/sonner';

import { formatUomCode } from '../_lib/uom-display';

interface SpotRate {
  id: string;
  customer_account_id: string;
  customer: {
    id: string;
    name: string;
    account_type: string;
  };
  spot_reference: string;
  lane_valid_from: string;
  lane_valid_to: string;
  spot_notes?: string;
  charges: Array<{
    id: string;
    charge_name: string;
    charge_amount: number;
    charge_currency: string;
    uom: string;
  }>;
}

interface SpotRatesListProps {
  lanePairId: string;
  spotRates: SpotRate[];
  onEdit?: (spotRate: SpotRate) => void;
  onDelete?: (spotRateId: string) => void;
  onRefresh?: () => void;
}

export function SpotRatesList({
  lanePairId,
  spotRates,
  onEdit,
  onDelete,
  onRefresh
}: SpotRatesListProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = async (spotRateId: string) => {
    if (!onDelete) return;
    
    try {
      setDeletingId(spotRateId);
      await onDelete(spotRateId);
      toast.success('Spot rate deleted successfully');
      onRefresh?.();
    } catch (error) {
      toast.error('Failed to delete spot rate');
      console.error('Error deleting spot rate:', error);
    } finally {
      setDeletingId(null);
    }
  };

  const isActive = (spotRate: SpotRate) => {
    const now = new Date();
    const validFrom = new Date(spotRate.lane_valid_from);
    const validTo = new Date(spotRate.lane_valid_to);
    return now >= validFrom && now <= validTo;
  };

  const isUpcoming = (spotRate: SpotRate) => {
    const now = new Date();
    const validFrom = new Date(spotRate.lane_valid_from);
    return now < validFrom;
  };

  if (spotRates.length === 0) {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="text-center text-muted-foreground">
            <DollarSign className="mx-auto h-12 w-12 mb-3 opacity-50" />
            <p>No spot rates defined for this lane pair</p>
            <p className="text-sm mt-1">Spot rates allow you to offer temporary customer-specific pricing</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {spotRates.map((spotRate) => {
        const status = isActive(spotRate) ? 'active' : isUpcoming(spotRate) ? 'upcoming' : 'expired';
        
        return (
          <Card key={spotRate.id} className="relative">
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between">
                <div className="space-y-1">
                  <CardTitle className="text-base font-medium flex items-center gap-2">
                    <Building2 className="h-4 w-4" />
                    {spotRate.customer.name}
                  </CardTitle>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <FileText className="h-3 w-3" />
                    {spotRate.spot_reference}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      status === 'active' ? 'default' :
                      status === 'upcoming' ? 'secondary' :
                      'outline'
                    }
                  >
                    {status === 'active' && <Clock className="mr-1 h-3 w-3" />}
                    {status.charAt(0).toUpperCase() + status.slice(1)}
                  </Badge>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8">
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onClick={() => onEdit?.(spotRate)}
                        disabled={!onEdit || status === 'expired'}
                      >
                        <Edit className="mr-2 h-4 w-4" />
                        Edit
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => handleDelete(spotRate.id)}
                        disabled={!onDelete || deletingId === spotRate.id}
                        className="text-destructive"
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-4 text-sm">
                <div className="flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-muted-foreground" />
                  <span>Valid from {format(new Date(spotRate.lane_valid_from), 'PPP')}</span>
                </div>
                <span className="text-muted-foreground">to</span>
                <span>{format(new Date(spotRate.lane_valid_to), 'PPP')}</span>
              </div>
              
              {spotRate.spot_notes && (
                <div className="text-sm text-muted-foreground italic">
                  {spotRate.spot_notes}
                </div>
              )}
              
              <Separator />
              
              <div className="space-y-2">
                <p className="text-sm font-medium">Spot Rate Charges:</p>
                {spotRate.charges.map((charge) => (
                  <div key={charge.id} className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">{charge.charge_name}</span>
                    <span className="font-medium">
                      {charge.charge_currency} {charge.charge_amount.toFixed(2)} / {formatUomCode(charge.uom)}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}