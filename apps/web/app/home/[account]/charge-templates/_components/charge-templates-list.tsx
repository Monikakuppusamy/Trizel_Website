'use client';

import { Fragment, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@kit/ui/table';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Spinner } from '@kit/ui/spinner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';
import {
  MoreHorizontal,
  Edit,
  Trash,
  ChevronDown,
  ChevronRight,
  MapPin,
  Ship,
  Anchor,
  Truck,
  Plane,
  Train,
  Link2,
  Send,
} from 'lucide-react';
import { toast } from '@kit/ui/sonner';

import { ChargeTemplateFormDialog } from './charge-template-form-dialog';
import { DeviationBadge } from './deviation-badge';
import { LinkTemplateDialog } from './link-template-dialog';
import { PublishTemplateDialog } from './publish-template-dialog';
import { deleteChargeTemplateAction, getLinkableChargesPreviewAction } from '../_lib/server/charge-template-actions';

interface ChargeTemplatesListProps {
  accountId: string;
}

interface ChargeTemplate {
  id: string;
  name: string;
  origin_country_code: string | null;
  origin_location_code: string | null;
  pol_code: string | null;
  destination_country_code: string | null;
  pod_code: string | null;
  destination_location_code: string | null;
  // Legacy single transport_mode for backwards compatibility
  transport_mode: string;
  container_size_id: string | null;
  container_type_id: string | null;
  container_size_code: string | null;
  container_size_name: string | null;
  container_type_name: string | null;
  is_active: boolean;
  charge_count: number;
  usage_count: number;
  rate_card_count: number;
  linked_count: number;
  overridden_count: number;
  // Multi-select junction table data
  transport_modes?: Array<{ transport_mode: string }>;
  container_types?: Array<{
    container_type_id: string;
    container_type: { id: string; container_type: string } | null;
  }>;
  container_sizes?: Array<{
    container_size_id: string;
    container_size: { id: string; size_code: string; description: string | null } | null;
  }>;
  // Phase 1: Multi-select location junction arrays (from view)
  origin_codes?: string[] | null;
  pol_codes?: string[] | null;
  pod_codes?: string[] | null;
  destination_codes?: string[] | null;
  origin_country_codes?: string[] | null;
  destination_country_codes?: string[] | null;
  // Deviation info from parent template
  deviation?: {
    parentTemplateName: string;
    excludedCount: number;
    modifiedCount: number;
    addedCount: number;
  } | null;
  charges?: Array<{
    id: string;
    charge_code_id: string | null;
    uom: string;
    currency: string;
    amount: number;
    description: string | null;
    sort_order: number;
    charge_code?: {
      id: string;
      charge_code: number;
      charge_name: string;
      segment: string;
    } | null;
  }>;
}

const TransportIcon = ({ mode }: { mode: string }) => {
  const iconProps = { className: 'h-3 w-3' };
  switch (mode) {
    case 'sea':
      return <Ship {...iconProps} />;
    case 'air':
      return <Plane {...iconProps} />;
    case 'road':
      return <Truck {...iconProps} />;
    case 'rail':
      return <Train {...iconProps} />;
    default:
      return <Anchor {...iconProps} />;
  }
};

function LocationBadges({ template }: { template: ChargeTemplate }) {
  // Phase 1: Use junction arrays, fallback to legacy single columns
  const dimensions = [
    { codes: template.origin_codes ?? (template.origin_location_code ? [template.origin_location_code] : []), label: 'Origin', abbr: 'O' },
    { codes: template.pol_codes ?? (template.pol_code ? [template.pol_code] : []), label: 'POL', abbr: 'POL' },
    { codes: template.pod_codes ?? (template.pod_code ? [template.pod_code] : []), label: 'POD', abbr: 'POD' },
    { codes: template.destination_codes ?? (template.destination_location_code ? [template.destination_location_code] : []), label: 'Destination', abbr: 'D' },
    { codes: template.origin_country_codes ?? (template.origin_country_code ? [template.origin_country_code] : []), label: 'Origin Country', abbr: 'OC' },
    { codes: template.destination_country_codes ?? (template.destination_country_code ? [template.destination_country_code] : []), label: 'Dest Country', abbr: 'DC' },
  ].filter(dim => dim.codes.length > 0);

  if (dimensions.length === 0) {
    return <span className="text-muted-foreground">-</span>;
  }

  return (
    <TooltipProvider>
      <div className="flex flex-wrap gap-1">
        {dimensions.map((dim) => {
          const displayCodes = dim.codes.length <= 2
            ? dim.codes.join(', ')
            : `${dim.codes.slice(0, 2).join(', ')} +${dim.codes.length - 2}`;
          const fullList = dim.codes.join(', ');

          return (
            <Tooltip key={dim.abbr}>
              <TooltipTrigger asChild>
                <Badge variant="outline" className="text-xs font-mono">
                  <MapPin className="h-2.5 w-2.5 mr-1" />
                  {dim.abbr}: {displayCodes}
                </Badge>
              </TooltipTrigger>
              <TooltipContent>
                <p>{dim.label}: {fullList}</p>
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    </TooltipProvider>
  );
}

function TransportModesBadges({ template }: { template: ChargeTemplate }) {
  // Use multi-select transport_modes if available, otherwise fall back to single transport_mode
  const modes = template.transport_modes && template.transport_modes.length > 0
    ? template.transport_modes.map(tm => tm.transport_mode)
    : template.transport_mode
      ? [template.transport_mode]
      : [];

  if (modes.length === 0) {
    return <span className="text-muted-foreground">-</span>;
  }

  return (
    <div className="flex flex-wrap gap-1">
      {modes.map((mode) => (
        <Badge key={mode} variant="outline" className="capitalize gap-1 text-xs">
          <TransportIcon mode={mode} />
          {mode}
        </Badge>
      ))}
    </div>
  );
}

function ContainerBadges({ template }: { template: ChargeTemplate }) {
  // Use multi-select container_types and container_sizes if available
  const types = template.container_types && template.container_types.length > 0
    ? template.container_types
        .map(ct => ct.container_type?.container_type)
        .filter(Boolean) as string[]
    : template.container_type_name
      ? [template.container_type_name]
      : [];

  const sizes = template.container_sizes && template.container_sizes.length > 0
    ? template.container_sizes
        .map(cs => cs.container_size?.size_code)
        .filter(Boolean) as string[]
    : template.container_size_code
      ? [template.container_size_code]
      : [];

  if (types.length === 0 && sizes.length === 0) {
    return <span className="text-muted-foreground">-</span>;
  }

  return (
    <TooltipProvider>
      <div className="flex flex-wrap gap-1">
        {sizes.length > 0 && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="secondary" className="text-xs">
                {sizes.length === 1 ? sizes[0] : `${sizes.length} sizes`}
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              <p>Sizes: {sizes.join(', ')}</p>
            </TooltipContent>
          </Tooltip>
        )}
        {types.length > 0 && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="outline" className="text-xs">
                {types.length === 1 ? types[0] : `${types.length} types`}
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              <p>Types: {types.join(', ')}</p>
            </TooltipContent>
          </Tooltip>
        )}
      </div>
    </TooltipProvider>
  );
}

function EditTemplateDialogWrapper({
  template,
  accountId,
  open,
  onOpenChange,
  onSuccess,
}: {
  template: ChargeTemplate | null;
  accountId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}) {
  const { data: templateWithCharges, isLoading } = useQuery({
    queryKey: ['charge-template', template?.id, 'charges-for-edit'],
    queryFn: async () => {
      if (!template) return null;
      const response = await fetch(`/api/charge-templates/${template.id}?include_charges=true`);
      if (!response.ok) {
        throw new Error('Failed to fetch template charges');
      }
      const result = await response.json();
      return result.data;
    },
    enabled: open && !!template,
  });

  if (!template || !open) {
    return null;
  }

  if (isLoading) {
    return (
      <div className="fixed inset-0 bg-background/80 flex items-center justify-center z-50">
        <div className="flex items-center gap-2">
          <Spinner className="h-4 w-4" />
          <span>Loading template...</span>
        </div>
      </div>
    );
  }

  // Prepare template data for the form
  const formTemplate = templateWithCharges ? {
    id: templateWithCharges.id,
    name: templateWithCharges.name,
    origin_country_code: templateWithCharges.origin_country_code ?? null,
    origin_location_code: templateWithCharges.origin_location_code,
    pol_code: templateWithCharges.pol_code,
    destination_country_code: templateWithCharges.destination_country_code ?? null,
    pod_code: templateWithCharges.pod_code,
    destination_location_code: templateWithCharges.destination_location_code,
    transport_modes: (templateWithCharges.transport_modes || []).map((tm: any) => tm.transport_mode),
    container_type_ids: (templateWithCharges.container_types || []).map((ct: any) => ct.container_type_id),
    container_size_ids: (templateWithCharges.container_sizes || []).map((cs: any) => cs.container_size_id),
    is_active: templateWithCharges.is_active,
    current_version_number: templateWithCharges.current_version_number || 1,
    charges: (templateWithCharges.charges || []).map((c: any) => ({
      id: c.id,
      charge_code_id: c.charge_code_id,
      uom: c.uom,
      currency: c.currency,
      amount: c.amount,
      description: c.description,
      taxes: c.taxes || [],
    })),
  } : null;

  if (!formTemplate) {
    return null;
  }

  return (
    <ChargeTemplateFormDialog
      accountId={accountId}
      open={open}
      onOpenChange={onOpenChange}
      onSuccess={onSuccess}
      mode="edit"
      template={formTemplate}
    />
  );
}

function ExpandedChargesRow({
  template,
  accountId
}: {
  template: ChargeTemplate;
  accountId: string;
}) {
  const { data: templateWithCharges, isLoading } = useQuery({
    queryKey: ['charge-template', template.id, 'charges'],
    queryFn: async () => {
      const response = await fetch(`/api/charge-templates/${template.id}?include_charges=true`);
      if (!response.ok) {
        throw new Error('Failed to fetch template charges');
      }
      const result = await response.json();
      return result.data;
    },
    staleTime: 30000,
  });

  if (isLoading) {
    return (
      <TableRow>
        <TableCell colSpan={7} className="bg-muted/30 py-4">
          <div className="flex items-center justify-center">
            <Spinner className="h-4 w-4" />
            <span className="ml-2 text-sm text-muted-foreground">Loading charges...</span>
          </div>
        </TableCell>
      </TableRow>
    );
  }

  const charges = templateWithCharges?.charges || [];

  if (charges.length === 0) {
    return (
      <TableRow>
        <TableCell colSpan={7} className="bg-muted/30 py-4">
          <div className="text-center text-sm text-muted-foreground">
            No charges defined for this template
          </div>
        </TableCell>
      </TableRow>
    );
  }

  return (
    <TableRow>
      <TableCell colSpan={7} className="bg-muted/30 p-0">
        <div className="px-8 py-4">
          <div className="text-sm font-medium mb-2">Template Charges ({charges.length})</div>
          <Table>
            <TableHeader>
              <TableRow className="border-muted">
                <TableHead className="text-xs">Charge Code</TableHead>
                <TableHead className="text-xs">Description</TableHead>
                <TableHead className="text-xs">UOM</TableHead>
                <TableHead className="text-xs text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {charges.map((charge: any) => {
                const isPercent = charge.uom === '%' || charge.uom === 'PCT';
                const baseIds: string[] = charge.base_charge_code_ids ?? [];

                // Calculate base sum and resolved amount for % charges
                let baseSum = 0;
                const baseNames: string[] = [];
                if (isPercent && baseIds.length > 0) {
                  for (const baseId of baseIds) {
                    const baseCharge = charges.find((c: any) => c.charge_code_id === baseId);
                    if (baseCharge) {
                      baseSum += Number(baseCharge.amount) || 0;
                      baseNames.push(baseCharge.charge_code?.charge_name || `Code ${baseCharge.charge_code?.charge_code}`);
                    }
                  }
                }
                const resolvedAmount = isPercent && baseSum > 0 ? (Number(charge.amount) / 100) * baseSum : null;

                return (
                <TableRow key={charge.id} className="border-muted">
                  <TableCell className="py-2">
                    <span className="font-mono text-xs">
                      {charge.charge_code?.charge_code || '-'}
                    </span>
                    {charge.charge_code?.charge_name && (
                      <span className="text-xs text-muted-foreground ml-2">
                        {charge.charge_code.charge_name}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="py-2 text-xs">
                    {charge.description || '-'}
                  </TableCell>
                  <TableCell className="py-2 text-xs">{charge.uom}</TableCell>
                  <TableCell className="py-2 text-xs text-right font-mono">
                    {isPercent ? (
                      <span>
                        <span className="text-muted-foreground">
                          {Number(charge.amount)}% of {charge.currency} {baseSum.toFixed(2)}
                        </span>
                        {resolvedAmount !== null && (
                          <span className="font-medium ml-1">
                            = {charge.currency} {resolvedAmount.toFixed(2)}
                          </span>
                        )}
                        {baseNames.length > 0 && (
                          <span className="block text-[10px] text-muted-foreground mt-0.5">
                            ({baseNames.join(' + ')})
                          </span>
                        )}
                      </span>
                    ) : (
                      <span>{charge.currency} {Number(charge.amount).toFixed(2)}</span>
                    )}
                  </TableCell>
                </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </TableCell>
    </TableRow>
  );
}

export function ChargeTemplatesList({ accountId }: ChargeTemplatesListProps) {
  const router = useRouter();
  const params = useParams();
  const accountSlug = params.account as string;
  const [selectedTemplate, setSelectedTemplate] = useState<ChargeTemplate | null>(null);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [showLinkDialog, setShowLinkDialog] = useState(false);
  const [linkTemplate, setLinkTemplate] = useState<ChargeTemplate | null>(null);
  const [showPublishDialog, setShowPublishDialog] = useState(false);
  const [publishTemplate, setPublishTemplate] = useState<ChargeTemplate | null>(null);
  const [expandedTemplates, setExpandedTemplates] = useState<Set<string>>(new Set());

  const { data: templates, isLoading, error, refetch } = useQuery({
    queryKey: ['charge-templates', accountId],
    queryFn: async () => {
      const response = await fetch(`/api/charge-templates?account_id=${accountId}&include_charges=false`);
      if (!response.ok) {
        throw new Error('Failed to fetch charge templates');
      }
      const result = await response.json();
      return result.data as ChargeTemplate[];
    },
  });

  // Fetch linkable charge counts for all templates
  const { data: linkableCounts, refetch: refetchLinkable } = useQuery({
    queryKey: ['linkable-counts', accountId, templates?.map((t) => t.id).join(',')],
    queryFn: async () => {
      if (!templates?.length) return {};
      const counts: Record<string, number> = {};
      await Promise.all(
        templates.filter((t) => t.is_active).map(async (t) => {
          try {
            const result = await getLinkableChargesPreviewAction({ templateId: t.id });
            counts[t.id] = result.chargeCount;
          } catch {
            counts[t.id] = 0;
          }
        }),
      );
      return counts;
    },
    enabled: !!templates?.length,
  });

  const handleDelete = async (template: ChargeTemplate) => {
    if (template.linked_count > 0) {
      toast.error(`Cannot delete template that is in use by ${template.linked_count} charge(s). Please unlink all charges first.`);
      return;
    }

    if (!confirm(`Are you sure you want to delete the template "${template.name}"?`)) {
      return;
    }

    try {
      await deleteChargeTemplateAction({ id: template.id, accountId });
      toast.success('Template deleted successfully');
      refetch();
    } catch (error) {
      toast.error('Failed to delete template');
    }
  };

  const handleEdit = (template: ChargeTemplate) => {
    router.push(`/home/${accountSlug}/charge-templates/${template.id}/edit`);
  };

  const toggleExpanded = (templateId: string) => {
    setExpandedTemplates(prev => {
      const next = new Set(prev);
      if (next.has(templateId)) {
        next.delete(templateId);
      } else {
        next.add(templateId);
      }
      return next;
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Spinner />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center p-8">
        <p className="text-destructive">Failed to load charge templates</p>
      </div>
    );
  }

  if (!templates || templates.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 border rounded-lg bg-muted/50">
        <p className="text-muted-foreground mb-4">No charge templates found</p>
        <p className="text-sm text-muted-foreground">
          Create your first location-based template to speed up rate card creation
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="border rounded-lg">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[40px]"></TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Location Combination</TableHead>
              <TableHead>Mode</TableHead>
              <TableHead>Container</TableHead>
              <TableHead>Charges</TableHead>
              <TableHead>Usage</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-[50px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {templates.map((template) => {
              const isExpanded = expandedTemplates.has(template.id);
              return (
                <Fragment key={template.id}>
                  <TableRow>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() => toggleExpanded(template.id)}
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </Button>
                    </TableCell>
                    <TableCell className="font-medium">{template.name}</TableCell>
                    <TableCell>
                      <LocationBadges template={template} />
                    </TableCell>
                    <TableCell>
                      <TransportModesBadges template={template} />
                    </TableCell>
                    <TableCell>
                      <ContainerBadges template={template} />
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {template.charge_count} charge{template.charge_count !== 1 ? 's' : ''}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">
                        <div>{template.usage_count || 0} lane pairs</div>
                        {template.linked_count > 0 && (
                          <div className="text-muted-foreground text-xs">
                            {template.linked_count} linked
                          </div>
                        )}
                        {linkableCounts && (linkableCounts[template.id] ?? 0) > 0 && (
                          <button
                            className="text-xs text-primary hover:underline cursor-pointer mt-0.5"
                            onClick={() => { setLinkTemplate(template); setShowLinkDialog(true); }}
                          >
                            {linkableCounts[template.id]} linkable
                          </button>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge variant={template.is_active ? 'default' : 'secondary'}>
                          {template.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                        <DeviationBadge deviation={template.deviation || null} />
                      </div>
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => handleEdit(template)}>
                            <Edit className="mr-2 h-4 w-4" />
                            Edit Template
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => { setLinkTemplate(template); setShowLinkDialog(true); }}>
                            <Link2 className="mr-2 h-4 w-4" />
                            Link to Rate Cards
                          </DropdownMenuItem>
                          {template.linked_count > 0 && (
                            <DropdownMenuItem onClick={() => { setPublishTemplate(template); setShowPublishDialog(true); }}>
                              <Send className="mr-2 h-4 w-4" />
                              Publish &amp; Propagate
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => handleDelete(template)}
                            className="text-destructive"
                            disabled={template.linked_count > 0}
                          >
                            <Trash className="mr-2 h-4 w-4" />
                            Delete Template
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                  {isExpanded && (
                    <ExpandedChargesRow
                      key={`${template.id}-expanded`}
                      template={template}
                      accountId={accountId}
                    />
                  )}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <EditTemplateDialogWrapper
        template={selectedTemplate}
        accountId={accountId}
        open={showEditDialog}
        onOpenChange={setShowEditDialog}
        onSuccess={() => {
          refetch();
          setShowEditDialog(false);
          setSelectedTemplate(null);
        }}
      />

      {linkTemplate && (
        <LinkTemplateDialog
          templateId={linkTemplate.id}
          templateName={linkTemplate.name}
          open={showLinkDialog}
          onOpenChange={setShowLinkDialog}
          onSuccess={() => {
            refetch();
            refetchLinkable();
            setLinkTemplate(null);
          }}
        />
      )}

      {publishTemplate && (
        <PublishTemplateDialog
          templateId={publishTemplate.id}
          templateName={publishTemplate.name}
          open={showPublishDialog}
          onOpenChange={setShowPublishDialog}
          onSuccess={() => {
            refetch();
            refetchLinkable();
            setPublishTemplate(null);
          }}
        />
      )}
    </>
  );
}
