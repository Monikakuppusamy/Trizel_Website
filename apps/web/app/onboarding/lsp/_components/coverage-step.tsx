'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Checkbox } from '@kit/ui/checkbox';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { Spinner } from '@kit/ui/spinner';
import { Badge } from '@kit/ui/badge';

const REGIONS = [
  {
    name: 'Asia Pacific',
    value: 'asia_pacific',
    countries: [
      { code: 'AU', name: 'Australia' },
      { code: 'NZ', name: 'New Zealand' },
      { code: 'SG', name: 'Singapore' },
      { code: 'MY', name: 'Malaysia' },
      { code: 'TH', name: 'Thailand' },
      { code: 'ID', name: 'Indonesia' },
      { code: 'PH', name: 'Philippines' },
      { code: 'VN', name: 'Vietnam' },
      { code: 'CN', name: 'China' },
      { code: 'HK', name: 'Hong Kong' },
      { code: 'JP', name: 'Japan' },
      { code: 'KR', name: 'South Korea' },
      { code: 'IN', name: 'India' },
    ]
  },
  {
    name: 'Europe',
    value: 'europe',
    countries: [
      { code: 'GB', name: 'United Kingdom' },
      { code: 'DE', name: 'Germany' },
      { code: 'FR', name: 'France' },
      { code: 'IT', name: 'Italy' },
      { code: 'ES', name: 'Spain' },
      { code: 'NL', name: 'Netherlands' },
      { code: 'BE', name: 'Belgium' },
      { code: 'SE', name: 'Sweden' },
      { code: 'DK', name: 'Denmark' },
      { code: 'NO', name: 'Norway' },
      { code: 'FI', name: 'Finland' },
      { code: 'PL', name: 'Poland' },
      { code: 'CZ', name: 'Czech Republic' },
    ]
  },
  {
    name: 'Americas',
    value: 'americas',
    countries: [
      { code: 'US', name: 'United States' },
      { code: 'CA', name: 'Canada' },
      { code: 'MX', name: 'Mexico' },
      { code: 'BR', name: 'Brazil' },
      { code: 'AR', name: 'Argentina' },
      { code: 'CL', name: 'Chile' },
      { code: 'CO', name: 'Colombia' },
      { code: 'PE', name: 'Peru' },
    ]
  },
  {
    name: 'Middle East & Africa',
    value: 'middle_east_africa',
    countries: [
      { code: 'AE', name: 'United Arab Emirates' },
      { code: 'SA', name: 'Saudi Arabia' },
      { code: 'QA', name: 'Qatar' },
      { code: 'KW', name: 'Kuwait' },
      { code: 'OM', name: 'Oman' },
      { code: 'EG', name: 'Egypt' },
      { code: 'ZA', name: 'South Africa' },
      { code: 'KE', name: 'Kenya' },
      { code: 'NG', name: 'Nigeria' },
    ]
  }
];

const MAJOR_PORTS = [
  'Singapore (SGSIN)',
  'Shanghai (CNSHA)',
  'Hong Kong (HKHKG)',
  'Rotterdam (NLRTM)',
  'Los Angeles (USLAX)',
  'Hamburg (DEHAM)',
  'Dubai (AEDXB)',
  'Antwerp (BEANR)',
  'Tokyo (JPTYO)',
  'Sydney (AUSYD)',
  'Melbourne (AUMEL)',
  'Auckland (NZAKL)',
];

const CoverageSchema = z.object({
  regions_covered: z.array(z.object({
    name: z.string(),
    value: z.string(),
    countries: z.array(z.string()),
  })).min(1, 'Select at least one region'),
  primary_ports: z.array(z.string()).optional(),
});

type CoverageData = z.infer<typeof CoverageSchema>;

interface CoverageStepProps {
  initialData: any;
  onComplete: (data: CoverageData) => void;
  onBack: () => void;
  isLoading: boolean;
}

export function CoverageStep({
  initialData,
  onComplete,
  onBack,
  isLoading
}: CoverageStepProps) {
  const form = useForm<CoverageData>({
    resolver: zodResolver(CoverageSchema),
    defaultValues: {
      regions_covered: initialData?.regions_covered || [],
      primary_ports: initialData?.primary_ports || [],
    },
  });

  const selectedRegions = form.watch('regions_covered') || [];

  const handleRegionToggle = (region: typeof REGIONS[0], checked: boolean) => {
    const currentRegions = form.getValues('regions_covered') || [];
    
    if (checked) {
      // Add region with all countries selected by default
      form.setValue('regions_covered', [
        ...currentRegions,
        {
          name: region.name,
          value: region.value,
          countries: region.countries.map(c => c.code),
        }
      ]);
    } else {
      // Remove region
      form.setValue(
        'regions_covered',
        currentRegions.filter(r => r.value !== region.value)
      );
    }
  };

  const handleCountryToggle = (regionValue: string, countryCode: string, checked: boolean) => {
    const currentRegions = form.getValues('regions_covered') || [];
    const updatedRegions = currentRegions.map(region => {
      if (region.value === regionValue) {
        const countries = checked
          ? [...region.countries, countryCode]
          : region.countries.filter(c => c !== countryCode);
        
        return { ...region, countries };
      }
      return region;
    });
    
    form.setValue('regions_covered', updatedRegions);
  };

  const onSubmit = (data: CoverageData) => {
    // Filter out regions with no countries selected
    const validRegions = data.regions_covered.filter(r => r.countries.length > 0);
    onComplete({ ...data, regions_covered: validRegions });
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
        {/* Geographic Coverage */}
        <FormField
          control={form.control}
          name="regions_covered"
          render={() => (
            <FormItem>
              <FormLabel>Geographic Coverage *</FormLabel>
              <FormDescription>
                Select the regions and countries where you operate
              </FormDescription>
              <div className="space-y-6 mt-4">
                {REGIONS.map((region) => {
                  const selectedRegion = selectedRegions.find(r => r.value === region.value);
                  const isRegionSelected = !!selectedRegion;
                  
                  return (
                    <div key={region.value} className="space-y-3">
                      <div className="flex items-center space-x-3">
                        <Checkbox
                          checked={isRegionSelected}
                          onCheckedChange={(checked) => 
                            handleRegionToggle(region, !!checked)
                          }
                          disabled={isLoading}
                        />
                        <FormLabel className="font-medium cursor-pointer">
                          {region.name}
                        </FormLabel>
                      </div>
                      
                      {isRegionSelected && (
                        <div className="ml-6 grid grid-cols-2 md:grid-cols-3 gap-3">
                          {region.countries.map((country) => (
                            <div key={country.code} className="flex items-center space-x-2">
                              <Checkbox
                                checked={selectedRegion.countries.includes(country.code)}
                                onCheckedChange={(checked) =>
                                  handleCountryToggle(region.value, country.code, !!checked)
                                }
                                disabled={isLoading}
                              />
                              <label className="text-sm cursor-pointer">
                                {country.name}
                              </label>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Primary Ports */}
        <FormField
          control={form.control}
          name="primary_ports"
          render={() => (
            <FormItem>
              <FormLabel>Primary Ports</FormLabel>
              <FormDescription>
                Select your main operational ports (optional)
              </FormDescription>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mt-4">
                {MAJOR_PORTS.map((port) => (
                  <FormField
                    key={port}
                    control={form.control}
                    name="primary_ports"
                    render={({ field }) => {
                      return (
                        <FormItem className="flex items-center space-x-2">
                          <FormControl>
                            <Checkbox
                              checked={field.value?.includes(port)}
                              onCheckedChange={(checked) => {
                                return checked
                                  ? field.onChange([...(field.value ?? []), port])
                                  : field.onChange(
                                      field.value?.filter((value) => value !== port)
                                    );
                              }}
                              disabled={isLoading}
                            />
                          </FormControl>
                          <FormLabel className="font-normal cursor-pointer text-sm">
                            {port}
                          </FormLabel>
                        </FormItem>
                      );
                    }}
                  />
                ))}
              </div>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="flex justify-between">
          <Button 
            type="button" 
            variant="outline" 
            onClick={onBack}
            disabled={isLoading}
          >
            <ChevronLeft className="mr-2 h-4 w-4" />
            Back
          </Button>
          
          <Button type="submit" disabled={isLoading}>
            {isLoading ? (
              <>
                <Spinner className="mr-2 h-4 w-4" />
                Saving...
              </>
            ) : (
              <>
                Continue
                <ChevronRight className="ml-2 h-4 w-4" />
              </>
            )}
          </Button>
        </div>
      </form>
    </Form>
  );
}