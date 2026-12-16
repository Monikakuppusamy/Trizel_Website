'use client';

import { useState } from 'react';

import { Loader2, Unlink } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { toast } from '@kit/ui/sonner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

import type { LinkedShipment } from '../_lib/po-schemas';
import { unlinkShipmentFromPo } from '../_lib/server/po-actions';
import { LinkShipmentDialog } from './link-shipment-dialog';

interface PoLinkedShipmentsProps {
  linkedShipments: LinkedShipment[];
  purchaseOrderId: string;
  accountId: string;
  accountSlug: string;
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-AU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function PoLinkedShipments({
  linkedShipments,
  purchaseOrderId,
  accountId,
  accountSlug,
}: PoLinkedShipmentsProps) {
  const [shipments, setShipments] = useState<LinkedShipment[]>(linkedShipments);
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);
  const [isUnlinking, setIsUnlinking] = useState(false);

  const handleUnlink = async (linkId: string) => {
    setIsUnlinking(true);
    try {
      await unlinkShipmentFromPo({ accountId, linkId });
      setShipments((prev) => prev.filter((s) => s.link_id !== linkId));
      toast.success('Shipment unlinked');
      setUnlinkingId(null);
    } catch {
      toast.error('Failed to unlink shipment. Please try again.');
    } finally {
      setIsUnlinking(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-lg font-semibold">Linked Shipments</CardTitle>
        </div>
        <LinkShipmentDialog
          purchaseOrderId={purchaseOrderId}
          accountId={accountId}
          accountSlug={accountSlug}
          onLinked={(newShipment) => {
            setShipments((prev) => [...prev, newShipment]);
          }}
        />
      </CardHeader>
      <CardContent>
        {shipments.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <p className="text-sm font-semibold">No shipments linked</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Link an existing shipment to track its progress against this PO.
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Shipment No.</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>ETA</TableHead>
                <TableHead>Containers</TableHead>
                <TableHead className="w-[120px]" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {shipments.map((shipment) => (
                <TableRow key={shipment.link_id}>
                  <TableCell>
                    <Link
                      href={`/home/${accountSlug}/shipments/${shipment.shipment_id}`}
                      className="font-medium text-primary hover:underline"
                      data-test="linked-shipment-link"
                      data-shipment-id={shipment.shipment_id}
                    >
                      {shipment.shipment_number ?? `${shipment.shipment_id.slice(0, 8)}…`}
                    </Link>
                  </TableCell>
                  <TableCell>{shipment.status}</TableCell>
                  <TableCell>{formatDate(shipment.eta)}</TableCell>
                  <TableCell>{shipment.container_count}</TableCell>
                  <TableCell>
                    {unlinkingId === shipment.link_id ? (
                      <div className="flex items-center gap-2">
                        <span className="text-sm">Unlink this shipment?</span>
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => handleUnlink(shipment.link_id)}
                          disabled={isUnlinking}
                        >
                          {isUnlinking ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            'Unlink'
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setUnlinkingId(null)}
                          disabled={isUnlinking}
                        >
                          Keep Linked
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setUnlinkingId(shipment.link_id)}
                        aria-label="Unlink shipment"
                      >
                        <Unlink className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
