'use client';

import { useEffect, useState } from 'react';
import { Activity, TrendingUp, AlertCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { getSupabaseClient } from '@kit/supabase/client';
import { Database } from '~/lib/database.types';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';

type RealtimeEvent = Database['public']['Views']['usage_realtime_dashboard']['Row'];

export function RealTimeUsageMonitor() {
  const [events, setEvents] = useState<RealtimeEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const supabase = getSupabaseClient();

  const loadEvents = async () => {
    const { data, error } = await supabase
      .from('usage_realtime_dashboard')
      .select('*')
      .order('hour', { ascending: false })
      .limit(100);

    if (error) {
      console.error('Failed to load usage events:', error);
      return;
    }

    setEvents(data || []);
    setIsLoading(false);
  };

  useEffect(() => {
    // Initial load
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Async data fetch on mount
    loadEvents();

    // Set up real-time subscription
    const channel = supabase
      .channel('realtime-usage')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'usage_realtime_events',
        },
        () => {
          // Reload events when new ones are inserted
          loadEvents();
        },
      )
      .subscribe();

    // Refresh every 30 seconds
    const interval = setInterval(loadEvents, 30000);

    return () => {
      channel.unsubscribe();
      clearInterval(interval);
    };
  }, []);

  // Process data for charts
  const chartData = processChartData(events);
  const metricSummary = processMetricSummary(events);

  if (isLoading) {
    return <div>Loading real-time usage data...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Active Accounts
            </CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {metricSummary.activeAccounts}
            </div>
            <p className="text-xs text-muted-foreground">
              In the last 24 hours
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Total Events
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {metricSummary.totalEvents}
            </div>
            <p className="text-xs text-muted-foreground">
              Across all metrics
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Most Active Metric
            </CardTitle>
            <AlertCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {metricSummary.mostActiveMetric}
            </div>
            <p className="text-xs text-muted-foreground">
              {metricSummary.mostActiveCount} events
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <Tabs defaultValue="timeline" className="space-y-4">
        <TabsList>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          <TabsTrigger value="metrics">By Metric</TabsTrigger>
          <TabsTrigger value="accounts">By Account</TabsTrigger>
        </TabsList>

        <TabsContent value="timeline" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Usage Timeline (Last 24 Hours)</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={chartData.timeline}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis 
                    dataKey="hour" 
                    tickFormatter={(value) => new Date(value).toLocaleTimeString([], { hour: '2-digit' })}
                  />
                  <YAxis />
                  <Tooltip 
                    labelFormatter={(value) => new Date(value).toLocaleString()}
                  />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="events"
                    stroke="#8884d8"
                    name="Total Events"
                  />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="metrics" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Events by Metric Type</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={chartData.byMetric}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="metric" />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="count" fill="#8884d8" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="accounts" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Top Active Accounts</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {chartData.topAccounts.map((account) => (
                  <div
                    key={account.account_id}
                    className="flex items-center justify-between"
                  >
                    <div>
                      <p className="font-medium">{account.account_name}</p>
                      <p className="text-sm text-muted-foreground">
                        {account.total_events} events
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {account.metrics.map((metric) => (
                        <Badge key={metric} variant="secondary">
                          {metric}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Real-time Event Stream */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Events</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {events.slice(0, 10).map((event, idx) => (
              <div
                key={`${event.account_id}-${event.hour}-${event.metric_type}-${idx}`}
                className="flex items-center justify-between py-2 border-b last:border-0"
              >
                <div>
                  <p className="font-medium text-sm">{event.account_name}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(event.last_event!).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{event.metric_type}</Badge>
                  <span className="text-sm font-medium">
                    {event.event_count} events
                  </span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function processChartData(events: RealtimeEvent[]) {
  // Timeline data
  const timelineMap = new Map<string, number>();
  events.forEach((event) => {
    const hour = event.hour ?? '';
    timelineMap.set(hour, (timelineMap.get(hour) || 0) + Number(event.event_count));
  });

  const timeline = Array.from(timelineMap.entries())
    .map(([hour, events]) => ({ hour, events }))
    .sort((a, b) => new Date(a.hour).getTime() - new Date(b.hour).getTime());

  // By metric data
  const metricMap = new Map<string, number>();
  events.forEach((event) => {
    const metricType = event.metric_type ?? '';
    metricMap.set(
      metricType,
      (metricMap.get(metricType) || 0) + Number(event.event_count),
    );
  });

  const byMetric = Array.from(metricMap.entries())
    .map(([metric, count]) => ({ metric, count }))
    .sort((a, b) => b.count - a.count);

  // Top accounts
  const accountMap = new Map<string, {
    account_id: string;
    account_name: string;
    total_events: number;
    metrics: Set<string>;
  }>();

  events.forEach((event) => {
    const accountId = event.account_id ?? '';
    const existing = accountMap.get(accountId) || {
      account_id: accountId,
      account_name: event.account_name ?? '',
      total_events: 0,
      metrics: new Set<string>(),
    };

    existing.total_events += Number(event.event_count);
    existing.metrics.add(event.metric_type ?? '');
    accountMap.set(accountId, existing);
  });

  const topAccounts = Array.from(accountMap.values())
    .map((account) => ({
      ...account,
      metrics: Array.from(account.metrics),
    }))
    .sort((a, b) => b.total_events - a.total_events)
    .slice(0, 10);

  return { timeline, byMetric, topAccounts };
}

function processMetricSummary(events: RealtimeEvent[]) {
  const activeAccounts = new Set(events.map((e) => e.account_id ?? '')).size;
  const totalEvents = events.reduce((sum, e) => sum + Number(e.event_count), 0);

  const metricCounts = new Map<string, number>();
  events.forEach((event) => {
    const metricType = event.metric_type ?? '';
    metricCounts.set(
      metricType,
      (metricCounts.get(metricType) || 0) + Number(event.event_count),
    );
  });

  const sortedMetrics = Array.from(metricCounts.entries()).sort(
    (a, b) => b[1] - a[1],
  );

  return {
    activeAccounts,
    totalEvents,
    mostActiveMetric: sortedMetrics[0]?.[0] || 'None',
    mostActiveCount: sortedMetrics[0]?.[1] || 0,
  };
}