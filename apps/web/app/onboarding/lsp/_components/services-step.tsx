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

const FREIGHT_MODES = [
  { value: 'air', label: 'Air Freight' },
  { value: 'sea', label: 'Sea Freight' },
  { value: 'road', label: 'Road Transport' },
  { value: 'rail', label: 'Rail Transport' },
];

const SERVICE_TYPES = [
  { value: 'freight_forwarding', label: 'Freight Forwarding' },
  { value: 'customs_clearance', label: 'Customs Clearance' },
  { value: 'warehousing', label: 'Warehousing & Storage' },
  { value: 'last_mile_delivery', label: 'Last Mile Delivery' },
  { value: 'cross_docking', label: 'Cross Docking' },
  { value: 'consolidation', label: 'Cargo Consolidation' },
];

const SPECIAL_CAPABILITIES = [
  { value: 'dangerous_goods', label: 'Dangerous Goods (DG)' },
  { value: 'cold_chain', label: 'Cold Chain / Temperature Controlled' },
  { value: 'oversized', label: 'Oversized / Project Cargo' },
  { value: 'high_value', label: 'High Value Cargo' },
  { value: 'live_animals', label: 'Live Animals' },
  { value: 'pharmaceuticals', label: 'Pharmaceuticals' },
];

const ServicesSchema = z.object({
  freight_modes: z.array(z.string()).min(1, 'Select at least one freight mode'),
  service_types: z.array(z.string()).min(1, 'Select at least one service type'),
  special_capabilities: z.array(z.string()).optional(),
});

type ServicesData = z.infer<typeof ServicesSchema>;

interface ServicesStepProps {
  initialData: any;
  onComplete: (data: ServicesData) => void;
  onBack: () => void;
  isLoading: boolean;
}

export function ServicesStep({
  initialData,
  onComplete,
  onBack,
  isLoading
}: ServicesStepProps) {
  const form = useForm<ServicesData>({
    resolver: zodResolver(ServicesSchema),
    defaultValues: {
      freight_modes: initialData?.freight_modes || [],
      service_types: initialData?.service_types || [],
      special_capabilities: initialData?.special_capabilities || [],
    },
  });

  const onSubmit = (data: ServicesData) => {
    onComplete(data);
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
        {/* Freight Modes */}
        <FormField
          control={form.control}
          name="freight_modes"
          render={() => (
            <FormItem>
              <FormLabel>Freight Modes *</FormLabel>
              <FormDescription>
                Select all transportation modes you offer
              </FormDescription>
              <div className="grid grid-cols-2 gap-4 mt-4">
                {FREIGHT_MODES.map((mode) => (
                  <FormField
                    key={mode.value}
                    control={form.control}
                    name="freight_modes"
                    render={({ field }) => {
                      return (
                        <FormItem className="flex items-center space-x-3">
                          <FormControl>
                            <Checkbox
                              checked={field.value?.includes(mode.value)}
                              onCheckedChange={(checked) => {
                                return checked
                                  ? field.onChange([...field.value, mode.value])
                                  : field.onChange(
                                      field.value?.filter(
                                        (value) => value !== mode.value
                                      )
                                    );
                              }}
                              disabled={isLoading}
                            />
                          </FormControl>
                          <FormLabel className="font-normal cursor-pointer">
                            {mode.label}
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

        {/* Service Types */}
        <FormField
          control={form.control}
          name="service_types"
          render={() => (
            <FormItem>
              <FormLabel>Service Types *</FormLabel>
              <FormDescription>
                What logistics services do you provide?
              </FormDescription>
              <div className="grid grid-cols-2 gap-4 mt-4">
                {SERVICE_TYPES.map((service) => (
                  <FormField
                    key={service.value}
                    control={form.control}
                    name="service_types"
                    render={({ field }) => {
                      return (
                        <FormItem className="flex items-center space-x-3">
                          <FormControl>
                            <Checkbox
                              checked={field.value?.includes(service.value)}
                              onCheckedChange={(checked) => {
                                return checked
                                  ? field.onChange([...field.value, service.value])
                                  : field.onChange(
                                      field.value?.filter(
                                        (value) => value !== service.value
                                      )
                                    );
                              }}
                              disabled={isLoading}
                            />
                          </FormControl>
                          <FormLabel className="font-normal cursor-pointer">
                            {service.label}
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

        {/* Special Capabilities */}
        <FormField
          control={form.control}
          name="special_capabilities"
          render={() => (
            <FormItem>
              <FormLabel>Special Capabilities</FormLabel>
              <FormDescription>
                Do you handle any specialized cargo? (Optional)
              </FormDescription>
              <div className="grid grid-cols-2 gap-4 mt-4">
                {SPECIAL_CAPABILITIES.map((capability) => (
                  <FormField
                    key={capability.value}
                    control={form.control}
                    name="special_capabilities"
                    render={({ field }) => {
                      return (
                        <FormItem className="flex items-center space-x-3">
                          <FormControl>
                            <Checkbox
                              checked={field.value?.includes(capability.value)}
                              onCheckedChange={(checked) => {
                                return checked
                                  ? field.onChange([...(field.value || []), capability.value])
                                  : field.onChange(
                                      field.value?.filter(
                                        (value) => value !== capability.value
                                      )
                                    );
                              }}
                              disabled={isLoading}
                            />
                          </FormControl>
                          <FormLabel className="font-normal cursor-pointer">
                            {capability.label}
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