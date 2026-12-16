'use client';

import { useEffect, useState } from 'react';
import { Building2, ChevronDown, TrendingUp, Package } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Separator } from '@kit/ui/separator';
import { formatCurrency } from '~/lib/utils/format';
import { getSupabaseClient } from '@kit/supabase/client';

interface InvoiceChainItem {
  level: number;
  invoice_id: string;
  parent_invoice_id: string | null;
  account_id: string;
  account_name: string;
  account_type: string;
  markup_percentage: number;
  markup_type: string;
  original_amount: number;
  marked_up_amount: number;
  created_at: string;
}

interface InvoiceChainViewProps {
  invoiceId: string;
  currencyCode?: string;
}

export function InvoiceChainView({ invoiceId, currencyCode = 'USD' }: InvoiceChainViewProps) {
  const [chain, setChain] = useState<InvoiceChainItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadInvoiceChain();
  }, [invoiceId]);

  const loadInvoiceChain = async () => {
    try {
      setLoading(true);
      const supabase = getSupabaseClient();
      
      const { data, error } = await supabase
        .rpc('get_invoice_chain', { p_invoice_id: invoiceId });
      
      if (error) throw error;
      
      setChain(data || []);
    } catch (err) {
      console.error('Error loading invoice chain:', err);
      setError('Failed to load invoice chain');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="text-center text-muted-foreground">
            Loading invoice chain...
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error || chain.length === 0) {
    return null; // Don't show anything if no chain exists
  }

  const getAccountIcon = (accountType: string) => {
    switch (accountType) {
      case 'shipper':
        return <Package className="h-4 w-4" />;
      case 'lsp':
        return <Building2 className="h-4 w-4" />;
      default:
        return <Building2 className="h-4 w-4" />;
    }
  };

  const getAccountTypeBadge = (accountType: string) => {
    const variants: Record<string, "default" | "secondary" | "outline"> = {
      shipper: "default",
      lsp: "secondary",
    };
    
    return (
      <Badge variant={variants[accountType] || "outline"} className="ml-2">
        {accountType.toUpperCase()}
      </Badge>
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TrendingUp className="h-5 w-5" />
          Invoice Supply Chain
        </CardTitle>
        <CardDescription>
          Track this invoice through the multi-tier supply chain
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {chain.map((item, index) => (
            <div key={item.invoice_id}>
              <div className="flex items-start gap-4">
                <div className="flex flex-col items-center">
                  <div className={`rounded-full p-2 ${
                    item.invoice_id === invoiceId 
                      ? 'bg-primary text-primary-foreground' 
                      : 'bg-muted'
                  }`}>
                    {getAccountIcon(item.account_type)}
                  </div>
                  {index < chain.length - 1 && (
                    <div className="w-0.5 h-16 bg-muted mt-2" />
                  )}
                </div>
                
                <div className="flex-1 space-y-2">
                  <div className="flex items-center gap-2">
                    <h4 className="font-medium">{item.account_name}</h4>
                    {getAccountTypeBadge(item.account_type)}
                    {item.invoice_id === invoiceId && (
                      <Badge variant="outline" className="ml-auto">
                        Current Invoice
                      </Badge>
                    )}
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <span className="text-muted-foreground">Original Amount:</span>
                      <p className="font-medium">
                        {formatCurrency(item.original_amount || 0, currencyCode)}
                      </p>
                    </div>
                    
                    {item.markup_percentage > 0 && (
                      <div>
                        <span className="text-muted-foreground">Markup:</span>
                        <p className="font-medium">
                          {item.markup_type === 'percentage' 
                            ? `${(item.markup_percentage * 100).toFixed(0)}%`
                            : formatCurrency(item.markup_percentage, currencyCode)
                          }
                          {' '}
                          <span className="text-xs text-muted-foreground">
                            ({item.markup_type})
                          </span>
                        </p>
                      </div>
                    )}
                    
                    {item.marked_up_amount && item.marked_up_amount !== item.original_amount && (
                      <>
                        <div>
                          <span className="text-muted-foreground">Final Amount:</span>
                          <p className="font-medium text-primary">
                            {formatCurrency(item.marked_up_amount, currencyCode)}
                          </p>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Difference:</span>
                          <p className="font-medium text-green-600">
                            +{formatCurrency(
                              item.marked_up_amount - item.original_amount, 
                              currencyCode
                            )}
                          </p>
                        </div>
                      </>
                    )}
                  </div>
                  
                  <div className="text-xs text-muted-foreground">
                    Level {item.level} in supply chain
                  </div>
                </div>
              </div>
              
              {index < chain.length - 1 && (
                <div className="flex items-center ml-5 -mt-2 mb-2">
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                </div>
              )}
            </div>
          ))}
        </div>
        
        {chain.length > 1 && (
          <>
            <Separator className="my-4" />
            <div className="bg-muted/50 rounded-lg p-4">
              <h5 className="font-medium text-sm mb-2">Supply Chain Summary</h5>
              <div className="grid grid-cols-3 gap-4 text-sm">
                <div>
                  <span className="text-muted-foreground">Total Tiers:</span>
                  <p className="font-medium">{chain.length}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Original Amount:</span>
                  <p className="font-medium">
                    {formatCurrency(chain[0]?.original_amount || 0, currencyCode)}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Total Markup:</span>
                  <p className="font-medium text-green-600">
                    {formatCurrency(
                      (chain[chain.length - 1]?.marked_up_amount || 0) - 
                      (chain[0]?.original_amount || 0),
                      currencyCode
                    )}
                  </p>
                </div>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}