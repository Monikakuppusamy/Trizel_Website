'use client';

import { useEffect, useRef, useState } from 'react';
import type L from 'leaflet';

interface GlobalOperationsMapProps {
  className?: string;
}

export function GlobalOperationsMap({ className = "h-[300px]" }: GlobalOperationsMapProps) {
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  useEffect(() => {
    if (!isClient) return;

    let mounted = true;

    // Dynamically import Leaflet only on the client side
    const initMap = async () => {
      const L = (await import('leaflet')).default;
      // @ts-expect-error - CSS import for leaflet
      await import('leaflet/dist/leaflet.css');

      if (!mounted) return;

      // Fix for default markers in Leaflet
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
        iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
        shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
      });

      // Initialize map only once
      if (!mapRef.current) {
        mapRef.current = L.map('global-operations-map', {
          center: [20, 0],
          zoom: 2,
          minZoom: 2,
          maxZoom: 6,
          worldCopyJump: true,
        });

        // Add tile layer with a subtle style
        L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
          attribution: '© OpenStreetMap contributors © CARTO',
          subdomains: 'abcd',
          maxZoom: 20
        }).addTo(mapRef.current);

        // Create markers layer group
        markersRef.current = L.layerGroup().addTo(mapRef.current);
      }

      // Clear existing markers
      if (markersRef.current) {
        markersRef.current.clearLayers();
      }

      // Define regions with their data
      const regions = [
        {
          name: 'Asia Pacific',
          center: [25, 120] as [number, number],
          color: '#3b82f6',
          shipments: 1247,
          growth: 12,
          ports: ['Shanghai', 'Singapore', 'Tokyo', 'Hong Kong']
        },
        {
          name: 'Europe',
          center: [50, 10] as [number, number],
          color: '#10b981',
          shipments: 892,
          growth: 8,
          ports: ['Hamburg', 'Rotterdam', 'Antwerp', 'Felixstowe']
        },
        {
          name: 'Americas',
          center: [30, -100] as [number, number],
          color: '#f59e0b',
          shipments: 1108,
          growth: 15,
          ports: ['Los Angeles', 'New York', 'Miami', 'Houston']
        }
      ];

      // Add region circles
      regions.forEach(region => {
        const circle = L.circle(region.center, {
          color: region.color,
          fillColor: region.color,
          fillOpacity: 0.3,
          radius: 2000000, // 2000km radius
          weight: 2,
        });

        circle.bindPopup(`
          <div class="text-center p-2">
            <h3 class="font-bold text-lg mb-2">${region.name}</h3>
            <div class="space-y-1">
              <div class="flex justify-between">
                <span class="text-sm">Shipments:</span>
                <span class="font-medium">${region.shipments.toLocaleString()}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-sm">Growth:</span>
                <span class="font-medium text-green-600">+${region.growth}%</span>
              </div>
              <div class="mt-2">
                <span class="text-xs text-gray-600">Key Ports:</span>
                <div class="text-xs mt-1">${region.ports.join(', ')}</div>
              </div>
            </div>
          </div>
        `);

        if (markersRef.current) {
          circle.addTo(markersRef.current);
        }
      });

      // Add port markers
      // A fixed reference list of eight world ports. It is NOT this account's
      // operations and must not be captioned as if it were.
      const ports = [
        { name: 'Shanghai', lat: 31.2304, lng: 121.4737, region: 'Asia Pacific', color: '#3b82f6' },
        { name: 'Singapore', lat: 1.3521, lng: 103.8198, region: 'Asia Pacific', color: '#3b82f6' },
        { name: 'Tokyo', lat: 35.6762, lng: 139.6503, region: 'Asia Pacific', color: '#3b82f6' },
        { name: 'Hamburg', lat: 53.5511, lng: 9.9937, region: 'Europe', color: '#10b981' },
        { name: 'Rotterdam', lat: 51.9244, lng: 4.4777, region: 'Europe', color: '#10b981' },
        { name: 'Los Angeles', lat: 34.0522, lng: -118.2437, region: 'Americas', color: '#f59e0b' },
        { name: 'New York', lat: 40.7128, lng: -74.0060, region: 'Americas', color: '#f59e0b' },
        { name: 'Miami', lat: 25.7617, lng: -80.1918, region: 'Americas', color: '#f59e0b' }
      ];

      ports.forEach(port => {
        const portIcon = L.divIcon({
          html: `
            <div class="relative">
              <div class="bg-white w-4 h-4 rounded-full border-2 border-${port.color.replace('#', '')} shadow-lg flex items-center justify-center">
                <div class="w-2 h-2 bg-${port.color.replace('#', '')} rounded-full"></div>
              </div>
            </div>
          `,
          className: 'custom-port-marker',
          iconSize: [16, 16],
          iconAnchor: [8, 8],
        });

        const marker = L.marker([port.lat, port.lng], { icon: portIcon });

        // AT-CRIT-014. This popup used to print an "Active Routes" count and a
        // "Monthly Volume ... TEU" figure straight out of Math.random(), so an
        // operator reading the global map was reading dice. The port name and
        // region are static reference data and are true; the volumes were not
        // measured by anything, so they are gone rather than guessed.
        marker.bindPopup(`
          <div class="text-center p-2">
            <h4 class="font-bold">${port.name}</h4>
            <p class="text-sm text-gray-600">${port.region}</p>
            <p class="mt-2 text-xs text-gray-500">
              Reference port. Per-port volumes are not measured yet.
            </p>
          </div>
        `);

        if (markersRef.current) {
          marker.addTo(markersRef.current);
        }
      });
    };

    initMap();

    return () => {
      mounted = false;
      // Cleanup on unmount
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [isClient]);

  if (!isClient) {
    // Return a placeholder during SSR
    return (
      <div
        id="global-operations-map"
        className={`w-full rounded-lg border bg-muted ${className}`}
        style={{ zIndex: 1 }}
      />
    );
  }

  return (
    <div
      id="global-operations-map"
      className={`w-full rounded-lg border ${className}`}
      style={{ zIndex: 1 }}
    />
  );
}
