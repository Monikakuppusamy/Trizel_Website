'use client';

import { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';

import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from '@kit/ui/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Skeleton } from '@kit/ui/skeleton';
import { UseFormReturn } from 'react-hook-form';

interface VendorSelectFieldProps {
  form: UseFormReturn<any>;
  accountId: string;
  required?: boolean;
}

interface VendorOption {
  id: string;
  name: string;
  code: string;
  status: string;
}

export function VendorSelectField({ 
  form, 
  accountId,
  required = false 
}: VendorSelectFieldProps) {
  const [vendors, setVendors] = useState<VendorOption[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchVendors();
  }, [accountId]);

  const fetchVendors = async () => {
    try {
      setLoading(true);
      const response = await fetch(`/api/vendors?account_id=${accountId}&status=active`);
      
      if (!response.ok) {
        throw new Error('Failed to fetch vendors');
      }

      const data = await response.json();
      setVendors(data);
    } catch (error) {
      console.error('Error fetching vendors:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  return (
    <FormField
      control={form.control}
      name="vendor_account_id"
      render={({ field }) => (
        <FormItem>
          <FormLabel>
            <span className="flex items-center gap-2">
              <Building2 className="h-4 w-4" />
              Vendor {required && <span className="text-destructive">*</span>}
            </span>
          </FormLabel>
          <Select 
            onValueChange={field.onChange} 
            defaultValue={field.value}
            disabled={vendors.length === 0}
          >
            <FormControl>
              <SelectTrigger>
                <SelectValue placeholder={
                  vendors.length === 0 
                    ? "No active vendors available" 
                    : "Select vendor who sent this invoice"
                } />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              {vendors.map((vendor) => (
                <SelectItem key={vendor.id} value={vendor.id}>
                  <div className="flex items-center justify-between w-full">
                    <span>{vendor.name}</span>
                    {vendor.code && (
                      <span className="text-muted-foreground text-xs ml-2">
                        ({vendor.code})
                      </span>
                    )}
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FormDescription>
            Select the LSP vendor who submitted this invoice. This helps match against the correct rate card.
          </FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}