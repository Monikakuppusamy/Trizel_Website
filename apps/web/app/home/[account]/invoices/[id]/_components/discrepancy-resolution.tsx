'use client';

import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@kit/ui/dialog';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Textarea } from '@kit/ui/textarea';
import { Badge } from '@kit/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { toast } from '@kit/ui/sonner';
import { 
  AlertTriangle,
  CheckCircle,
  DollarSign,
  Edit,
  Save,
  X,
  Calculator,
  FileText
} from 'lucide-react';

import type { LineItemDiscrepancy } from '../../_lib/types';

interface DiscrepancyResolutionProps {
  isOpen: boolean;
  onClose: () => void;
  invoiceId: string;
  accountId: string;
  discrepancies: LineItemDiscrepancy[];
}

interface ResolutionAction {
  type: 'accept_billed' | 'use_expected' | 'adjust_rate' | 'dispute';
  new_rate?: number;
  reason: string;
  notes?: string;
}

export function DiscrepancyResolution({ 
  isOpen, 
  onClose, 
  invoiceId, 
  accountId,
  discrepancies
}: DiscrepancyResolutionProps) {
  const [selectedItem, setSelectedItem] = useState<string | null>(
    discrepancies.length === 1 && discrepancies[0] ? discrepancies[0].id : null
  );
  const [resolutionType, setResolutionType] = useState<ResolutionAction['type']>('accept_billed');
  const [customRate, setCustomRate] = useState<string>('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [resolvedItems, setResolvedItems] = useState<Set<string>>(new Set());
  const [resolutions, setResolutions] = useState<Array<{itemId: string, resolution: ResolutionAction}>>([]);
  const [isCompleting, setIsCompleting] = useState(false);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  const calculateNewTotal = (quantity: number, rate: number) => {
    return quantity * rate;
  };

  const getResolutionImpact = (item: LineItemDiscrepancy, type: ResolutionAction['type'], newRate?: number) => {
    let finalRate = item.billed_rate;
    let finalTotal = item.billed_total;

    switch (type) {
      case 'accept_billed':
        finalRate = item.billed_rate;
        finalTotal = item.billed_total;
        break;
      case 'use_expected':
        finalRate = item.expected_rate ?? item.billed_rate;
        finalTotal = item.expected_total ?? item.billed_total;
        break;
      case 'adjust_rate':
        if (newRate) {
          finalRate = newRate;
          finalTotal = calculateNewTotal(item.quantity, newRate);
        }
        break;
      case 'dispute':
        // Keep original values for dispute
        finalRate = item.billed_rate;
        finalTotal = item.billed_total;
        break;
    }
    
    const adjustment = finalTotal - item.billed_total;
    
    return {
      finalRate,
      finalTotal,
      adjustment
    };
  };

  const handleResolveItem = (itemId: string) => {
    const item = discrepancies.find(d => d.id === itemId);
    if (!item || !reason.trim()) return;

    const resolution: ResolutionAction = {
      type: resolutionType,
      new_rate: resolutionType === 'adjust_rate' ? parseFloat(customRate) : undefined,
      reason: reason.trim(),
      notes: notes.trim() || undefined
    };

    // Store the resolution for processing

    // Store the resolution for later completion
    setResolutions(prev => [...prev, { itemId, resolution }]);
    setResolvedItems(prev => new Set([...prev, itemId]));
    
    // Show success toast
    toast.success(`Resolved discrepancy for ${item.description}`);
    
    // Reset form
    setSelectedItem(null);
    setResolutionType('accept_billed');
    setCustomRate('');
    setReason('');
    setNotes('');
  };

  const handleCompleteResolution = async () => {
    if (resolvedItems.size !== discrepancies.length) {
      toast.error('Please resolve all discrepancies before completing');
      return;
    }

    setIsCompleting(true);
    
    try {
      // Import the action dynamically to avoid circular dependencies
      const { completeResolutionAction } = await import('../../_lib/server/resolution-actions');
      
      // Process all resolutions
      const result = await completeResolutionAction({
        invoiceId,
        accountId,
        resolutions,
      });
      
      if (result.success) {
        toast.success('All discrepancies have been resolved successfully!');
        
        // Close the modal and refresh the page
        setTimeout(() => {
          onClose();
          window.location.reload();
        }, 1000);
      } else {
        toast.error(result.error || 'Failed to complete resolution');
      }
    } catch (error) {
      console.error('Error completing resolution:', error);
      toast.error('Failed to complete resolution. Please try again.');
    } finally {
      setIsCompleting(false);
    }
  };

  const totalDiscrepancyAmount = discrepancies.reduce((sum, item) => sum + item.discrepancy_amount, 0);
  const unresolvedDiscrepancies = discrepancies.filter(item => !resolvedItems.has(item.id));

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-red-600" />
            Resolve Invoice Discrepancies
          </DialogTitle>
          <DialogDescription>
            Review and resolve {discrepancies.length} discrepancies totaling {formatCurrency(totalDiscrepancyAmount)}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Summary Card */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Resolution Summary</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-4">
                <div className="text-center">
                  <div className="text-2xl font-bold text-red-600">{unresolvedDiscrepancies.length}</div>
                  <div className="text-sm text-muted-foreground">Pending</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-green-600">{resolvedItems.size}</div>
                  <div className="text-sm text-muted-foreground">Resolved</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold">{formatCurrency(totalDiscrepancyAmount)}</div>
                  <div className="text-sm text-muted-foreground">Total Impact</div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Discrepancy Items */}
          <div className="space-y-4">
            {discrepancies.map((item) => {
              const isSelected = selectedItem === item.id;
              const isResolved = resolvedItems.has(item.id);
              
              return (
                <Card key={item.id} className={`${isSelected ? 'ring-2 ring-blue-500' : ''} ${isResolved ? 'opacity-60' : ''}`}>
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle className="text-base">{item.description}</CardTitle>
                        <p className="text-sm text-muted-foreground">Service Code: {item.service_code}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {isResolved ? (
                          <Badge variant="default" className="bg-green-100 text-green-800">
                            <CheckCircle className="h-3 w-3 mr-1" />
                            Resolved
                          </Badge>
                        ) : (
                          <Badge variant="destructive">
                            <AlertTriangle className="h-3 w-3 mr-1" />
                            {formatCurrency(item.discrepancy_amount)} difference
                          </Badge>
                        )}
                      </div>
                    </div>
                  </CardHeader>
                  
                  <CardContent>
                    <div className="grid grid-cols-4 gap-4 mb-4">
                      <div>
                        <Label className="text-xs text-muted-foreground">Quantity</Label>
                        <p className="font-medium">{item.quantity} {item.unit}</p>
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground">Billed Rate</Label>
                        <p className="font-medium text-red-600">{formatCurrency(item.billed_rate)}</p>
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground">Expected Rate</Label>
                        <p className="font-medium text-green-600">
                          {item.expected_rate !== null ? formatCurrency(item.expected_rate) : '-'}
                        </p>
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground">Difference</Label>
                        <p className="font-medium">{formatCurrency(item.discrepancy_amount)}</p>
                      </div>
                    </div>

                    {!isResolved && (
                      <div className="border-t pt-4">
                        {isSelected ? (
                          <div className="space-y-4">
                            {/* Resolution Options */}
                            <div>
                              <Label className="text-sm font-medium">Resolution Action</Label>
                              <div className="grid grid-cols-2 gap-2 mt-2">
                                <label className="flex items-center space-x-2 p-3 border rounded-lg cursor-pointer hover:bg-muted/50">
                                  <input
                                    type="radio"
                                    value="accept_billed"
                                    checked={resolutionType === 'accept_billed'}
                                    onChange={(e) => setResolutionType(e.target.value as ResolutionAction['type'])}
                                  />
                                  <div>
                                    <div className="font-medium text-sm">Accept Billed Rate</div>
                                    <div className="text-xs text-muted-foreground">Use {formatCurrency(item.billed_rate)}</div>
                                  </div>
                                </label>
                                
                                <label className={`flex items-center space-x-2 p-3 border rounded-lg cursor-pointer hover:bg-muted/50 ${item.expected_rate === null ? 'opacity-50' : ''}`}>
                                  <input
                                    type="radio"
                                    value="use_expected"
                                    checked={resolutionType === 'use_expected'}
                                    onChange={(e) => setResolutionType(e.target.value as ResolutionAction['type'])}
                                    disabled={item.expected_rate === null}
                                  />
                                  <div>
                                    <div className="font-medium text-sm">Use Expected Rate</div>
                                    <div className="text-xs text-muted-foreground">
                                      {item.expected_rate !== null ? `Use ${formatCurrency(item.expected_rate)}` : 'Not available'}
                                    </div>
                                  </div>
                                </label>
                                
                                <label className="flex items-center space-x-2 p-3 border rounded-lg cursor-pointer hover:bg-muted/50">
                                  <input
                                    type="radio"
                                    value="adjust_rate"
                                    checked={resolutionType === 'adjust_rate'}
                                    onChange={(e) => setResolutionType(e.target.value as ResolutionAction['type'])}
                                  />
                                  <div>
                                    <div className="font-medium text-sm">Adjust Rate</div>
                                    <div className="text-xs text-muted-foreground">Set custom rate</div>
                                  </div>
                                </label>
                                
                                <label className="flex items-center space-x-2 p-3 border rounded-lg cursor-pointer hover:bg-muted/50">
                                  <input
                                    type="radio"
                                    value="dispute"
                                    checked={resolutionType === 'dispute'}
                                    onChange={(e) => setResolutionType(e.target.value as ResolutionAction['type'])}
                                  />
                                  <div>
                                    <div className="font-medium text-sm">Dispute</div>
                                    <div className="text-xs text-muted-foreground">Flag for review</div>
                                  </div>
                                </label>
                              </div>
                            </div>

                            {/* Custom Rate Input */}
                            {resolutionType === 'adjust_rate' && (
                              <div>
                                <Label htmlFor="customRate">Custom Rate</Label>
                                <Input
                                  id="customRate"
                                  type="number"
                                  step="0.01"
                                  value={customRate}
                                  onChange={(e) => setCustomRate(e.target.value)}
                                  placeholder="Enter new rate"
                                />
                                {customRate && (
                                  <p className="text-sm text-muted-foreground mt-1">
                                    New total: {formatCurrency(calculateNewTotal(item.quantity, parseFloat(customRate) || 0))}
                                  </p>
                                )}
                              </div>
                            )}

                            {/* Resolution Impact */}
                            {resolutionType && (
                              <div className="p-3 bg-muted/50 rounded-lg">
                                <h4 className="font-medium text-sm mb-2">Resolution Impact</h4>
                                {(() => {
                                  const impact = getResolutionImpact(item, resolutionType, parseFloat(customRate) || undefined);
                                  return (
                                    <div className="grid grid-cols-3 gap-4 text-sm">
                                      <div>
                                        <span className="text-muted-foreground">Final Rate:</span>
                                        <p className="font-medium">{formatCurrency(impact.finalRate)}</p>
                                      </div>
                                      <div>
                                        <span className="text-muted-foreground">Final Total:</span>
                                        <p className="font-medium">{formatCurrency(impact.finalTotal)}</p>
                                      </div>
                                      <div>
                                        <span className="text-muted-foreground">Adjustment:</span>
                                        <p className={`font-medium ${impact.adjustment >= 0 ? 'text-red-600' : 'text-green-600'}`}>
                                          {impact.adjustment >= 0 ? '+' : ''}{formatCurrency(impact.adjustment)}
                                        </p>
                                      </div>
                                    </div>
                                  );
                                })()}
                              </div>
                            )}

                            {/* Reason */}
                            <div>
                              <Label htmlFor="reason">Reason for Resolution *</Label>
                              <Textarea
                                id="reason"
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                                placeholder="Explain why this resolution was chosen..."
                                className="min-h-[60px]"
                              />
                            </div>

                            {/* Notes */}
                            <div>
                              <Label htmlFor="notes">Additional Notes (Optional)</Label>
                              <Textarea
                                id="notes"
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="Any additional context or information..."
                                className="min-h-[60px]"
                              />
                            </div>

                            {/* Action Buttons */}
                            <div className="flex gap-2">
                              <Button 
                                onClick={() => handleResolveItem(item.id)}
                                disabled={!reason.trim() || (resolutionType === 'adjust_rate' && !customRate)}
                              >
                                <Save className="h-4 w-4 mr-2" />
                                Resolve Item
                              </Button>
                              <Button 
                                variant="outline" 
                                onClick={() => setSelectedItem(null)}
                              >
                                <X className="h-4 w-4 mr-2" />
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <Button 
                            variant="outline" 
                            onClick={() => setSelectedItem(item.id)}
                            className="w-full"
                          >
                            <Edit className="h-4 w-4 mr-2" />
                            Resolve This Item
                          </Button>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Footer Actions */}
          <div className="flex justify-between items-center pt-4 border-t">
            <div className="text-sm text-muted-foreground">
              {resolvedItems.size} of {discrepancies.length} items resolved
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose} disabled={isCompleting}>
                Close
              </Button>
              {resolvedItems.size === discrepancies.length && (
                <Button 
                  onClick={handleCompleteResolution}
                  disabled={isCompleting}
                  className="bg-green-600 hover:bg-green-700 text-white"
                >
                  <CheckCircle className="h-4 w-4 mr-2" />
                  {isCompleting ? 'Completing...' : 'Complete Resolution'}
                </Button>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
} 