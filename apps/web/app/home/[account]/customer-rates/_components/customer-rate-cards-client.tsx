'use client';

import { useState } from 'react';
import Link from 'next/link';
import { 
  Building2, 
  Calendar, 
  FileText, 
  MapPin,
  Package,
  Search,
  Eye
} from 'lucide-react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Input } from '@kit/ui/input';
import { 
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Button } from '@kit/ui/button';
// Remove EmptyState import as it's not being used correctly
import { formatDate } from '~/lib/utils/date-format';

interface RateCard {
  id: string;
  rate_card_id: string;
  rate_card_name: string;
  supplier_code: string | null;
  forwarder_name: string | null;
  effective_from: string;
  effective_to: string;
  base_currency: string;
  approval_status: string;
  is_active: boolean;
  created_at: string;
  vendor_account_id: string | null;
  vendor_name: string | null;
  vendor_relationship: {
    id: string;
    vendor_name: string;
    vendor_code: string;
    vendor_account: {
      id: string;
      name: string;
      email: string | null;
      picture_url: string | null;
    };
  } | null;
  vendor_account: {
    id: string;
    name: string;
    email: string | null;
    picture_url: string | null;
  } | null;
  rate_card_lane_pairs: Array<{
    id: string;
    origin_location_code: string | null;
    port_of_loading_code: string;
    port_of_discharge_code: string;
    delivery_location_code: string | null;
    service_scope: string;
    transit_time_days: number | null;
    container_type_id: string | null;
    effective_from: string;
    effective_to: string;
  }>;
}

interface CustomerRateCardsClientProps {
  rateCards: RateCard[];
  stats: {
    activeCards: number;
    totalVendors: number;
  };
  accountSlug: string;
}

export function CustomerRateCardsClient({ rateCards, stats, accountSlug }: CustomerRateCardsClientProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedVendor, setSelectedVendor] = useState<string>('all');
  
  // Debug logging
  console.log('CustomerRateCardsClient - rateCards:', rateCards);
  rateCards.forEach((card, index) => {
    console.log(`Card ${index} vendor info:`, {
      vendor_relationship: card.vendor_relationship,
      vendor_account: card.vendor_account,
      vendor_account_id: card.vendor_account_id
    });
  });

  // Get unique vendors for filter
  const uniqueVendors = Array.from(
    new Set(rateCards.map(card =>
      card.vendor_relationship?.vendor_account?.name ||
      card.vendor_account?.name
    ).filter((v): v is string => Boolean(v)))
  ).filter(Boolean);

  // Filter rate cards
  const filteredRateCards = rateCards.filter(card => {
    const vendorName = card.vendor_relationship?.vendor_account?.name || 
                      card.vendor_account?.name || '';
    const vendorCode = card.vendor_relationship?.vendor_code || card.supplier_code || '';
    
    const matchesSearch = 
      vendorName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      card.rate_card_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (card.supplier_code || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      vendorCode.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesVendor = selectedVendor === 'all' || vendorName === selectedVendor;

    return matchesSearch && matchesVendor;
  });

  return (
    <div className="space-y-6">
      {/* Statistics Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Rate Cards</CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.activeCards}</div>
            <p className="text-xs text-muted-foreground">Currently approved & active</p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Vendors</CardTitle>
            <Building2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalVendors}</div>
            <p className="text-xs text-muted-foreground">Providing services</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters and Table */}
      <Card>
        <CardHeader>
          <CardTitle>Vendor Rate Cards</CardTitle>
          <CardDescription>
            View vendor rate cards available for customer shipments
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-4 mb-6">
            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search by vendor or rate card name..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            
            <Select value={selectedVendor} onValueChange={setSelectedVendor}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="All Vendors" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Vendors</SelectItem>
                {uniqueVendors.map(vendor => (
                  <SelectItem key={vendor} value={vendor!}>
                    {vendor}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {filteredRateCards.length === 0 ? (
            <div className="text-center py-12">
              <FileText className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">
                No active rate cards found
              </h3>
              <p className="text-sm text-muted-foreground">
                {searchQuery || selectedVendor !== 'all' 
                  ? "No rate cards match your search criteria" 
                  : "No approved rate cards are currently active"}
              </p>
            </div>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Vendor</TableHead>
                    <TableHead>Rate Card</TableHead>
                    <TableHead>Lanes</TableHead>
                    <TableHead>Validity</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Currency</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRateCards.map((card) => (
                    <TableRow key={card.id}>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-medium">
                            {card.vendor_name || 
                             card.vendor_relationship?.vendor_account?.name || 
                             card.vendor_account?.name || 
                             card.forwarder_name ||
                             card.supplier_code ||
                             'Unknown Vendor'}
                          </span>
                          <span className="text-sm text-muted-foreground">
                            {card.vendor_relationship?.vendor_code || card.supplier_code || '-'}
                          </span>
                        </div>
                      </TableCell>
                      
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-medium">{card.rate_card_name}</span>
                          {card.forwarder_name && (
                            <span className="text-sm text-muted-foreground">{card.forwarder_name}</span>
                          )}
                        </div>
                      </TableCell>
                      
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          {card.rate_card_lane_pairs.slice(0, 2).map((lane, idx) => (
                            <div key={idx} className="flex items-center gap-1 text-sm">
                              <MapPin className="h-3 w-3 text-muted-foreground" />
                              <span className="text-muted-foreground">
                                {lane.port_of_loading_code} → {lane.port_of_discharge_code}
                                {lane.transit_time_days && (
                                  <span className="ml-1">({lane.transit_time_days}d)</span>
                                )}
                              </span>
                            </div>
                          ))}
                          {card.rate_card_lane_pairs.length > 2 && (
                            <span className="text-xs text-muted-foreground">
                              +{card.rate_card_lane_pairs.length - 2} more lanes
                            </span>
                          )}
                        </div>
                      </TableCell>
                      
                      <TableCell>
                        <div className="flex flex-col text-sm">
                          <span>{formatDate(card.effective_from)}</span>
                          <span className="text-muted-foreground">
                            to {card.effective_to ? formatDate(card.effective_to) : 'Ongoing'}
                          </span>
                        </div>
                      </TableCell>
                      
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {card.approval_status === 'approved' ? (
                            <Badge variant="default" className="bg-green-50 text-green-700 border-green-300">
                              Approved
                            </Badge>
                          ) : card.approval_status === 'submitted' ? (
                            <Badge variant="outline" className="bg-yellow-50 text-yellow-700 border-yellow-300">
                              Pending Approval
                            </Badge>
                          ) : (
                            <Badge variant="secondary">
                              {card.approval_status}
                            </Badge>
                          )}
                          {card.is_active && (
                            <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-300">
                              Active
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      
                      <TableCell>
                        <Badge variant="outline">{card.base_currency || 'AUD'}</Badge>
                      </TableCell>
                      
                      <TableCell className="text-right">
                        <Link href={`/home/${accountSlug}/rate-cards/${card.id}`}>
                          <Button variant="ghost" size="sm">
                            <Eye className="h-4 w-4 mr-2" />
                            View Details
                          </Button>
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}