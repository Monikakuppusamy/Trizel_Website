'use client';

import { useState } from 'react';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Pencil, Trash2, Search } from 'lucide-react';

import { EditLocationDialog } from './edit-location-dialog';
import { DeleteLocationDialog } from './delete-location-dialog';

interface Location {
  id: string;
  location_code: string;
  description: string;
  location_type: string;
  city_name: string;
  state_province: string | null;
  country: {
    id: string;
    country_code: string;
    country_name: string;
  };
  latitude: number | null;
  longitude: number | null;
  is_active: boolean;
}

interface LocationsTableProps {
  locations: Location[];
  countries: Array<{ id: string; country_code: string; country_name: string }>;
}

const locationTypeLabels: Record<string, string> = {
  PORT: 'Port',
  AIRPORT: 'Airport',
  RAIL: 'Rail Terminal',
  CITY: 'City',
  BORDER: 'Border Crossing',
  DEPOT: 'Container Depot',
  WAREHOUSE: 'Warehouse',
  FACTORY: 'Factory',
};

export function LocationsTable({ locations, countries }: LocationsTableProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [editingLocation, setEditingLocation] = useState<Location | null>(null);
  const [deletingLocation, setDeletingLocation] = useState<Location | null>(null);

  // Filter locations based on search and filters
  const filteredLocations = locations.filter((location) => {
    const matchesSearch = 
      location.location_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
      location.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
      location.city_name.toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesType = typeFilter === 'all' || location.location_type === typeFilter;
    const matchesCountry = countryFilter === 'all' || location.country.country_code === countryFilter;
    
    return matchesSearch && matchesType && matchesCountry;
  });

  // Get unique location types for filter
  const locationTypes = Array.from(new Set(locations.map(l => l.location_type)));
  
  // Get unique countries for filter
  const locationCountries = Array.from(
    new Set(locations.map(l => l.country.country_code))
  ).sort();

  return (
    <>
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by code, description, or city..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9"
            />
          </div>
          
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Filter by type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              {locationTypes.map((type) => (
                <SelectItem key={type} value={type}>
                  {locationTypeLabels[type] || type}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          
          <Select value={countryFilter} onValueChange={setCountryFilter}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Filter by country" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Countries</SelectItem>
              {locationCountries.map((code) => (
                <SelectItem key={code} value={code}>
                  {code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Location Code</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>City</TableHead>
                <TableHead>Country</TableHead>
                <TableHead>Coordinates</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredLocations.map((location) => (
                <TableRow key={location.id}>
                  <TableCell className="font-medium">
                    {location.location_code}
                  </TableCell>
                  <TableCell>{location.description}</TableCell>
                  <TableCell>
                    <Badge variant="secondary">
                      {locationTypeLabels[location.location_type] || location.location_type}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {location.city_name}
                    {location.state_province && (
                      <span className="text-muted-foreground">
                        , {location.state_province}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className="font-medium">{location.country.country_code}</span>
                    <span className="text-muted-foreground text-sm block">
                      {location.country.country_name}
                    </span>
                  </TableCell>
                  <TableCell>
                    {location.latitude && location.longitude ? (
                      <span className="text-sm text-muted-foreground">
                        {location.latitude.toFixed(4)}, {location.longitude.toFixed(4)}
                      </span>
                    ) : (
                      <span className="text-sm text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={location.is_active ? 'success' : 'secondary'}>
                      {location.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setEditingLocation(location)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeletingLocation(location)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {filteredLocations.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8">
                    <p className="text-muted-foreground">
                      {searchTerm || typeFilter !== 'all' || countryFilter !== 'all'
                        ? 'No locations found matching your filters.'
                        : 'No locations found.'}
                    </p>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        
        <div className="text-sm text-muted-foreground">
          Showing {filteredLocations.length} of {locations.length} locations
        </div>
      </div>

      {editingLocation && (
        <EditLocationDialog
          location={editingLocation}
          countries={countries}
          onClose={() => setEditingLocation(null)}
        />
      )}

      {deletingLocation && (
        <DeleteLocationDialog
          location={deletingLocation}
          onClose={() => setDeletingLocation(null)}
        />
      )}
    </>
  );
}