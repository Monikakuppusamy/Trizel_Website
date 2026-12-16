'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { History, ChevronDown, ChevronRight, Clock, User } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@kit/ui/sheet';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { ScrollArea } from '@kit/ui/scroll-area';
import { Separator } from '@kit/ui/separator';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@kit/ui/collapsible';
import { Spinner } from '@kit/ui/spinner';

interface TemplateVersion {
  id: string;
  template_id: string;
  version_number: number;
  snapshot: Record<string, unknown>;
  change_summary: string | null;
  created_at: string;
  created_by: string | null;
}

interface TemplateVersionHistoryProps {
  templateId: string;
  templateName: string;
  trigger?: React.ReactNode;
}

export function TemplateVersionHistory({
  templateId,
  templateName,
  trigger,
}: TemplateVersionHistoryProps) {
  const [open, setOpen] = useState(false);
  const [expandedVersions, setExpandedVersions] = useState<Set<string>>(new Set());

  const { data: versions, isLoading } = useQuery({
    queryKey: ['template-versions', templateId],
    queryFn: async () => {
      const response = await fetch(`/api/charge-templates/${templateId}/versions`);
      if (!response.ok) throw new Error('Failed to fetch versions');
      const result = await response.json();
      return result.data as TemplateVersion[];
    },
    enabled: open,
  });

  const toggleExpanded = (versionId: string) => {
    setExpandedVersions(prev => {
      const next = new Set(prev);
      if (next.has(versionId)) {
        next.delete(versionId);
      } else {
        next.add(versionId);
      }
      return next;
    });
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        {trigger || (
          <Button variant="outline" size="sm" className="gap-2">
            <History className="h-4 w-4" />
            Version History
          </Button>
        )}
      </SheetTrigger>
      <SheetContent className="w-[400px] sm:w-[540px]">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <History className="h-5 w-5" />
            Version History
          </SheetTitle>
          <SheetDescription>
            Track changes to &quot;{templateName}&quot;
          </SheetDescription>
        </SheetHeader>

        <div className="mt-6">
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Spinner />
            </div>
          ) : !versions || versions.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No version history available
            </div>
          ) : (
            <ScrollArea className="h-[calc(100vh-200px)]">
              <div className="space-y-4 pr-4">
                {versions.map((version, index) => (
                  <Collapsible
                    key={version.id}
                    open={expandedVersions.has(version.id)}
                    onOpenChange={() => toggleExpanded(version.id)}
                  >
                    <div className="rounded-lg border">
                      <CollapsibleTrigger className="w-full">
                        <div className="flex items-center justify-between p-4 hover:bg-muted/50 transition-colors">
                          <div className="flex items-center gap-3">
                            {expandedVersions.has(version.id) ? (
                              <ChevronDown className="h-4 w-4 text-muted-foreground" />
                            ) : (
                              <ChevronRight className="h-4 w-4 text-muted-foreground" />
                            )}
                            <div className="text-left">
                              <div className="flex items-center gap-2">
                                <Badge variant={index === 0 ? 'default' : 'secondary'}>
                                  v{version.version_number}
                                </Badge>
                                {index === 0 && (
                                  <Badge variant="outline" className="text-xs">
                                    Current
                                  </Badge>
                                )}
                              </div>
                              <p className="text-sm text-muted-foreground mt-1">
                                {version.change_summary || 'No summary'}
                              </p>
                            </div>
                          </div>
                          <div className="text-right text-xs text-muted-foreground">
                            <div className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {format(new Date(version.created_at), 'MMM d, yyyy')}
                            </div>
                            <div className="text-xs">
                              {format(new Date(version.created_at), 'h:mm a')}
                            </div>
                          </div>
                        </div>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <Separator />
                        <div className="p-4 bg-muted/30">
                          <VersionSnapshotDetails snapshot={version.snapshot} />
                        </div>
                      </CollapsibleContent>
                    </div>
                  </Collapsible>
                ))}
              </div>
            </ScrollArea>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function VersionSnapshotDetails({ snapshot }: { snapshot: Record<string, unknown> }) {
  const template = snapshot.template as Record<string, unknown> | undefined;
  const charges = (snapshot.charges as Array<{
    charge_code_id: string;
    amount: number;
    currency: string;
    uom: string;
    description?: string;
  }>) || [];

  const transportModes = (snapshot.transport_modes as string[]) || [];
  const containerTypes = (snapshot.container_types as string[]) || [];
  const containerSizes = (snapshot.container_sizes as string[]) || [];

  return (
    <div className="space-y-4 text-sm">
      {/* Template Info */}
      {template && (
        <div>
          <h5 className="font-medium mb-2">Template Details</h5>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {Boolean(template.origin_location_code) && (
              <div>
                <span className="text-muted-foreground">Origin:</span>{' '}
                {template.origin_location_code as string}
              </div>
            )}
            {Boolean(template.pol_code) && (
              <div>
                <span className="text-muted-foreground">POL:</span>{' '}
                {template.pol_code as string}
              </div>
            )}
            {Boolean(template.pod_code) && (
              <div>
                <span className="text-muted-foreground">POD:</span>{' '}
                {template.pod_code as string}
              </div>
            )}
            {Boolean(template.destination_location_code) && (
              <div>
                <span className="text-muted-foreground">Dest:</span>{' '}
                {template.destination_location_code as string}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Transport Modes */}
      {transportModes.length > 0 && (
        <div>
          <h5 className="font-medium mb-2">Transport Modes</h5>
          <div className="flex flex-wrap gap-1">
            {transportModes.map((mode) => (
              <Badge key={mode} variant="outline" className="text-xs capitalize">
                {mode}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* Charges */}
      <div>
        <h5 className="font-medium mb-2">Charges ({charges.length})</h5>
        {charges.length === 0 ? (
          <p className="text-xs text-muted-foreground">No charges</p>
        ) : (
          <div className="space-y-1">
            {charges.slice(0, 5).map((charge, index) => (
              <div
                key={index}
                className="flex items-center justify-between text-xs bg-background rounded px-2 py-1"
              >
                <span className="font-mono">
                  {charge.charge_code_id?.slice(0, 8) || 'Custom'}
                </span>
                <span className="text-muted-foreground">{charge.uom}</span>
                <span className="font-mono">
                  {charge.currency} {charge.amount.toFixed(2)}
                </span>
              </div>
            ))}
            {charges.length > 5 && (
              <p className="text-xs text-muted-foreground text-center">
                + {charges.length - 5} more charges
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
