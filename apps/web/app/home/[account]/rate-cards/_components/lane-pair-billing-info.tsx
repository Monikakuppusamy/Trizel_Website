'use client';

import { Info, Route } from 'lucide-react';
import { Badge } from '@kit/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';
import { cn } from '@kit/ui/cn';

interface LanePairBillingInfoProps {
  totalStoredLanePairs: number;
  billableLanePairs: number;
  lanePairGroups?: Array<{
    route: {
      origin: string | null;
      pol: string | null;
      pod: string | null;
      destination: string | null;
    };
    carriers: Array<{
      id: string;
      name: string;
    }>;
    lanePairIds: string[];
  }>;
  className?: string;
}

export function LanePairBillingInfo({
  totalStoredLanePairs,
  billableLanePairs,
  lanePairGroups = [],
  className
}: LanePairBillingInfoProps) {
  const hasMultipleCarriers = totalStoredLanePairs > billableLanePairs;

  return (
    <Card className={cn("border-blue-200 bg-blue-50/50", className)}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg flex items-center gap-2">
            <Route className="h-5 w-5" />
            Lane Pair Billing Information
          </CardTitle>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger>
                <Info className="h-4 w-4 text-muted-foreground" />
              </TooltipTrigger>
              <TooltipContent className="max-w-sm">
                <p>
                  Lane pairs are billed based on unique routes (Origin → POL → POD → Destination), 
                  regardless of how many carriers serve the same route.
                </p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
        <CardDescription>
          Understanding how lane pairs are counted for billing
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <div className="text-sm text-muted-foreground">Total Configured Entries</div>
            <div className="text-2xl font-bold">{totalStoredLanePairs}</div>
            <div className="text-xs text-muted-foreground">
              Individual carrier-route combinations
            </div>
          </div>
          
          <div className="space-y-2">
            <div className="text-sm text-muted-foreground">Billable Lane Pairs</div>
            <div className="text-2xl font-bold text-green-600">{billableLanePairs}</div>
            <div className="text-xs text-muted-foreground">
              Unique routes for billing purposes
            </div>
          </div>
        </div>

        {hasMultipleCarriers && (
          <div className="mt-4 p-3 bg-blue-100/50 rounded-lg">
            <p className="text-sm text-blue-900">
              <strong>Note:</strong> You have {totalStoredLanePairs - billableLanePairs} carrier{totalStoredLanePairs - billableLanePairs > 1 ? 's' : ''} serving 
              the same route{totalStoredLanePairs - billableLanePairs > 1 ? 's' : ''}. These are counted as single lane pair{totalStoredLanePairs - billableLanePairs > 1 ? 's' : ''} for billing.
            </p>
          </div>
        )}

        {lanePairGroups.length > 0 && (
          <div className="mt-4 space-y-2">
            <h4 className="text-sm font-medium">Route Breakdown:</h4>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {lanePairGroups.map((group, index) => {
                const routeString = [
                  group.route.origin || 'Any Origin',
                  group.route.pol || 'Any POL',
                  group.route.pod || 'Any POD',
                  group.route.destination || 'Any Destination'
                ].join(' → ');

                return (
                  <div key={index} className="p-2 bg-card rounded border text-sm">
                    <div className="font-medium text-xs text-muted-foreground mb-1">
                      Billable Lane Pair #{index + 1}
                    </div>
                    <div className="font-medium">{routeString}</div>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <span className="text-xs text-muted-foreground">Carriers:</span>
                      {group.carriers.map((carrier, idx) => (
                        <Badge key={idx} variant="secondary" className="text-xs">
                          {carrier.name}
                        </Badge>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}