'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { getPortFromUnlocode, UNLOCODE_PORTS } from './unlocode-ports';

interface WorldMapGeoJsonProps {
  selectedRegions: string[];
  selectedPorts: string[];
  mapView: 'regions' | 'ports';
  onRegionClick?: (region: string) => void;
  onPortClick?: (port: string) => void;
  regions: any;
  ports: any;
  useUnlocode?: boolean; // Flag to indicate if ports are in UNLOCODE format
}

// Fix for default markers in Leaflet
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: '/leaflet/marker-icon-2x.png',
  iconUrl: '/leaflet/marker-icon.png',
  shadowUrl: '/leaflet/marker-shadow.png',
});

// Country to region mapping using ISO-3166-1-Alpha-3 codes
const COUNTRY_REGIONS: Record<string, string> = {
  // North America
  'USA': 'North America',
  'CAN': 'North America',
  'MEX': 'North America',
  'GTM': 'North America', // Guatemala
  'BLZ': 'North America', // Belize
  'SLV': 'North America', // El Salvador
  'HND': 'North America', // Honduras
  'NIC': 'North America', // Nicaragua
  'CRI': 'North America', // Costa Rica
  'PAN': 'North America', // Panama
  
  // South America
  'BRA': 'South America',
  'ARG': 'South America',
  'CHL': 'South America',
  'COL': 'South America',
  'PER': 'South America',
  'VEN': 'South America',
  'ECU': 'South America',
  'BOL': 'South America',
  'PRY': 'South America',
  'URY': 'South America',
  'GUY': 'South America',
  'SUR': 'South America',
  'GUF': 'South America',
  
  // Europe
  'GBR': 'Europe',
  'FRA': 'Europe',
  'DEU': 'Europe',
  'ITA': 'Europe',
  'ESP': 'Europe',
  'NLD': 'Europe',
  'BEL': 'Europe',
  'POL': 'Europe',
  'PRT': 'Europe',
  'CHE': 'Europe',
  'AUT': 'Europe',
  'SWE': 'Europe',
  'NOR': 'Europe',
  'DNK': 'Europe',
  'FIN': 'Europe',
  'IRL': 'Europe',
  'CZE': 'Europe',
  'HUN': 'Europe',
  'ROU': 'Europe',
  'BGR': 'Europe',
  'GRC': 'Europe',
  'HRV': 'Europe',
  'SVN': 'Europe',
  'SVK': 'Europe',
  'LTU': 'Europe',
  'LVA': 'Europe',
  'EST': 'Europe',
  'LUX': 'Europe',
  'MLT': 'Europe',
  'CYP': 'Europe',
  
  // Asia Pacific
  'CHN': 'Asia Pacific',
  'JPN': 'Asia Pacific',
  'KOR': 'Asia Pacific',
  'SGP': 'Asia Pacific',
  'AUS': 'Asia Pacific',
  'NZL': 'Asia Pacific',
  'IND': 'Asia Pacific',
  'THA': 'Asia Pacific',
  'MYS': 'Asia Pacific',
  'IDN': 'Asia Pacific',
  'PHL': 'Asia Pacific',
  'VNM': 'Asia Pacific',
  'TWN': 'Asia Pacific',
  'HKG': 'Asia Pacific',
  'MAC': 'Asia Pacific',
  'KHM': 'Asia Pacific',
  'LAO': 'Asia Pacific',
  'MMR': 'Asia Pacific',
  'BGD': 'Asia Pacific',
  'LKA': 'Asia Pacific',
  'PAK': 'Asia Pacific',
  'NPL': 'Asia Pacific',
  'BTN': 'Asia Pacific',
  
  // Middle East
  'ARE': 'Middle East',
  'SAU': 'Middle East',
  'QAT': 'Middle East',
  'KWT': 'Middle East',
  'BHR': 'Middle East',
  'OMN': 'Middle East',
  'JOR': 'Middle East',
  'LBN': 'Middle East',
  'ISR': 'Middle East',
  'YEM': 'Middle East',
  'IRQ': 'Middle East',
  'IRN': 'Middle East',
  'SYR': 'Middle East',
  
  // Africa
  'ZAF': 'Africa',
  'NGA': 'Africa',
  'EGY': 'Africa',
  'KEN': 'Africa',
  'MAR': 'Africa',
  'ETH': 'Africa',
  'GHA': 'Africa',
  'TZA': 'Africa',
  'UGA': 'Africa',
  'MOZ': 'Africa',
  'MDG': 'Africa',
  'AGO': 'Africa',
  'CMR': 'Africa',
  'CIV': 'Africa',
  'NER': 'Africa',
  'BFA': 'Africa',
  'MLI': 'Africa',
  'MWI': 'Africa',
  'ZMB': 'Africa',
  'SEN': 'Africa',
  'ZWE': 'Africa',
  'GIN': 'Africa',
  'RWA': 'Africa',
  'BEN': 'Africa',
  'BDI': 'Africa',
  'TUN': 'Africa',
  'TGO': 'Africa',
  'LBY': 'Africa',
  'DZA': 'Africa',
  'SDN': 'Africa',
  'COD': 'Africa',
  'NAM': 'Africa',
  'BWA': 'Africa',
};

export default function WorldMapGeoJson({
  selectedRegions,
  selectedPorts,
  mapView,
  onRegionClick,
  onPortClick,
  regions,
  ports,
  useUnlocode = false,
}: WorldMapGeoJsonProps) {
  const mapRef = useRef<L.Map | null>(null);
  const geoJsonLayerRef = useRef<L.GeoJSON | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);
  const [countriesData, setCountriesData] = useState<any>(null);

  // Load GeoJSON data
  useEffect(() => {
    // Try to load from local file first (faster and more reliable)
    fetch('/countries.geojson')
      .then(res => res.json())
      .then(data => {
        setCountriesData(data);
      })
      .catch(err => {
        console.error('Failed to load local GeoJSON, trying remote:', err);
        // Fallback to remote URL
        fetch('https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson')
          .then(res => res.json())
          .then(data => {
            setCountriesData(data);
          })
          .catch(err => {
            console.error('Failed to load countries GeoJSON:', err);
          });
      });
  }, []);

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

      // Add tile layer with a subtle style
      L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
        attribution: '© OpenStreetMap contributors © CARTO',
        subdomains: 'abcd',
        maxZoom: 20
      }).addTo(mapRef.current);

      // Create markers layer group
      markersRef.current = L.layerGroup().addTo(mapRef.current);
    }

    // Clear existing layers
    if (geoJsonLayerRef.current) {
      mapRef.current?.removeLayer(geoJsonLayerRef.current);
    }
    if (markersRef.current) {
      markersRef.current.clearLayers();
    }

    // Add country boundaries
    if (countriesData && mapRef.current) {
      const getCountryStyle = (feature: any) => {
        const countryCode = feature.properties['ISO3166-1-Alpha-3'];
        const region = COUNTRY_REGIONS[countryCode];
        const isSelected = region && selectedRegions.includes(region);
        const regionColor = region ? regions[region]?.color : '#94a3b8';

        return {
          fillColor: isSelected ? regionColor : '#e2e8f0',
          weight: isSelected ? 1.5 : 0.5,
          opacity: 1,
          color: isSelected ? '#ffffff' : '#cbd5e1',
          fillOpacity: isSelected ? 0.85 : 0.2,
          dashArray: '',
        };
      };

      geoJsonLayerRef.current = L.geoJSON(countriesData, {
        style: getCountryStyle,
        onEachFeature: (feature, layer) => {
          const countryCode = feature.properties['ISO3166-1-Alpha-3'];
          const countryName = feature.properties.name;
          const region = COUNTRY_REGIONS[countryCode];
          
          if (region) {
            const isSelected = selectedRegions.includes(region);
            
            layer.bindPopup(`
              <div class="text-center p-2">
                <strong>${countryName}</strong><br/>
                <small class="text-muted-foreground">${region}</small><br/>
                <small class="text-muted-foreground">${isSelected ? 'Active' : 'Click to select region'}</small>
              </div>
            `);

            layer.on('click', () => {
              if (onRegionClick) {
                onRegionClick(region);
              }
            });

            // Add hover effect
            layer.on('mouseover', function() {
              (layer as any).setStyle({
                fillOpacity: isSelected ? 0.95 : 0.4,
                weight: 2,
                color: isSelected ? '#ffffff' : '#94a3b8',
              });
            });

            layer.on('mouseout', function() {
              (layer as any).setStyle(getCountryStyle(feature));
            });
          }
        },
      }).addTo(mapRef.current);
    }

    // Add port markers
    if (mapView === 'ports' || selectedPorts.length > 0) {
      // Handle UNLOCODE format
      if (useUnlocode) {
        // Show all UNLOCODE ports when in ports view, or just selected ones
        const portsToShow = mapView === 'ports' 
          ? Object.keys(UNLOCODE_PORTS) 
          : selectedPorts;
          
        portsToShow.forEach((unlocode) => {
          const portInfo = getPortFromUnlocode(unlocode);
          if (!portInfo) return;
          
          const isSelected = selectedPorts.includes(unlocode);
          
          if (mapView === 'ports' || isSelected) {
            // Custom icon for ports with enhanced visibility
            const portIcon = L.divIcon({
              html: `
                <div class="relative">
                  <div class="${isSelected ? 'bg-blue-600' : 'bg-gray-500'} 
                              w-3 h-3 rounded-full border-2 border-white shadow-lg 
                              ${isSelected ? 'animate-pulse' : ''}">
                    <div class="absolute inset-0 rounded-full bg-current opacity-30 
                                ${isSelected ? 'animate-ping' : ''}"></div>
                  </div>
                  ${mapView === 'ports' ? `
                    <div class="absolute -bottom-5 left-1/2 transform -translate-x-1/2 
                                bg-white px-1.5 py-0.5 rounded text-xs font-semibold whitespace-nowrap 
                                shadow-md border ${isSelected ? 'border-blue-600 text-blue-600' : 'border-gray-300 text-gray-700'}">
                      ${portInfo.name}
                    </div>
                  ` : ''}
                </div>
              `,
              className: 'custom-port-marker',
              iconSize: [12, 12],
              iconAnchor: [6, 6],
            });

            const marker = L.marker([portInfo.lat, portInfo.lng], { icon: portIcon });
            
            marker.bindPopup(`
              <div class="text-center p-2">
                <strong>${portInfo.name}</strong><br/>
                <small>${portInfo.country}</small><br/>
                <small class="text-xs text-muted-foreground">${unlocode}</small><br/>
                <small class="text-muted-foreground">${isSelected ? 'Active port' : 'Click to activate'}</small>
              </div>
            `);

            marker.on('click', () => {
              if (onPortClick) {
                onPortClick(unlocode);
              }
            });

            if (markersRef.current) {
              marker.addTo(markersRef.current);
            }
          }
        });
      } else {
        // Original port handling for non-UNLOCODE format
        Object.entries(ports).forEach(([name, port]: [string, any]) => {
          const isSelected = selectedPorts.includes(name);
          
          if (mapView === 'ports' || isSelected) {
            // Custom icon for ports with enhanced visibility
            const portIcon = L.divIcon({
              html: `
                <div class="relative">
                  <div class="${isSelected ? 'bg-blue-600' : 'bg-gray-500'} 
                              w-3 h-3 rounded-full border-2 border-white shadow-lg 
                              ${isSelected ? 'animate-pulse' : ''}">
                    <div class="absolute inset-0 rounded-full bg-current opacity-30 
                                ${isSelected ? 'animate-ping' : ''}"></div>
                  </div>
                  ${mapView === 'ports' ? `
                    <div class="absolute -bottom-5 left-1/2 transform -translate-x-1/2 
                                bg-white px-1.5 py-0.5 rounded text-xs font-semibold whitespace-nowrap 
                                shadow-md border ${isSelected ? 'border-blue-600 text-blue-600' : 'border-gray-300 text-gray-700'}">
                      ${name}
                    </div>
                  ` : ''}
                </div>
              `,
              className: 'custom-port-marker',
              iconSize: [12, 12],
              iconAnchor: [6, 6],
            });

            const marker = L.marker([port.lat, port.lng], { icon: portIcon });
            
            marker.bindPopup(`
              <div class="text-center p-2">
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
    }

    return () => {
      // Don't cleanup map on every render, only on unmount
    };
  }, [selectedRegions, selectedPorts, mapView, countriesData]);

  // Cleanup only on component unmount
  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  return (
    <div className="space-y-2">
      <div 
        id="coverage-map" 
        className="h-[500px] w-full rounded-lg border shadow-sm"
        style={{ zIndex: 1 }}
      />
      {!countriesData && (
        <div className="text-sm text-muted-foreground text-center">
          Loading map data...
        </div>
      )}
    </div>
  );
}