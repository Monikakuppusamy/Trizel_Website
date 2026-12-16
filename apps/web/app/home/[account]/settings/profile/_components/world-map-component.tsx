'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface WorldMapComponentProps {
  selectedRegions: string[];
  selectedPorts: string[];
  mapView: 'regions' | 'ports';
  onRegionClick?: (region: string) => void;
  onPortClick?: (port: string) => void;
  regions: any;
  ports: any;
}

// Fix for default markers in Leaflet
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: '/leaflet/marker-icon-2x.png',
  iconUrl: '/leaflet/marker-icon.png',
  shadowUrl: '/leaflet/marker-shadow.png',
});

export default function WorldMapComponent({
  selectedRegions,
  selectedPorts,
  mapView,
  onRegionClick,
  onPortClick,
  regions,
  ports,
}: WorldMapComponentProps) {
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    // Initialize map only once
    if (!mapRef.current) {
      mapRef.current = L.map('coverage-map', {
        center: [20, 0],
        zoom: 2,
        minZoom: 2,
        maxZoom: 6,
        worldCopyJump: true,
      });

      // Add tile layer
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
      }).addTo(mapRef.current);

      // Create markers layer group
      markersRef.current = L.layerGroup().addTo(mapRef.current);
    }

    // Clear existing markers
    if (markersRef.current) {
      markersRef.current.clearLayers();
    }

    // Add region highlights
    if (mapView === 'regions') {
      Object.entries(regions).forEach(([name, region]: [string, any]) => {
        const isSelected = selectedRegions.includes(name);
        
        // Create a circle to represent the region
        const circle = L.circle(region.center as [number, number], {
          color: region.color,
          fillColor: region.color,
          fillOpacity: isSelected ? 0.4 : 0.1,
          radius: 1500000, // 1500km radius
          weight: isSelected ? 3 : 1,
        });

        circle.bindPopup(`
          <div class="text-center">
            <strong>${name}</strong><br/>
            <small>${region.countries.length} countries</small><br/>
            <small class="text-muted-foreground">${isSelected ? 'Active' : 'Click to activate'}</small>
          </div>
        `);

        circle.on('click', () => {
          if (onRegionClick) {
            onRegionClick(name);
          }
        });

        if (markersRef.current) {
          circle.addTo(markersRef.current);
        }
      });
    }

    // Add port markers
    if (mapView === 'ports' || selectedPorts.length > 0) {
      Object.entries(ports).forEach(([name, port]: [string, any]) => {
        const isSelected = selectedPorts.includes(name);
        
        if (mapView === 'ports' || isSelected) {
          // Custom icon for ports
          const portIcon = L.divIcon({
            html: `
              <div class="relative">
                <div class="${isSelected ? 'bg-primary' : 'bg-gray-500'} 
                            w-3 h-3 rounded-full border-2 border-white shadow-lg">
                </div>
              </div>
            `,
            className: 'custom-port-marker',
            iconSize: [12, 12],
            iconAnchor: [6, 6],
          });

          const marker = L.marker([port.lat, port.lng], { icon: portIcon });
          
          marker.bindPopup(`
            <div class="text-center">
              <strong>${name}</strong><br/>
              <small>${port.region}</small><br/>
              <small class="text-muted-foreground">${isSelected ? 'Active port' : 'Click to activate'}</small>
            </div>
          `);

          marker.on('click', () => {
            if (onPortClick) {
              onPortClick(name);
            }
          });

          if (markersRef.current) {
            marker.addTo(markersRef.current);
          }
        }
      });
    }

    return () => {
      // Cleanup on unmount
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [selectedRegions, selectedPorts, mapView]);

  return (
    <div 
      id="coverage-map" 
      className="h-[400px] w-full rounded-lg border"
      style={{ zIndex: 1 }}
    />
  );
}