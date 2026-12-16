'use client';

import { useEffect, useState } from 'react';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Skeleton } from '@kit/ui/skeleton';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { InfoIcon } from 'lucide-react';
import { fetchWithCsrf } from '~/lib/csrf';

interface DynamicLimit {
  limit_key: string;
  display_name: string;
  limit_value: number;
  unit_name: string;
  has_overage_pricing: boolean;
}

interface DynamicLimitsEditorProps {
  tierId?: string;
  accountType: string;
  onChange: (limits: DynamicLimit[]) => void;
}

export function DynamicLimitsEditor({ tierId, accountType, onChange }: DynamicLimitsEditorProps) {
  const [limits, setLimits] = useState<DynamicLimit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchLimits();
  }, [tierId]);

  const fetchLimits = async () => {
    try {
      setLoading(true);
      setError(null);
      
      // If creating new tier, fetch limit definitions
      const url = !tierId 
        ? `/api/admin/pricing-limits?accountType=${accountType}`
        : `/api/admin/pricing-tiers/${tierId}/limits`;
        
      const response = await fetchWithCsrf(url);
      
      if (!response.ok) {
        throw new Error('Failed to fetch limits');
      }
      
      const data = await response.json();
      
      // For new tiers, initialize with 0 values
      const formattedLimits = !tierId 
        ? data.map((def: any) => ({
            limit_key: def.limit_key,
            display_name: def.display_name,
            limit_value: 0,
            unit_name: def.unit_name,
            has_overage_pricing: false
          }))
        : data;
        
      setLimits(formattedLimits);
      onChange(formattedLimits);
    } catch (err) {
      console.error('Error fetching limits:', err);
      setError('Failed to load limits');
    } finally {
      setLoading(false);
    }
  };

  const handleLimitChange = (limitKey: string, value: number) => {
    const updatedLimits = limits.map(limit => 
      limit.limit_key === limitKey 
        ? { ...limit, limit_value: value }
        : limit
    );
    setLimits(updatedLimits);
    onChange(updatedLimits);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-10 w-full" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }

  if (limits.length === 0) {
    return (
      <Alert>
        <InfoIcon className="h-4 w-4" />
        <AlertDescription>
          No limit definitions found for {accountType} accounts.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {limits.map((limit) => (
          <div key={limit.limit_key} className="space-y-2">
            <Label htmlFor={limit.limit_key}>
              {limit.display_name}
              {limit.has_overage_pricing && (
                <span className="ml-2 text-xs text-muted-foreground">
                  (overage pricing available)
                </span>
              )}
            </Label>
            <div className="flex items-center space-x-2">
              <Input
                id={limit.limit_key}
                type="number"
                min="0"
                value={limit.limit_value}
                onChange={(e) => handleLimitChange(limit.limit_key, parseInt(e.target.value) || 0)}
                className="flex-1"
              />
              <span className="text-sm text-muted-foreground w-20">
                {limit.unit_name}
              </span>
            </div>
            {limit.limit_value === -1 && (
              <p className="text-xs text-muted-foreground">
                -1 means unlimited
              </p>
            )}
          </div>
        ))}
      </div>
      
      <Alert>
        <InfoIcon className="h-4 w-4" />
        <AlertDescription>
          These limits define what&apos;s included in the plan. Configure overage pricing in the &quot;Overage Rules&quot; tab.
        </AlertDescription>
      </Alert>
    </div>
  );
}