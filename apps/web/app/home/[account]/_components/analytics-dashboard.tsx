'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { 
  TrendingUp, 
  TrendingDown, 
  Package, 
  Truck, 
  Ship, 
  Plane,
  MapPin,
  Clock,
  DollarSign,
  Users,
  BarChart3,
  PieChart,
  Activity
} from 'lucide-react';

interface AnalyticsDashboardProps {
  accountSlug: string;
}

export function AnalyticsDashboard({ accountSlug }: AnalyticsDashboardProps) {
  return (
    <div className="space-y-6">
      {/* Header Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Shipments</CardTitle>
            <Package className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">2,847</div>
            <p className="text-xs text-muted-foreground">
              <span className="text-green-600 flex items-center">
                <TrendingUp className="h-3 w-3 mr-1" />
                +12.5% from last month
              </span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Revenue</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">$184,320</div>
            <p className="text-xs text-muted-foreground">
              <span className="text-green-600 flex items-center">
                <TrendingUp className="h-3 w-3 mr-1" />
                +8.2% from last month
              </span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Routes</CardTitle>
            <MapPin className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">47</div>
            <p className="text-xs text-muted-foreground">
              <span className="text-blue-600 flex items-center">
                <Activity className="h-3 w-3 mr-1" />
                3 new routes this week
              </span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">On-Time Delivery</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">94.2%</div>
            <p className="text-xs text-muted-foreground">
              <span className="text-green-600 flex items-center">
                <TrendingUp className="h-3 w-3 mr-1" />
                +2.1% from last month
              </span>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Shipment Volume Chart */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <BarChart3 className="h-5 w-5 mr-2" />
              Shipment Volume Trends
            </CardTitle>
            <CardDescription>Monthly shipment volume over the last 6 months</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[300px] flex items-end justify-between space-x-2">
              {[
                { month: 'Jul', value: 65, color: 'bg-blue-500' },
                { month: 'Aug', value: 78, color: 'bg-blue-500' },
                { month: 'Sep', value: 82, color: 'bg-blue-500' },
                { month: 'Oct', value: 75, color: 'bg-blue-500' },
                { month: 'Nov', value: 88, color: 'bg-blue-500' },
                { month: 'Dec', value: 95, color: 'bg-blue-500' }
              ].map((item) => (
                <div key={item.month} className="flex flex-col items-center space-y-2">
                  <div 
                    className={`w-8 ${item.color} rounded-t`}
                    style={{ height: `${item.value}%` }}
                  />
                  <span className="text-xs text-muted-foreground">{item.month}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Transportation Mode Distribution */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <PieChart className="h-5 w-5 mr-2" />
              Transportation Modes
            </CardTitle>
            <CardDescription>Distribution of shipments by transportation mode</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {[
                { mode: 'Ocean Freight', percentage: 45, color: 'bg-blue-500', icon: Ship },
                { mode: 'Air Freight', percentage: 25, color: 'bg-green-500', icon: Plane },
                { mode: 'Road Transport', percentage: 20, color: 'bg-orange-500', icon: Truck },
                { mode: 'Rail', percentage: 10, color: 'bg-purple-500', icon: Truck }
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.mode} className="flex items-center space-x-3">
                    <Icon className="h-4 w-4 text-muted-foreground" />
                    <div className="flex-1">
                      <div className="flex justify-between text-sm">
                        <span>{item.mode}</span>
                        <span>{item.percentage}%</span>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-2 mt-1">
                        <div 
                          className={`h-2 rounded-full ${item.color}`}
                          style={{ width: `${item.percentage}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity and Top Routes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Shipments */}
        <Card>
          <CardHeader>
            <CardTitle>Recent Shipments</CardTitle>
            <CardDescription>Latest shipment activities</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {[
                { id: 'SH-2024-001', from: 'Shanghai', to: 'Los Angeles', status: 'In Transit', mode: 'Ocean', eta: 'Dec 15' },
                { id: 'SH-2024-002', from: 'Singapore', to: 'New York', status: 'Delivered', mode: 'Air', eta: 'Delivered' },
                { id: 'SH-2024-003', from: 'Hamburg', to: 'Miami', status: 'Customs', mode: 'Ocean', eta: 'Dec 18' },
                { id: 'SH-2024-004', from: 'Tokyo', to: 'Chicago', status: 'In Transit', mode: 'Air', eta: 'Dec 12' },
                { id: 'SH-2024-005', from: 'Rotterdam', to: 'Houston', status: 'Loading', mode: 'Ocean', eta: 'Dec 20' }
              ].map((shipment) => (
                <div key={shipment.id} className="flex items-center justify-between p-3 border rounded-lg">
                  <div className="flex items-center space-x-3">
                    <div className="w-2 h-2 bg-blue-500 rounded-full" />
                    <div>
                      <p className="text-sm font-medium">{shipment.id}</p>
                      <p className="text-xs text-muted-foreground">
                        {shipment.from} → {shipment.to}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <Badge variant={shipment.status === 'Delivered' ? 'default' : 'secondary'}>
                      {shipment.status}
                    </Badge>
                    <p className="text-xs text-muted-foreground mt-1">{shipment.eta}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Top Performing Routes */}
        <Card>
          <CardHeader>
            <CardTitle>Top Performing Routes</CardTitle>
            <CardDescription>Most profitable shipping routes</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {[
                { route: 'Shanghai → Los Angeles', shipments: 156, revenue: '$45,230', growth: '+15%' },
                { route: 'Singapore → New York', shipments: 134, revenue: '$38,920', growth: '+12%' },
                { route: 'Hamburg → Miami', shipments: 98, revenue: '$28,450', growth: '+8%' },
                { route: 'Tokyo → Chicago', shipments: 87, revenue: '$25,680', growth: '+22%' },
                { route: 'Rotterdam → Houston', shipments: 76, revenue: '$22,340', growth: '+5%' }
              ].map((route, index) => (
                <div key={route.route} className="flex items-center justify-between p-3 border rounded-lg">
                  <div className="flex items-center space-x-3">
                    <div className="w-6 h-6 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center text-xs font-bold">
                      {index + 1}
                    </div>
                    <div>
                      <p className="text-sm font-medium">{route.route}</p>
                      <p className="text-xs text-muted-foreground">{route.shipments} shipments</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium">{route.revenue}</p>
                    <p className="text-xs text-green-600">{route.growth}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Performance Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Cost Optimization</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-center">
              <div className="text-3xl font-bold text-green-600 mb-2">$12,450</div>
              <p className="text-sm text-muted-foreground">Saved this month</p>
              <div className="mt-4 w-full bg-gray-200 rounded-full h-2">
                <div className="bg-green-500 h-2 rounded-full" style={{ width: '78%' }} />
              </div>
              <p className="text-xs text-muted-foreground mt-2">78% of target achieved</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Customer Satisfaction</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-center">
              <div className="text-3xl font-bold text-blue-600 mb-2">4.8/5</div>
              <p className="text-sm text-muted-foreground">Average rating</p>
              <div className="mt-4 flex justify-center">
                {[1, 2, 3, 4, 5].map((star) => (
                  <div key={star} className="w-4 h-4 bg-yellow-400 rounded-full mx-1" />
                ))}
              </div>
              <p className="text-xs text-muted-foreground mt-2">Based on 234 reviews</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Carbon Footprint</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-center">
              <div className="text-3xl font-bold text-green-600 mb-2">-15%</div>
              <p className="text-sm text-muted-foreground">Reduction this quarter</p>
              <div className="mt-4 w-full bg-gray-200 rounded-full h-2">
                <div className="bg-green-500 h-2 rounded-full" style={{ width: '65%' }} />
              </div>
              <p className="text-xs text-muted-foreground mt-2">2,340 tons CO₂ saved</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
