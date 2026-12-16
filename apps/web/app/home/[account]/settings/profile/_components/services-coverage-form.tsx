'use client';

import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Checkbox } from '@kit/ui/checkbox';
import { Badge } from '@kit/ui/badge';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';
import { Plus, X, Map } from 'lucide-react';
import { updateServicesCoverageAction } from '../_lib/server/lsp-profile-actions';
import { CoverageMap } from './coverage-map';
import { If } from '@kit/ui/if';
import { getPortDisplayName } from './unlocode-ports';

const ServicesCoverageSchema = z.object({
  freight_modes: z.array(z.string()),
  service_types: z.array(z.string()),
  special_capabilities: z.array(z.string()),
  regions_covered: z.array(z.object({
    name: z.string(),
    countries: z.array(z.string()),
  })),
  primary_ports: z.array(z.string()),
});

type ServicesCoverageFormData = z.infer<typeof ServicesCoverageSchema>;

interface ServicesCoverageFormProps {
  profile: any;
  accountId: string;
}

const freightModeOptions = [
  { value: 'air', label: 'Air Freight' },
  { value: 'sea', label: 'Sea Freight' },
  { value: 'road', label: 'Road Transport' },
  { value: 'rail', label: 'Rail Transport' },
];

const serviceTypeOptions = [
  { value: 'freight_forwarding', label: 'Freight Forwarding' },
  { value: 'customs_clearance', label: 'Customs Clearance' },
  { value: 'warehousing', label: 'Warehousing' },
  { value: 'distribution', label: 'Distribution' },
  { value: 'last_mile', label: 'Last Mile Delivery' },
  { value: 'consolidation', label: 'Consolidation' },
];

const specialCapabilityOptions = [
  { value: 'dangerous_goods', label: 'Dangerous Goods' },
  { value: 'cold_chain', label: 'Cold Chain' },
  { value: 'oversized', label: 'Oversized Cargo' },
  { value: 'high_value', label: 'High Value Goods' },
  { value: 'perishables', label: 'Perishables' },
  { value: 'pharmaceuticals', label: 'Pharmaceuticals' },
];

export function ServicesCoverageForm({ profile, accountId }: ServicesCoverageFormProps) {
  const [isPending, startTransition] = useTransition();
  const [newPort, setNewPort] = useState('');
  const [newRegion, setNewRegion] = useState({ name: '', countries: '' });
  const [showMap, setShowMap] = useState(false);
  
  const form = useForm<ServicesCoverageFormData>({
    resolver: zodResolver(ServicesCoverageSchema),
    defaultValues: {
      freight_modes: profile?.freight_modes || [],
      service_types: profile?.service_types || [],
      special_capabilities: profile?.special_capabilities || [],
      regions_covered: profile?.regions_covered || [],
      primary_ports: profile?.primary_ports || [],
    },
  });

  const onSubmit = (data: ServicesCoverageFormData) => {
    startTransition(async () => {
      try {
        await updateServicesCoverageAction({ ...data, accountId });
        toast.success('Services and coverage updated successfully');
      } catch (error) {
        toast.error('Failed to update services and coverage');
      }
    });
  };

  const addPort = () => {
    if (newPort.trim()) {
      const currentPorts = form.getValues('primary_ports');
      form.setValue('primary_ports', [...currentPorts, newPort.trim()]);
      setNewPort('');
    }
  };

  const removePort = (index: number) => {
    const currentPorts = form.getValues('primary_ports');
    form.setValue('primary_ports', currentPorts.filter((_, i) => i !== index));
  };

  const addRegion = () => {
    if (newRegion.name.trim() && newRegion.countries.trim()) {
      const currentRegions = form.getValues('regions_covered');
      const countries = newRegion.countries.split(',').map(c => c.trim());
      form.setValue('regions_covered', [...currentRegions, { name: newRegion.name, countries }]);
      setNewRegion({ name: '', countries: '' });
    }
  };

  const removeRegion = (index: number) => {
    const currentRegions = form.getValues('regions_covered');
    form.setValue('regions_covered', currentRegions.filter((_, i) => i !== index));
  };

  const handleMapUpdate = (data: any) => {
    if (data.regions) {
      form.setValue('regions_covered', data.regions);
    }
    if (data.primaryPorts) {
      form.setValue('primary_ports', data.primaryPorts);
    }
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Freight Modes</CardTitle>
          <CardDescription>
            Select the freight modes your company handles
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {freightModeOptions.map((option) => (
              <div key={option.value} className="flex items-center space-x-2">
                <Checkbox
                  id={option.value}
                  checked={form.watch('freight_modes').includes(option.value)}
                  onCheckedChange={(checked) => {
                    const current = form.getValues('freight_modes');
                    if (checked) {
                      form.setValue('freight_modes', [...current, option.value]);
                    } else {
                      form.setValue('freight_modes', current.filter(v => v !== option.value));
                    }
                  }}
                />
                <Label htmlFor={option.value}>{option.label}</Label>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Service Types</CardTitle>
          <CardDescription>
            Services your company provides
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {serviceTypeOptions.map((option) => (
              <div key={option.value} className="flex items-center space-x-2">
                <Checkbox
                  id={option.value}
                  checked={form.watch('service_types').includes(option.value)}
                  onCheckedChange={(checked) => {
                    const current = form.getValues('service_types');
                    if (checked) {
                      form.setValue('service_types', [...current, option.value]);
                    } else {
                      form.setValue('service_types', current.filter(v => v !== option.value));
                    }
                  }}
                />
                <Label htmlFor={option.value}>{option.label}</Label>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Special Capabilities</CardTitle>
          <CardDescription>
            Specialized cargo handling capabilities
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {specialCapabilityOptions.map((option) => (
              <div key={option.value} className="flex items-center space-x-2">
                <Checkbox
                  id={option.value}
                  checked={form.watch('special_capabilities').includes(option.value)}
                  onCheckedChange={(checked) => {
                    const current = form.getValues('special_capabilities');
                    if (checked) {
                      form.setValue('special_capabilities', [...current, option.value]);
                    } else {
                      form.setValue('special_capabilities', current.filter(v => v !== option.value));
                    }
                  }}
                />
                <Label htmlFor={option.value}>{option.label}</Label>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex justify-between items-center">
            <div>
              <CardTitle>Geographic Coverage</CardTitle>
              <CardDescription>
                Regions and countries where you operate
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              variant={showMap ? 'default' : 'outline'}
              onClick={() => setShowMap(!showMap)}
            >
              <Map className="h-4 w-4 mr-1" />
              {showMap ? 'Hide Map' : 'Show Map'}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <If condition={showMap}>
            <CoverageMap
              regions={form.watch('regions_covered')}
              primaryPorts={form.watch('primary_ports')}
              freightModes={form.watch('freight_modes')}
              onUpdate={handleMapUpdate}
            />
          </If>
          
          <If condition={!showMap}>
            <>
              <div className="space-y-2">
                {form.watch('regions_covered').map((region, index) => (
                  <div key={index} className="flex items-center justify-between p-3 border rounded-lg">
                    <div>
                      <div className="font-medium">{region.name}</div>
                      <div className="flex gap-1 mt-1 flex-wrap">
                        {region.countries.map((country, i) => (
                          <Badge key={i} variant="secondary">{country}</Badge>
                        ))}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => removeRegion(index)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
              
              <div className="flex gap-2">
                <Input
                  placeholder="Region name (e.g., Asia Pacific)"
                  value={newRegion.name}
                  onChange={(e) => setNewRegion({ ...newRegion, name: e.target.value })}
                />
                <Input
                  placeholder="Countries (comma-separated)"
                  value={newRegion.countries}
                  onChange={(e) => setNewRegion({ ...newRegion, countries: e.target.value })}
                />
                <Button type="button" onClick={addRegion}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </>
          </If>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Primary Ports</CardTitle>
          <CardDescription>
            Main ports where you have operations
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {form.watch('primary_ports').map((port, index) => (
              <Badge key={index} variant="secondary" className="gap-1">
                {getPortDisplayName(port)}
                <button
                  type="button"
                  onClick={() => removePort(index)}
                  className="ml-1 hover:text-destructive"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
          
          <div className="flex gap-2">
            <Input
              placeholder="Port UNLOCODE (e.g., SGSIN, NLRTM, USLAX)"
              value={newPort}
              onChange={(e) => setNewPort(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addPort();
                }
              }}
            />
            <Button type="button" onClick={addPort}>
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Enter port UNLOCODE (e.g., SGSIN for Singapore, NLRTM for Rotterdam, USLAX for Los Angeles)
          </p>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={isPending}>
          {isPending && <Spinner className="mr-2 h-4 w-4" />}
          Save Changes
        </Button>
      </div>
    </form>
  );
}