import { HelpCircle } from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';

export function PinHelpTooltip() {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <HelpCircle className="h-4 w-4 text-muted-foreground hover:text-foreground cursor-help" />
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">
          <p className="font-semibold mb-1">Pin Important Comments</p>
          <p className="text-sm">
            Pinned comments stay at the top of the list, making it easy to highlight important information, 
            resolutions, or decisions. Perfect for keeping critical notes visible to everyone reviewing the invoice.
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}