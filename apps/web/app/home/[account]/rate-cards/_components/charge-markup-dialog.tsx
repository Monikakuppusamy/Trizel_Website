'use client';

import { useState, useMemo } from 'react';
import { 
  DollarSign, 
  Percent, 
  Calculator, 
  ArrowUp, 
  ArrowDown, 
  Minus,
  AlertCircle
} from 'lucide-react';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Input } from '@kit/ui/input';
import { Badge } from '@kit/ui/badge';
import { cn } from '@kit/ui/cn';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { ScrollArea } from '@kit/ui/scroll-area';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@kit/ui/accordion';

interface ChargeCode {
  id: string;
  charge_code: string;
  charge_name: string;
  amount: number;
  currency: string;
  lane_pair_id?: string;
  origin?: string;
  destination?: string;
  min_amount?: number;
  max_amount?: number;
  unit_of_measure?: string;
}

interface ChargeMarkup {
  chargeCodeId: string;
  originalAmount: number;
  markupType: 'percentage' | 'fixed' | 'none';
  markupValue: number;
  finalAmount: number;
}

interface ChargeMarkupDialogProps {
  isOpen: boolean;
  onClose: () => void;
  rateCardName: string;
  charges: ChargeCode[];
  customers: { id: string; name: string }[];
  onConfirm: (markups: Map<string, ChargeMarkup>, selectedCustomers: string[]) => void;
}

export function ChargeMarkupDialog({
  isOpen,
  onClose,
  rateCardName,
  charges = [],
  customers = [],
  onConfirm,
}: ChargeMarkupDialogProps) {
  const [selectedCustomers, setSelectedCustomers] = useState<string[]>([]);
  const [bulkMarkupType, setBulkMarkupType] = useState<'percentage' | 'fixed'>('percentage');
  const [bulkMarkupValue, setBulkMarkupValue] = useState<number>(0);
  const [chargeMarkups, setChargeMarkups] = useState<Map<string, ChargeMarkup>>(new Map());
  const [activeTab, setActiveTab] = useState('charges');

  // Initialize charge markups
  useMemo(() => {
    const initialMarkups = new Map<string, ChargeMarkup>();
    charges.forEach(charge => {
      initialMarkups.set(charge.id, {
        chargeCodeId: charge.id,
        originalAmount: charge.amount,
        markupType: 'none',
        markupValue: 0,
        finalAmount: charge.amount,
      });
    });
    // eslint-disable-next-line react-hooks/set-state-in-render -- Initializing state from props
    setChargeMarkups(initialMarkups);
  }, [charges]);

  const calculateMarkup = (
    originalAmount: number,
    markupType: 'percentage' | 'fixed' | 'none',
    markupValue: number
  ): number => {
    switch (markupType) {
      case 'percentage':
        return originalAmount * (1 + markupValue / 100);
      case 'fixed':
        return originalAmount + markupValue;
      case 'none':
        return originalAmount;
      default:
        return originalAmount;
    }
  };

  const applyBulkMarkup = (percentage: number) => {
    const updatedMarkups = new Map<string, ChargeMarkup>();
    charges.forEach(charge => {
      const finalAmount = calculateMarkup(charge.amount, 'percentage', percentage);
      updatedMarkups.set(charge.id, {
        chargeCodeId: charge.id,
        originalAmount: charge.amount,
        markupType: 'percentage',
        markupValue: percentage,
        finalAmount: finalAmount,
      });
    });
    setChargeMarkups(updatedMarkups);
    setBulkMarkupType('percentage');
    setBulkMarkupValue(percentage);
  };

  const updateChargeMarkup = (
    chargeId: string,
    markupType: 'percentage' | 'fixed' | 'none',
    markupValue: number
  ) => {
    const charge = charges.find(c => c.id === chargeId);
    if (!charge) return;

    const finalAmount = calculateMarkup(charge.amount, markupType, markupValue);
    const updatedMarkups = new Map(chargeMarkups);
    updatedMarkups.set(chargeId, {
      chargeCodeId: chargeId,
      originalAmount: charge.amount,
      markupType,
      markupValue,
      finalAmount,
    });
    setChargeMarkups(updatedMarkups);
  };

  const resetChargeMarkup = (chargeId: string) => {
    const charge = charges.find(c => c.id === chargeId);
    if (!charge) return;

    const updatedMarkups = new Map(chargeMarkups);
    updatedMarkups.set(chargeId, {
      chargeCodeId: chargeId,
      originalAmount: charge.amount,
      markupType: 'none',
      markupValue: 0,
      finalAmount: charge.amount,
    });
    setChargeMarkups(updatedMarkups);
  };

  const getMarkupIcon = (markup: ChargeMarkup) => {
    if (markup.markupValue > 0) {
      return <ArrowUp className="h-4 w-4 text-green-500" />;
    } else if (markup.markupValue < 0) {
      return <ArrowDown className="h-4 w-4 text-red-500" />;
    }
    return <Minus className="h-4 w-4 text-muted-foreground" />;
  };

  const getMarkupBadge = (markup: ChargeMarkup) => {
    if (markup.markupType === 'none') return null;
    
    const isPositive = markup.markupValue > 0;
    const variant = isPositive ? 'default' : 'destructive';
    const prefix = isPositive ? '+' : '';
    const suffix = markup.markupType === 'percentage' ? '%' : '';
    
    return (
      <Badge variant={variant} className="ml-2">
        {prefix}{markup.markupValue}{suffix}
      </Badge>
    );
  };

  const totalOriginal = useMemo(() => {
    return charges.reduce((sum, charge) => sum + charge.amount, 0);
  }, [charges]);

  const totalFinal = useMemo(() => {
    return Array.from(chargeMarkups.values()).reduce(
      (sum, markup) => sum + markup.finalAmount,
      0
    );
  }, [chargeMarkups]);

  const totalMarkupAmount = totalFinal - totalOriginal;
  const effectiveMarginPercentage = ((totalMarkupAmount / totalOriginal) * 100).toFixed(2);

  const handleConfirm = () => {
    if (selectedCustomers.length === 0) {
      alert('Please select at least one customer');
      return;
    }
    onConfirm(chargeMarkups, selectedCustomers);
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-5xl h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Calculator className="h-5 w-5" />
            Configure Rate Card Markup
          </DialogTitle>
          <DialogDescription>
            Apply markup to partner rate card charges for customer assignment
          </DialogDescription>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col min-h-0">
          <TabsList className="grid w-full grid-cols-3 flex-shrink-0">
            <TabsTrigger value="charges">Charge Markups</TabsTrigger>
            <TabsTrigger value="customers">Select Customers</TabsTrigger>
            <TabsTrigger value="summary">Review & Apply</TabsTrigger>
          </TabsList>

          <TabsContent value="charges" className="flex-1 flex flex-col gap-4 min-h-0">
            {/* Quick Apply Section */}
            <div className="rounded-lg border p-4 flex-shrink-0">
              <h4 className="text-sm font-medium mb-3">Quick Apply to All Charges</h4>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => applyBulkMarkup(10)}
                >
                  +10%
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => applyBulkMarkup(15)}
                >
                  +15%
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => applyBulkMarkup(20)}
                >
                  +20%
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => applyBulkMarkup(-5)}
                >
                  -5%
                </Button>
                <div className="flex gap-2 ml-auto">
                  <Input
                    type="number"
                    placeholder="Custom %"
                    className="w-24"
                    onChange={(e) => setBulkMarkupValue(Number(e.target.value))}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => applyBulkMarkup(bulkMarkupValue)}
                  >
                    Apply
                  </Button>
                </div>
              </div>
            </div>

            {/* Charges by Lane Pair Accordion */}
            <div className="flex-1 overflow-auto">
              <Accordion type="multiple" className="space-y-2">
                {/* Group charges by lane pair */}
                {Object.entries(
                  charges.reduce((acc, charge) => {
                    const laneKey = charge.origin && charge.destination
                      ? `${charge.origin} → ${charge.destination}`
                      : 'General Charges';
                    if (!acc[laneKey]) acc[laneKey] = [];
                    acc[laneKey].push(charge);
                    return acc;
                  }, {} as Record<string, typeof charges>)
                ).map(([laneKey, laneCharges]) => (
                  <AccordionItem key={laneKey} value={laneKey} className="border rounded-lg">
                    <AccordionTrigger className="px-4 py-3 hover:no-underline">
                      <div className="flex items-center justify-between w-full">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-xs">
                            {laneCharges.length} charges
                          </Badge>
                          <span className="font-medium">{laneKey}</span>
                        </div>
                        <div className="text-sm text-muted-foreground">
                          Total: ${laneCharges.reduce((sum, charge) => {
                            const markup = chargeMarkups.get(charge.id);
                            return sum + (markup?.finalAmount || charge.amount);
                          }, 0).toFixed(2)}
                        </div>
                      </div>
                    </AccordionTrigger>
                    <AccordionContent className="px-4 pb-4">
                      <div className="space-y-3">
                        {laneCharges.map((charge) => {
                          const markup = chargeMarkups.get(charge.id);
                          if (!markup) return null;

                          return (
                            <div key={charge.id} className="flex items-center gap-4 p-3 border rounded-lg bg-muted/20">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 mb-1">
                                  {getMarkupIcon(markup)}
                                  <span className="font-medium">{charge.charge_code}</span>
                                  <span className="text-sm text-muted-foreground">
                                    {charge.charge_name}
                                  </span>
                                </div>
                                <div className="text-sm font-mono text-muted-foreground">
                                  Partner: ${charge.amount.toFixed(2)}
                                </div>
                              </div>
                              
                              <div className="flex items-center gap-2">
                                <Select
                                  value={markup.markupType}
                                  onValueChange={(value) => 
                                    updateChargeMarkup(
                                      charge.id,
                                      value as 'percentage' | 'fixed' | 'none',
                                      markup.markupValue
                                    )
                                  }
                                >
                                  <SelectTrigger className="w-28">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="none">None</SelectItem>
                                    <SelectItem value="percentage">%</SelectItem>
                                    <SelectItem value="fixed">$</SelectItem>
                                  </SelectContent>
                                </Select>
                                
                                <Input
                                  type="number"
                                  value={markup.markupValue}
                                  onChange={(e) =>
                                    updateChargeMarkup(
                                      charge.id,
                                      markup.markupType,
                                      Number(e.target.value)
                                    )
                                  }
                                  className="w-20"
                                  disabled={markup.markupType === 'none'}
                                />
                                
                                <div className="text-right min-w-[80px]">
                                  <div className={cn(
                                    "font-mono font-semibold text-sm",
                                    markup.markupValue > 0 && "text-green-600",
                                    markup.markupValue < 0 && "text-red-600"
                                  )}>
                                    ${markup.finalAmount.toFixed(2)}
                                  </div>
                                  {getMarkupBadge(markup)}
                                </div>
                                
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => resetChargeMarkup(charge.id)}
                                >
                                  Reset
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>
          </TabsContent>

          <TabsContent value="customers" className="flex-1">
            <div className="space-y-4">
              <Alert>
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  Select customers who will receive this rate card with the configured markups.
                  Each customer will get their own copy of the rate card.
                </AlertDescription>
              </Alert>

              <ScrollArea className="h-[400px]">
                <div className="space-y-2">
                  {customers.map((customer) => (
                    <div
                      key={customer.id}
                      className="flex items-center space-x-3 rounded-lg border p-3 hover:bg-muted/50"
                    >
                      <input
                        type="checkbox"
                        id={customer.id}
                        checked={selectedCustomers.includes(customer.id)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedCustomers([...selectedCustomers, customer.id]);
                          } else {
                            setSelectedCustomers(
                              selectedCustomers.filter((id) => id !== customer.id)
                            );
                          }
                        }}
                        className="h-4 w-4"
                      />
                      <label
                        htmlFor={customer.id}
                        className="flex-1 cursor-pointer font-medium"
                      >
                        {customer.name}
                      </label>
                    </div>
                  ))}
                </div>
              </ScrollArea>

              {selectedCustomers.length > 0 && (
                <div className="rounded-lg bg-muted p-3">
                  <p className="text-sm font-medium">
                    Selected: {selectedCustomers.length} customer(s)
                  </p>
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="summary" className="flex-1">
            <div className="space-y-6">
              {/* Rate Card Summary */}
              <div className="rounded-lg border p-4">
                <h4 className="font-medium mb-3">Rate Card Summary</h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span>Partner Rate Card:</span>
                    <span className="font-medium">{rateCardName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total Charges:</span>
                    <span className="font-medium">{charges.length}</span>
                  </div>
                </div>
              </div>

              {/* Pricing Summary */}
              <div className="rounded-lg border p-4">
                <h4 className="font-medium mb-3">Pricing Summary</h4>
                <div className="space-y-3">
                  <div className="flex justify-between text-sm">
                    <span>Total Partner Cost:</span>
                    <span className="font-mono">${totalOriginal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span>Total Markup Amount:</span>
                    <span className={cn(
                      "font-mono font-medium",
                      totalMarkupAmount > 0 && "text-green-600",
                      totalMarkupAmount < 0 && "text-red-600"
                    )}>
                      {totalMarkupAmount > 0 ? '+' : ''}${totalMarkupAmount.toFixed(2)}
                    </span>
                  </div>
                  <div className="border-t pt-3">
                    <div className="flex justify-between">
                      <span className="font-medium">Total Customer Price:</span>
                      <span className="font-mono font-semibold text-lg">
                        ${totalFinal.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm text-muted-foreground mt-1">
                      <span>Effective Margin:</span>
                      <span className={cn(
                        Number(effectiveMarginPercentage) > 0 && "text-green-600",
                        Number(effectiveMarginPercentage) < 0 && "text-red-600"
                      )}>
                        {effectiveMarginPercentage}%
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Assignment Summary */}
              <div className="rounded-lg border p-4">
                <h4 className="font-medium mb-3">Assignment Summary</h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span>Selected Customers:</span>
                    <span className="font-medium">{selectedCustomers.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Rate Cards to Create:</span>
                    <span className="font-medium">{selectedCustomers.length}</span>
                  </div>
                </div>
              </div>

              <Alert>
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  Once assigned, each customer will receive their own copy of the rate card 
                  with the configured markups. Customers will only see the final prices, 
                  not the markup details or partner information.
                </AlertDescription>
              </Alert>
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button 
            onClick={handleConfirm}
            disabled={selectedCustomers.length === 0}
          >
            Assign to {selectedCustomers.length} Customer(s)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}