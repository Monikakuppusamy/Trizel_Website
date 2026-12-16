'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { MapPin, Globe, Ship, Plane, Truck, Train } from 'lucide-react';
import dynamic from 'next/dynamic';
import { getPortDisplayName, groupPortsByRegion, UNLOCODE_PORTS } from './unlocode-ports';

// Dynamically import map component to avoid SSR issues
const WorldMap = dynamic(() => import('./world-map-geojson'), {
  ssr: false,
  loading: () => (
    <div className="h-[500px] bg-muted animate-pulse rounded-lg flex items-center justify-center">
      <Globe className="h-12 w-12 text-muted-foreground animate-spin" />
    </div>
  ),
});

interface CoverageMapProps {
  regions: Array<{
    name: string;
    countries: string[];
  }>;
  primaryPorts: string[];
  freightModes: string[];
  onUpdate?: (data: any) => void;
}

// Region definitions with coordinates for map
const REGIONS = {
  'North America': {
    center: [45, -100],
    countries: ['US', 'CA', 'MX'],
    color: '#dc2626', // Red - matching your image
  },
  'South America': {
    center: [-15, -60],
    countries: ['BR', 'AR', 'CL', 'CO', 'PE', 'VE'],
    color: '#dc2626', // Red - matching your image
  },
  'Europe': {
    center: [50, 10],
    countries: ['GB', 'FR', 'DE', 'IT', 'ES', 'NL', 'BE', 'PL'],
    color: '#0ea5e9', // Sky blue - matching your image
  },
  'Asia Pacific': {
    center: [20, 100],
    countries: ['CN', 'JP', 'KR', 'SG', 'AU', 'NZ', 'IN', 'TH', 'MY', 'ID'],
    color: '#0ea5e9', // Sky blue - matching your image
  },
  'Middle East': {
    center: [25, 45],
    countries: ['AE', 'SA', 'QA', 'KW', 'BH', 'OM'],
    color: '#dc2626', // Red
  },
  'Africa': {
    center: [0, 20],
    countries: ['ZA', 'NG', 'EG', 'KE', 'MA', 'ET'],
    color: '#dc2626', // Red
  },
};

// Major port definitions with coordinates
const MAJOR_PORTS = {
  // Asia Pacific
  'Singapore': { lat: 1.3521, lng: 103.8198, region: 'Asia Pacific' },
  'Shanghai': { lat: 31.2304, lng: 121.4737, region: 'Asia Pacific' },
  'Hong Kong': { lat: 22.3193, lng: 114.1694, region: 'Asia Pacific' },
  'Shenzhen': { lat: 22.5431, lng: 114.0579, region: 'Asia Pacific' },
  'Busan': { lat: 35.1796, lng: 129.0756, region: 'Asia Pacific' },
  'Tokyo': { lat: 35.6762, lng: 139.6503, region: 'Asia Pacific' },
  'Sydney': { lat: -33.8688, lng: 151.2093, region: 'Asia Pacific' },
  
  // Europe
  'Rotterdam': { lat: 51.9244, lng: 4.4777, region: 'Europe' },
  'Hamburg': { lat: 53.5511, lng: 9.9937, region: 'Europe' },
  'Antwerp': { lat: 51.2194, lng: 4.4025, region: 'Europe' },
  'London': { lat: 51.5074, lng: -0.1278, region: 'Europe' },
  'Barcelona': { lat: 41.3851, lng: 2.1734, region: 'Europe' },
  
  // North America
  'Los Angeles': { lat: 34.0522, lng: -118.2437, region: 'North America' },
  'Long Beach': { lat: 33.7701, lng: -118.1937, region: 'North America' },
  'New York': { lat: 40.7128, lng: -74.0060, region: 'North America' },
  'Houston': { lat: 29.7604, lng: -95.3698, region: 'North America' },
  'Vancouver': { lat: 49.2827, lng: -123.1207, region: 'North America' },
  
  // Middle East
  'Dubai': { lat: 25.2048, lng: 55.2708, region: 'Middle East' },
  'Jeddah': { lat: 21.4858, lng: 39.1925, region: 'Middle East' },
  
  // South America
  'Santos': { lat: -23.9608, lng: -46.3336, region: 'South America' },
  'Buenos Aires': { lat: -34.6037, lng: -58.3816, region: 'South America' },
};

export function CoverageMap({ regions, primaryPorts, freightModes, onUpdate }: CoverageMapProps) {
  const [selectedRegions, setSelectedRegions] = useState<string[]>(
    regions.length > 0 ? regions.map(r => r.name) : ['North America', 'Europe', 'Asia Pacific'] // Default regions for demo
  );
  const [selectedPorts, setSelectedPorts] = useState<string[]>(
    primaryPorts.length > 0 ? primaryPorts : ['SGSIN', 'NLRTM', 'USLAX'] // Default UNLOCODE ports for demo
  );
  const [mapView, setMapView] = useState<'regions' | 'ports'>('regions');

  const handleRegionToggle = (regionName: string) => {
    const newRegions = selectedRegions.includes(regionName)
      ? selectedRegions.filter(r => r !== regionName)
      : [...selectedRegions, regionName];
    
    setSelectedRegions(newRegions);
    
    if (onUpdate) {
      const regionsData = newRegions.map(name => ({
        name,
        countries: REGIONS[name as keyof typeof REGIONS]?.countries || [],
      }));
      onUpdate({ regions: regionsData });
    }
  };

  const handlePortToggle = (portName: string) => {
    const newPorts = selectedPorts.includes(portName)
      ? selectedPorts.filter(p => p !== portName)
      : [...selectedPorts, portName];
    
    setSelectedPorts(newPorts);
    
    if (onUpdate) {
      onUpdate({ primaryPorts: newPorts });
    }
  };

  const getModeIcon = (mode: string) => {
    switch (mode) {
      case 'air': return <Plane className="h-4 w-4" />;
      case 'sea': return <Ship className="h-4 w-4" />;
      case 'road': return <Truck className="h-4 w-4" />;
      case 'rail': return <Train className="h-4 w-4" />;
      default: return <Globe className="h-4 w-4" />;
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex justify-between items-start">
            <div>
              <CardTitle>Geographic Coverage Map</CardTitle>
              <CardDescription>
                Interactive map showing your operational regions and ports
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant={mapView === 'regions' ? 'default' : 'outline'}
                onClick={() => setMapView('regions')}
              >
                <Globe className="h-4 w-4 mr-1" />
                Regions
              </Button>
              <Button
                size="sm"
                variant={mapView === 'ports' ? 'default' : 'outline'}
                onClick={() => setMapView('ports')}
              >
                <MapPin className="h-4 w-4 mr-1" />
                Ports
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <WorldMap
            selectedRegions={selectedRegions}
            selectedPorts={selectedPorts}
            mapView={mapView}
            onRegionClick={handleRegionToggle}
            onPortClick={handlePortToggle}
            regions={REGIONS}
            ports={MAJOR_PORTS}
            useUnlocode={true}
          />
          
          {/* Transport Modes */}
          <div className="mt-4 flex items-center gap-4">
            <span className="text-sm font-medium">Active Modes:</span>
            <div className="flex gap-2">
              {freightModes.map(mode => (
                <Badge key={mode} variant="secondary" className="gap-1">
                  {getModeIcon(mode)}
                  {mode.charAt(0).toUpperCase() + mode.slice(1)}
                </Badge>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Region Selection Grid */}
      <Card>
        <CardHeader>
          <CardTitle>Quick Selection</CardTitle>
          <CardDescription>
            Click to toggle regions and major ports
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div>
              <h4 className="text-sm font-medium mb-2">Regions</h4>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                {Object.keys(REGIONS).map(region => (
                  <Button
                    key={region}
                    variant={selectedRegions.includes(region) ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => handleRegionToggle(region)}
                    className="justify-start"
                  >
                    <div
                      className="w-3 h-3 rounded-full mr-2"
                      style={{
                        backgroundColor: REGIONS[region as keyof typeof REGIONS].color,
                      }}
                    />
                    {region}
                  </Button>
                ))}
              </div>
            </div>

            <div>
              <h4 className="text-sm font-medium mb-2">Major Ports</h4>
              {(() => {
                const groupedPorts = groupPortsByRegion(Object.keys(UNLOCODE_PORTS));
                return (
                  <div className="space-y-3">
                    {Object.entries(groupedPorts).map(([region, ports]) => (
                      <div key={region}>
                        <h5 className="text-xs font-medium text-muted-foreground mb-1">{region}</h5>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                          {ports.slice(0, 8).map(port => (
                            <Button
                              key={port.code}
                              variant={selectedPorts.includes(port.code) ? 'default' : 'outline'}
                              size="sm"
                              onClick={() => handlePortToggle(port.code)}
                              className="justify-start text-xs"
                              title={`${port.name}, ${port.country} (${port.code})`}
                            >
                              <MapPin className="h-3 w-3 mr-1" />
                              {port.name}
                            </Button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}