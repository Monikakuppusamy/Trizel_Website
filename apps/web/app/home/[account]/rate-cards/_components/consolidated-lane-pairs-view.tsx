'use client';

import { useMemo } from 'react';
import { Badge } from '@kit/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';
import { Separator } from '@kit/ui/separator';
import { MapPin, Package, Truck, Clock, DollarSign } from 'lucide-react';
import { cn } from '@kit/ui/cn';

interface Carrier {
  id: string;
  carrier_name: string;
  carrier_code: string;
}

interface LanePair {
  id: string;
  service_scope: string;
  origin_location_code?: string | null;
  port_of_loading_code: string;
  port_of_discharge_code: string;
  delivery_location_code?: string | null;
  carrier_id?: string | null;
  carriers?: Carrier | null;
  transit_time_days?: number | null;
  demurrage_origin_days?: number | null;
  detention_origin_days?: number | null;
  demurrage_destination_days?: number | null;
  detention_destination_days?: number | null;
  container_type?: { container_type: string } | null;
  container_size?: { container_size: string } | null;
  transport_mode?: { transport_mode: string } | null;
  incoterm?: { incoterm_code: string } | null;
  direct_or_transhipment?: string | null;
  charges?: Array<{
    charge_name: string;
    charge_amount: number;
    charge_currency: string;
    charge_segment: string;
  }>;
}

interface ConsolidatedLanePairsViewProps {
  lanePairs: LanePair[];
  baseCurrency?: string;
}

export function ConsolidatedLanePairsView({ 
  lanePairs, 
  baseCurrency = 'USD' 
}: ConsolidatedLanePairsViewProps) {
  
  // Consolidate lane pairs that differ only by carrier
  const consolidatedLanes = useMemo(() => {
    const laneMap = new Map<string, {
      lanes: LanePair[];
      carriers: Carrier[];
    }>();
    
    lanePairs.forEach(lane => {
      // Create a unique key for the lane (excluding carrier)
      const key = [
        lane.service_scope,
        lane.origin_location_code || 'PORT',
        lane.port_of_loading_code,
        lane.port_of_discharge_code,
        lane.delivery_location_code || 'PORT',
        lane.container_type?.container_type || '',
        lane.container_size?.container_size || '',
        lane.transit_time_days || 0,
        lane.direct_or_transhipment || ''
      ].join('|');
      
      if (!laneMap.has(key)) {
        laneMap.set(key, { lanes: [], carriers: [] });
      }
      
      const entry = laneMap.get(key)!;
      entry.lanes.push(lane);
      
      if (lane.carriers) {
        entry.carriers.push(lane.carriers);
      }
    });
    
    return Array.from(laneMap.values()).map(({ lanes, carriers }) => ({
      representative: lanes[0]!, // Use first lane as representative
      carriers: carriers,
      laneCount: lanes.length
    }));
  }, [lanePairs]);
  
  const getServiceScopeBadge = (scope: string) => {
    const variants: Record<string, { variant: 'default' | 'secondary' | 'outline' | 'destructive'; label: string }> = {
      'DOOR_TO_DOOR': { variant: 'default', label: 'Door to Door' },
      'DOOR_TO_PORT': { variant: 'secondary', label: 'Door to Port' },
      'PORT_TO_PORT': { variant: 'outline', label: 'Port to Port' },
      'PORT_TO_DOOR': { variant: 'secondary', label: 'Port to Door' }
    };
    
    const config = variants[scope] || { variant: 'outline', label: scope };
    return <Badge variant={config.variant}>{config.label}</Badge>;
  };
  
  const formatLocation = (location: string | null | undefined) => {
    if (!location) return 'UNECE';
    return location;
  };
  
  const getTotalCharges = (charges: LanePair['charges']) => {
    if (!charges || charges.length === 0) return null;
    
    const bySegment = charges.reduce((acc, charge) => {
      const segment = charge.charge_segment;
      if (!acc[segment]) acc[segment] = 0;
      acc[segment] += charge.charge_amount;
      return acc;
    }, {} as Record<string, number>);
    
    return bySegment;
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>Lane Pairs</span>
            <Badge variant="outline">
              {consolidatedLanes.length} {consolidatedLanes.length === 1 ? 'Route' : 'Routes'}
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Route</TableHead>
                <TableHead>Service Scope</TableHead>
                <TableHead>Carriers</TableHead>
                <TableHead>Container</TableHead>
                <TableHead>Transit</TableHead>
                <TableHead>D&D</TableHead>
                <TableHead>Charges</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {consolidatedLanes.map(({ representative: lane, carriers }, index) => {
                const chargesBySegment = getTotalCharges(lane.charges);
                
                return (
                  <TableRow key={index}>
                    <TableCell>
                      <div className="space-y-1">
                        <div className="flex items-center gap-1 text-sm">
                          <MapPin className="h-3 w-3 text-muted-foreground" />
                          <span className="font-medium">
                            {formatLocation(lane.origin_location_code)} → {lane.port_of_loading_code}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 text-sm">
                          <MapPin className="h-3 w-3 text-muted-foreground" />
                          <span className="font-medium">
                            {lane.port_of_discharge_code} → {formatLocation(lane.delivery_location_code)}
                          </span>
                        </div>
                        {lane.incoterm && (
                          <Badge variant="outline" className="text-xs">
                            {lane.incoterm.incoterm_code}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    
                    <TableCell>
                      {getServiceScopeBadge(lane.service_scope)}
                    </TableCell>
                    
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {carriers.length > 0 ? (
                          carriers.map((carrier, idx) => (
                            <Badge key={idx} variant="secondary" className="text-xs">
                              {carrier.carrier_name || carrier.carrier_code}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-muted-foreground text-sm">No carrier</span>
                        )}
                      </div>
                    </TableCell>
                    
                    <TableCell>
                      <div className="space-y-1">
                        {lane.container_type && (
                          <div className="text-sm">
                            {lane.container_size?.container_size} {lane.container_type.container_type}
                          </div>
                        )}
                        {lane.transport_mode && (
                          <Badge variant="outline" className="text-xs">
                            <Truck className="mr-1 h-3 w-3" />
                            {lane.transport_mode.transport_mode}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    
                    <TableCell>
                      {lane.transit_time_days && (
                        <div className="flex items-center gap-1 text-sm">
                          <Clock className="h-3 w-3 text-muted-foreground" />
                          <span>{lane.transit_time_days} days</span>
                        </div>
                      )}
                      {lane.direct_or_transhipment && (
                        <Badge variant={lane.direct_or_transhipment === 'Direct' ? 'default' : 'secondary'} className="text-xs">
                          {lane.direct_or_transhipment}
                        </Badge>
                      )}
                    </TableCell>
                    
                    <TableCell>
                      <div className="space-y-1 text-xs">
                        {(lane.demurrage_origin_days || lane.detention_origin_days) ? (
                          <div>
                            <span className="font-medium">Origin:</span> {lane.demurrage_origin_days || 0}/{lane.detention_origin_days || 0}
                          </div>
                        ) : null}
                        {(lane.demurrage_destination_days || lane.detention_destination_days) ? (
                          <div>
                            <span className="font-medium">Dest:</span> {lane.demurrage_destination_days || 0}/{lane.detention_destination_days || 0}
                          </div>
                        ) : null}
                      </div>
                    </TableCell>
                    
                    <TableCell>
                      {chargesBySegment && (
                        <div className="space-y-1 text-xs">
                          {Object.entries(chargesBySegment).map(([segment, amount]) => (
                            <div key={segment} className="flex items-center gap-1">
                              <Badge variant="outline" className="text-xs px-1">
                                {segment}
                              </Badge>
                              <span className="font-medium">
                                {baseCurrency} {amount.toFixed(2)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}