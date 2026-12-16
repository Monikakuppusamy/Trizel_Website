'use client';

import { useState, useTransition } from 'react';
import { Bell, Plus, Trash2 } from 'lucide-react';
import { toast } from '@kit/ui/sonner';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Label } from '@kit/ui/label';
import { Spinner } from '@kit/ui/spinner';
import { Slider } from '@kit/ui/slider';
import { Badge } from '@kit/ui/badge';

interface UsageAlert {
  id: string;
  metric_type: string;
  threshold_percentage: number;
  notified_at: string | null;
}

interface UsageAlertsConfigProps {
  accountId: string;
  initialAlerts?: UsageAlert[];
}

const METRIC_LABELS = {
  invoices_processed: 'Invoices Processed',
  storage_gb: 'Storage Used',
  users_active: 'Active Users',
  rate_cards_active: 'Active Rate Cards',
};

const PRESET_THRESHOLDS = [50, 75, 90, 100];

export function UsageAlertsConfig({ accountId, initialAlerts = [] }: UsageAlertsConfigProps) {
  const [alerts, setAlerts] = useState<UsageAlert[]>(initialAlerts);
  const [newMetric, setNewMetric] = useState<string>('');
  const [newThreshold, setNewThreshold] = useState<number>(75);
  const [isPending, startTransition] = useTransition();

  const availableMetrics = Object.keys(METRIC_LABELS).filter(
    metric => !alerts.some(alert => alert.metric_type === metric)
  );

  const handleAddAlert = () => {
    if (!newMetric) {
      toast.error('Please select a metric');
      return;
    }

    startTransition(async () => {
      try {
        const response = await fetch(`/api/billing/alerts/${accountId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            metric_type: newMetric,
            threshold_percentage: newThreshold,
          }),
        });

        if (!response.ok) throw new Error('Failed to create alert');

        const data = await response.json();
        setAlerts([...alerts, data]);
        setNewMetric('');
        setNewThreshold(75);
        toast.success('Alert created successfully');
      } catch (error) {
        toast.error('Failed to create alert');
      }
    });
  };

  const handleRemoveAlert = (alertId: string) => {
    startTransition(async () => {
      try {
        const response = await fetch(`/api/billing/alerts/${accountId}/${alertId}`, {
          method: 'DELETE',
        });

        if (!response.ok) throw new Error('Failed to delete alert');

        setAlerts(alerts.filter(alert => alert.id !== alertId));
        toast.success('Alert removed successfully');
      } catch (error) {
        toast.error('Failed to remove alert');
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell className="h-5 w-5" />
          Usage Alerts
        </CardTitle>
        <CardDescription>
          Get notified when your usage reaches certain thresholds
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Existing Alerts */}
        <div className="space-y-2">
          {alerts.map((alert) => (
            <div key={alert.id} className="flex items-center justify-between p-3 border rounded-lg">
              <div className="flex items-center gap-4">
                <div>
                  <p className="font-medium">
                    {METRIC_LABELS[alert.metric_type as keyof typeof METRIC_LABELS]}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Alert at {alert.threshold_percentage}% usage
                  </p>
                </div>
                {alert.notified_at && (
                  <Badge variant="secondary" className="text-xs">
                    Notified
                  </Badge>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => handleRemoveAlert(alert.id)}
                disabled={isPending}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>

        {/* Add New Alert */}
        {availableMetrics.length > 0 && (
          <div className="border-t pt-4 space-y-4">
            <h4 className="text-sm font-medium">Add New Alert</h4>
            
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Metric</Label>
                <Select value={newMetric} onValueChange={setNewMetric}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a metric" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableMetrics.map((metric) => (
                      <SelectItem key={metric} value={metric}>
                        {METRIC_LABELS[metric as keyof typeof METRIC_LABELS]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Threshold: {newThreshold}%</Label>
                <div className="flex items-center gap-4">
                  <Slider
                    value={[newThreshold]}
                    onValueChange={([value]) => setNewThreshold(value!)}
                    min={10}
                    max={100}
                    step={5}
                    className="flex-1"
                  />
                  <div className="flex gap-1">
                    {PRESET_THRESHOLDS.map((preset) => (
                      <Button
                        key={preset}
                        variant={newThreshold === preset ? "default" : "outline"}
                        size="sm"
                        onClick={() => setNewThreshold(preset)}
                      >
                        {preset}%
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <Button
              onClick={handleAddAlert}
              disabled={isPending || !newMetric}
              className="w-full sm:w-auto"
            >
              {isPending ? (
                <>
                  <Spinner className="mr-2 h-4 w-4" />
                  Creating...
                </>
              ) : (
                <>
                  <Plus className="mr-2 h-4 w-4" />
                  Add Alert
                </>
              )}
            </Button>
          </div>
        )}

        {availableMetrics.length === 0 && alerts.length > 0 && (
          <p className="text-sm text-muted-foreground text-center py-4">
            All available metrics have alerts configured
          </p>
        )}
      </CardContent>
    </Card>
  );
}