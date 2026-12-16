'use client';

import { useEffect, useState } from 'react';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { RefreshCw, Info } from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';
import { generateRateCardId, formatRateCardIdDisplay, type RateCardType } from '../_lib/rate-card-id-generator';

interface RateCardIdFieldProps {
  value: string;
  onChange: (value: string) => void;
  accountSlug: string;
  accountType: 'lsp' | 'vendor' | 'shipper';
  accountName: string;
  vendorCode?: string;
  customerSlug?: string;
  vendorRelationshipId?: string;
  disabled?: boolean;
  error?: string;
}

export function RateCardIdField({
  value,
  onChange,
  accountSlug,
  accountType,
  accountName,
  vendorCode,
  customerSlug,
  vendorRelationshipId,
  disabled = false,
  error,
}: RateCardIdFieldProps) {
  const supabase = useSupabase();
  const [isGenerating, setIsGenerating] = useState(false);
  const [displayId, setDisplayId] = useState('');
  const [useSequential, setUseSequential] = useState(true);

  // Generate ID on mount if not provided
  useEffect(() => {
    if (!value && !disabled) {
      handleGenerateId();
    }
  }, []);

  // Update display ID when value changes
  useEffect(() => {
    if (value) {
      setDisplayId(formatRateCardIdDisplay(value));
    }
  }, [value]);

  const handleGenerateId = async () => {
    setIsGenerating(true);
    try {
      const typeMap: Record<string, RateCardType> = {
        lsp: 'LSP',
        vendor: 'VRC',
        shipper: 'SRC',
      };

      const options = {
        type: typeMap[accountType] || 'LSP' as RateCardType,
        accountSlug,
        accountName,
      };

      let newId: string;
      if (useSequential) {
        newId = await generateRateCardId(supabase, options);
      } else {
        // Fallback to a simple generated ID
        const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const randomSeq = String(Math.floor(Math.random() * 999) + 1).padStart(3, '0');
        newId = `${options.type}-${accountSlug.toUpperCase().slice(0, 6)}-${dateStr}-${randomSeq}`;
      }

      onChange(newId);
    } catch (error) {
      console.error('Error generating rate card ID:', error);
      // Fallback to random ID
      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const randomSeq = String(Math.floor(Math.random() * 999) + 1).padStart(3, '0');
      const typeMap: Record<string, string> = { lsp: 'LSP', vendor: 'VRC', shipper: 'SRC' };
      const fallbackId = `${typeMap[accountType] || 'LSP'}-${(accountSlug || 'UNKNOWN').toUpperCase().slice(0, 6)}-${dateStr}-${randomSeq}`;
      onChange(fallbackId);
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label htmlFor="rate_card_id">
          Rate Card ID *
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Info className="ml-1 inline h-3 w-3 text-muted-foreground" />
              </TooltipTrigger>
              <TooltipContent>
                <p className="max-w-xs text-sm">
                  Auto-generated ID format: {accountType === 'vendor' ? 'VRC-VENDOR-CUSTOMER-DATE-SEQ' : `${accountType.toUpperCase()}-ACCOUNT-DATE-SEQ`}
                </p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </Label>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleGenerateId}
          disabled={disabled || isGenerating}
          className="h-8"
        >
          <RefreshCw className={`h-3 w-3 ${isGenerating ? 'animate-spin' : ''}`} />
          <span className="ml-1">Regenerate</span>
        </Button>
      </div>
      
      <div className="space-y-1">
        <Input
          id="rate_card_id"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={`e.g., ${accountType.toUpperCase()}-${accountSlug?.toUpperCase() || 'ACCOUNT'}-${new Date().toISOString().substring(0, 10).replace(/-/g, '')}-001`}
          disabled={disabled}
          className={error ? 'border-destructive' : ''}
        />
        
        {value && displayId && (
          <p className="text-xs text-muted-foreground">
            Display format: {displayId}
          </p>
        )}
        
        {error && (
          <p className="text-sm text-destructive">{error}</p>
        )}
      </div>

      <div className="flex items-center space-x-2 text-xs text-muted-foreground">
        <label className="flex items-center space-x-1 cursor-pointer">
          <input
            type="checkbox"
            checked={useSequential}
            onChange={(e) => setUseSequential(e.target.checked)}
            className="h-3 w-3"
          />
          <span>Use sequential numbering</span>
        </label>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Info className="h-3 w-3" />
            </TooltipTrigger>
            <TooltipContent>
              <p className="max-w-xs text-sm">
                Sequential: Counts existing rate cards for the day (001, 002, etc.)
                <br />
                Random: Uses random suffix for better concurrency
              </p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
    </div>
  );
}