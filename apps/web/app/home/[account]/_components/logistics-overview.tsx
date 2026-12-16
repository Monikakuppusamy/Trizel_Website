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
  Activity,
  AlertTriangle,
  CheckCircle,
  Globe,
  Zap
} from 'lucide-react';

interface LogisticsOverviewProps {
  accountSlug: string;
}

export function LogisticsOverview({ accountSlug }: LogisticsOverviewProps) {
  return (
    <div className="space-y-6">
      {/* Key Performance Indicators */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card className="border-l-4 border-l-blue-500">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Shipments</CardTitle>
            <Package className="h-4 w-4 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">3,247</div>
            <p className="text-xs text-muted-foreground">
              <span className="text-green-600 flex items-center">
                <TrendingUp className="h-3 w-3 mr-1" />
                +18.3% from last month
              </span>
            </p>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-green-500">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Revenue</CardTitle>
            <DollarSign className="h-4 w-4 text-green-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">$247,890</div>
            <p className="text-xs text-muted-foreground">
              <span className="text-green-600 flex items-center">
                <TrendingUp className="h-3 w-3 mr-1" />
                +12.7% from last month
              </span>
            </p>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-orange-500">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Routes</CardTitle>
            <MapPin className="h-4 w-4 text-orange-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">52</div>
            <p className="text-xs text-muted-foreground">
              <span className="text-blue-600 flex items-center">
                <Activity className="h-3 w-3 mr-1" />
                5 new routes this week
              </span>
            </p>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-purple-500">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">On-Time Delivery</CardTitle>
            <Clock className="h-4 w-4 text-purple-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">96.8%</div>
            <p className="text-xs text-muted-foreground">
              <span className="text-green-600 flex items-center">
                <TrendingUp className="h-3 w-3 mr-1" />
                +3.2% from last month
              </span>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Revenue Trend Chart */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center">
              <BarChart3 className="h-5 w-5 mr-2" />
              Revenue & Shipment Trends
            </CardTitle>
            <CardDescription>Monthly performance over the last 6 months</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[300px] flex items-end justify-between space-x-2">
              {[
                { month: 'Jul', revenue: 45, shipments: 65 },
                { month: 'Aug', revenue: 52, shipments: 78 },
                { month: 'Sep', revenue: 58, shipments: 82 },
                { month: 'Oct', revenue: 48, shipments: 75 },
                { month: 'Nov', revenue: 65, shipments: 88 },
                { month: 'Dec', revenue: 72, shipments: 95 }
              ].map((item) => (
                <div key={item.month} className="flex flex-col items-center space-y-2 flex-1">
                  <div className="flex flex-col items-center space-y-1 w-full">
                    <div 
                      className="w-full bg-green-500 rounded-t"
                      style={{ height: `${item.revenue}%` }}
                    />
                    <div 
                      className="w-full bg-blue-500 rounded-b"
                      style={{ height: `${item.shipments}%` }}
                    />
                  </div>
                  <span className="text-xs text-muted-foreground">{item.month}</span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-center space-x-6 mt-4">
              <div className="flex items-center space-x-2">
                <div className="w-3 h-3 bg-green-500 rounded"></div>
                <span className="text-sm text-muted-foreground">Revenue</span>
              </div>
              <div className="flex items-center space-x-2">
                <div className="w-3 h-3 bg-blue-500 rounded"></div>
                <span className="text-sm text-muted-foreground">Shipments</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Global Operations */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <Globe className="h-5 w-5 mr-2" />
              Global Operations
            </CardTitle>
            <CardDescription>Active operations worldwide</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {[
                { region: 'Asia Pacific', shipments: 1247, growth: '+15%', color: 'bg-blue-500' },
                { region: 'North America', shipments: 892, growth: '+8%', color: 'bg-green-500' },
                { region: 'Europe', shipments: 654, growth: '+12%', color: 'bg-purple-500' },
                { region: 'South America', shipments: 298, growth: '+22%', color: 'bg-orange-500' },
                { region: 'Africa', shipments: 156, growth: '+5%', color: 'bg-red-500' }
              ].map((region) => (
                <div key={region.region} className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-medium">{region.region}</span>
                    <div className="flex items-center space-x-2">
                      <span className="text-sm text-muted-foreground">{region.shipments}</span>
                      <Badge variant="secondary" className="text-xs">{region.growth}</Badge>
                    </div>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div 
                      className={`h-2 rounded-full ${region.color}`}
                      style={{ width: `${(region.shipments / 1247) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Transportation Modes & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Transportation Modes */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <PieChart className="h-5 w-5 mr-2" />
              Transportation Modes
            </CardTitle>
            <CardDescription>Distribution by transportation type</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {[
                { mode: 'Ocean Freight', percentage: 48, value: '1,558', icon: Ship, color: 'bg-blue-500' },
                { mode: 'Air Freight', percentage: 28, value: '909', icon: Plane, color: 'bg-green-500' },
                { mode: 'Road Transport', percentage: 18, value: '584', icon: Truck, color: 'bg-orange-500' },
                { mode: 'Rail', percentage: 6, value: '196', icon: Truck, color: 'bg-purple-500' }
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.mode} className="flex items-center space-x-3">
                    <Icon className="h-4 w-4 text-muted-foreground" />
                    <div className="flex-1">
                      <div className="flex justify-between text-sm">
                        <span>{item.mode}</span>
                        <span className="font-medium">{item.value} ({item.percentage}%)</span>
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

        {/* Live Shipment Tracking */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <Activity className="h-5 w-5 mr-2" />
              Live Shipment Tracking
            </CardTitle>
            <CardDescription>Real-time shipment status updates</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {[
                { id: 'SH-2024-001', from: 'Shanghai', to: 'Los Angeles', status: 'In Transit', progress: 75, eta: 'Dec 15' },
                { id: 'SH-2024-002', from: 'Singapore', to: 'New York', status: 'Customs', progress: 90, eta: 'Dec 12' },
                { id: 'SH-2024-003', from: 'Hamburg', to: 'Miami', status: 'Loading', progress: 25, eta: 'Dec 18' },
                { id: 'SH-2024-004', from: 'Tokyo', to: 'Chicago', status: 'In Transit', progress: 60, eta: 'Dec 14' },
                { id: 'SH-2024-005', from: 'Rotterdam', to: 'Houston', status: 'Delivered', progress: 100, eta: 'Delivered' }
              ].map((shipment) => (
                <div key={shipment.id} className="p-3 border rounded-lg">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center space-x-2">
                      <div className={`w-2 h-2 rounded-full ${
                        shipment.status === 'Delivered' ? 'bg-green-500' :
                        shipment.status === 'In Transit' ? 'bg-blue-500' :
                        shipment.status === 'Customs' ? 'bg-yellow-500' : 'bg-orange-500'
                      }`} />
                      <span className="text-sm font-medium">{shipment.id}</span>
                    </div>
                    <Badge variant={
                      shipment.status === 'Delivered' ? 'default' : 
                      shipment.status === 'In Transit' ? 'secondary' : 'outline'
                    }>
                      {shipment.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mb-2">
                    {shipment.from} → {shipment.to}
                  </p>
                  <div className="w-full bg-gray-200 rounded-full h-1.5">
                    <div 
                      className={`h-1.5 rounded-full ${
                        shipment.status === 'Delivered' ? 'bg-green-500' :
                        shipment.status === 'In Transit' ? 'bg-blue-500' :
                        shipment.status === 'Customs' ? 'bg-yellow-500' : 'bg-orange-500'
                      }`}
                      style={{ width: `${shipment.progress}%` }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">ETA: {shipment.eta}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Performance Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center">
              <Zap className="h-5 w-5 mr-2 text-yellow-500" />
              Cost Optimization
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-center">
              <div className="text-3xl font-bold text-green-600 mb-2">$18,450</div>
              <p className="text-sm text-muted-foreground">Saved this month</p>
              <div className="mt-4 w-full bg-gray-200 rounded-full h-2">
                <div className="bg-green-500 h-2 rounded-full" style={{ width: '85%' }} />
              </div>
              <p className="text-xs text-muted-foreground mt-2">85% of target achieved</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center">
              <Users className="h-5 w-5 mr-2 text-blue-500" />
              Customer Satisfaction
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-center">
              <div className="text-3xl font-bold text-blue-600 mb-2">4.9/5</div>
              <p className="text-sm text-muted-foreground">Average rating</p>
              <div className="mt-4 flex justify-center">
                {[1, 2, 3, 4, 5].map((star) => (
                  <div key={star} className="w-4 h-4 bg-yellow-400 rounded-full mx-1" />
                ))}
              </div>
              <p className="text-xs text-muted-foreground mt-2">Based on 342 reviews</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center">
              <CheckCircle className="h-5 w-5 mr-2 text-green-500" />
              Carbon Footprint
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-center">
              <div className="text-3xl font-bold text-green-600 mb-2">-22%</div>
              <p className="text-sm text-muted-foreground">Reduction this quarter</p>
              <div className="mt-4 w-full bg-gray-200 rounded-full h-2">
                <div className="bg-green-500 h-2 rounded-full" style={{ width: '78%' }} />
              </div>
              <p className="text-xs text-muted-foreground mt-2">3,240 tons CO₂ saved</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center">
              <AlertTriangle className="h-5 w-5 mr-2 text-orange-500" />
              Risk Management
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-center">
              <div className="text-3xl font-bold text-orange-600 mb-2">Low</div>
              <p className="text-sm text-muted-foreground">Overall risk level</p>
              <div className="mt-4 w-full bg-gray-200 rounded-full h-2">
                <div className="bg-green-500 h-2 rounded-full" style={{ width: '25%' }} />
              </div>
              <p className="text-xs text-muted-foreground mt-2">3 alerts this week</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
