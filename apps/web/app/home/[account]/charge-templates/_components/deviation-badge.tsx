'use client';

import { AlertTriangle } from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';
import { Badge } from '@kit/ui/badge';

interface DeviationInfo {
  parentTemplateName: string;
  excludedCount: number;
  modifiedCount: number;
  addedCount: number;
}

interface DeviationBadgeProps {
  deviation: DeviationInfo | null;
}

export function DeviationBadge({ deviation }: DeviationBadgeProps) {
  if (!deviation) {
    return null;
  }

  const { parentTemplateName, excludedCount, modifiedCount, addedCount } = deviation;
  const totalDeviations = excludedCount + modifiedCount + addedCount;

  if (totalDeviations === 0) {
    return null;
  }

  const parts = [];
  if (excludedCount > 0) {
    parts.push(`${excludedCount} excluded`);
  }
  if (modifiedCount > 0) {
    parts.push(`${modifiedCount} modified`);
  }
  if (addedCount > 0) {
    parts.push(`${addedCount} added`);
  }

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="outline" className="text-amber-600 border-amber-300 gap-1 cursor-help">
            <AlertTriangle className="h-3 w-3" />
            Deviates
          </Badge>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">
          <p className="font-medium">Deviates from: {parentTemplateName}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {parts.join(', ')} charge{totalDeviations > 1 ? 's' : ''}
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
