'use client';

import { AlertCircle, ChevronRight, MapPin, Package, DollarSign } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { cn } from '@kit/ui/cn';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@kit/ui/collapsible';
import { useState } from 'react';

interface ValidationError {
  lanePairIndex: number;
  lanePairId?: string;
  field: string;
  message: string;
  chargeIndex?: number;
}

interface ValidationErrorSummaryProps {
  errors: ValidationError[];
  onNavigateToError: (lanePairIndex: number, chargeIndex?: number) => void;
  lanePairs: Array<{
    id?: string;
    origin_location_code?: string;
    port_of_loading_code?: string;
    port_of_discharge_code?: string;
    delivery_location_code?: string;
    service_scope?: string;
  }>;
}

export function ValidationErrorSummary({
  errors,
  onNavigateToError,
  lanePairs,
}: ValidationErrorSummaryProps) {
  const [isExpanded, setIsExpanded] = useState(true);

  if (errors.length === 0) return null;

  // Group errors by lane pair
  const errorsByLanePair = errors.reduce((acc, error) => {
    if (!acc[error.lanePairIndex]) {
      acc[error.lanePairIndex] = [];
    }
    acc[error.lanePairIndex]!.push(error);
    return acc;
  }, {} as Record<number, ValidationError[]>);

  // Get route description for a lane pair
  const getRouteDescription = (index: number) => {
    const lp = lanePairs[index];
    if (!lp) return `Lane Pair ${index + 1}`;
    
    const origin = lp.origin_location_code || lp.port_of_loading_code || 'Origin';
    const destination = lp.delivery_location_code || lp.port_of_discharge_code || 'Destination';
    
    return `${origin} → ${destination}`;
  };

  // Get field group icon
  const getFieldIcon = (field: string) => {
    if (field.includes('location') || field.includes('port')) {
      return <MapPin className="h-3 w-3" />;
    }
    if (field.includes('container') || field.includes('service')) {
      return <Package className="h-3 w-3" />;
    }
    if (field.includes('charge') || field.includes('amount')) {
      return <DollarSign className="h-3 w-3" />;
    }
    return <AlertCircle className="h-3 w-3" />;
  };

  // Format field name for display
  const formatFieldName = (field: string) => {
    return field
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (l) => l.toUpperCase())
      .replace('Id', '')
      .replace('Code', '');
  };

  return (
    <div className="fixed bottom-20 right-4 z-50 max-w-md">
      <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
        <CollapsibleTrigger asChild>
          <Alert className={cn(
            "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950",
            "cursor-pointer hover:border-red-300 transition-colors"
          )}>
            <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
            <div className="flex items-center justify-between flex-1">
              <div>
                <AlertTitle className="text-red-800 dark:text-red-200">
                  Validation Errors Found
                </AlertTitle>
                <AlertDescription className="text-red-700 dark:text-red-300">
                  {errors.length} error{errors.length > 1 ? 's' : ''} in {Object.keys(errorsByLanePair).length} lane pair{Object.keys(errorsByLanePair).length > 1 ? 's' : ''}
                </AlertDescription>
              </div>
              <ChevronRight className={cn(
                "h-4 w-4 transition-transform text-red-600 dark:text-red-400",
                isExpanded && "rotate-90"
              )} />
            </div>
          </Alert>
        </CollapsibleTrigger>
        
        <CollapsibleContent className="mt-2">
          <div className="bg-card border rounded-lg shadow-lg max-h-96 overflow-y-auto">
            <div className="p-3 border-b">
              <h3 className="font-semibold text-sm">Error Details</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Click on an error to navigate to it
              </p>
            </div>
            
            <div className="p-2 space-y-2">
              {Object.entries(errorsByLanePair).map(([index, lanePairErrors]) => {
                const lanePairIndex = parseInt(index);
                const routeDesc = getRouteDescription(lanePairIndex);
                
                return (
                  <div key={index} className="border rounded-md">
                    <div className="px-3 py-2 bg-muted">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Badge variant="destructive" className="text-xs">
                            Lane {lanePairIndex + 1}
                          </Badge>
                          <span className="text-xs font-medium">{routeDesc}</span>
                        </div>
                        <Badge variant="outline" className="text-xs">
                          {lanePairErrors.length} error{lanePairErrors.length > 1 ? 's' : ''}
                        </Badge>
                      </div>
                    </div>
                    
                    <div className="p-2 space-y-1">
                      {lanePairErrors.map((error, errorIndex) => (
                        <Button
                          key={errorIndex}
                          variant="ghost"
                          size="sm"
                          className="w-full justify-start text-left h-auto py-2 px-2 hover:bg-red-50 dark:hover:bg-red-950"
                          onClick={() => onNavigateToError(error.lanePairIndex, error.chargeIndex)}
                        >
                          <div className="flex items-start gap-2 w-full">
                            <div className="mt-0.5">
                              {getFieldIcon(error.field)}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-medium text-red-700 dark:text-red-300">
                                {formatFieldName(error.field)}
                                {error.chargeIndex !== undefined && (
                                  <span className="ml-1 text-muted-foreground">
                                    (Charge {error.chargeIndex + 1})
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-muted-foreground truncate">
                                {error.message}
                              </div>
                            </div>
                            <ChevronRight className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                          </div>
                        </Button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            
            <div className="p-3 border-t bg-muted">
              <p className="text-xs text-center text-muted-foreground">
                Please review and resolve the issues above before saving
              </p>
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}