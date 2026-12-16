'use client';

import { useState } from 'react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

import { CreateJurisdictionDialog } from './create-jurisdiction-dialog';
import { EditJurisdictionDialog } from './edit-jurisdiction-dialog';
import { ToggleJurisdictionButton } from './toggle-jurisdiction-button';

interface JurisdictionWithCount {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  tax_types_count: number;
}

interface TaxJurisdictionsTabProps {
  jurisdictions: JurisdictionWithCount[];
}

export function TaxJurisdictionsTab({
  jurisdictions,
}: TaxJurisdictionsTabProps) {
  const [editingJurisdiction, setEditingJurisdiction] =
    useState<JurisdictionWithCount | null>(null);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Tax Jurisdictions</CardTitle>
          <CardDescription>
            Manage countries and regions for tax configuration
          </CardDescription>
        </div>
        <CreateJurisdictionDialog />
      </CardHeader>
      <CardContent>
        {jurisdictions.length === 0 ? (
          <div className="text-muted-foreground py-8 text-center">
            No jurisdictions found. Create your first jurisdiction to get
            started.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="text-center">Tax Types</TableHead>
                <TableHead className="text-center">Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {jurisdictions.map((jurisdiction) => (
                <TableRow key={jurisdiction.id}>
                  <TableCell className="font-mono font-medium">
                    {jurisdiction.code}
                  </TableCell>
                  <TableCell>{jurisdiction.name}</TableCell>
                  <TableCell className="text-center">
                    <Badge variant="secondary">
                      {jurisdiction.tax_types_count}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge
                      variant={jurisdiction.is_active ? 'default' : 'outline'}
                    >
                      {jurisdiction.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingJurisdiction(jurisdiction)}
                      >
                        Edit
                      </Button>
                      <ToggleJurisdictionButton
                        id={jurisdiction.id}
                        isActive={jurisdiction.is_active}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      {editingJurisdiction && (
        <EditJurisdictionDialog
          jurisdiction={editingJurisdiction}
          open={!!editingJurisdiction}
          onOpenChange={(open) => !open && setEditingJurisdiction(null)}
        />
      )}
    </Card>
  );
}
