'use client';

import { useState, useMemo, useCallback } from 'react';
import { Edit, Trash2, Download } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';
import { Badge } from '@kit/ui/badge';
import { Input } from '@kit/ui/input';

import { EditChargeCodeDialog } from './edit-charge-code-dialog';
import { DeleteChargeCodeDialog } from './delete-charge-code-dialog';

interface ChargeCode {
  id: string;
  charge_code: number;
  charge_name: string;
  description: string;
  segment: string;
  category: string;
  created_at: string;
  updated_at: string;
}

interface ChargeCodesTableProps {
  chargeCodes: ChargeCode[];
}

function SimplePagination({ page, pageSize, total, onPageChange }: { page: number; pageSize: number; total: number; onPageChange: (p: number) => void }) {
  const totalPages = Math.ceil(total / pageSize);
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center gap-2">
      <button
        className="px-2 py-1 border rounded disabled:opacity-50"
        onClick={() => onPageChange(page - 1)}
        disabled={page === 1}
      >
        Previous
      </button>
      <span>Page {page} of {totalPages}</span>
      <button
        className="px-2 py-1 border rounded disabled:opacity-50"
        onClick={() => onPageChange(page + 1)}
        disabled={page === totalPages}
      >
        Next
      </button>
    </div>
  );
}

export function ChargeCodesTable({ chargeCodes }: ChargeCodesTableProps) {
  const [editingChargeCode, setEditingChargeCode] = useState<ChargeCode | null>(null);
  const [deletingChargeCode, setDeletingChargeCode] = useState<ChargeCode | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const filtered = useMemo(() => chargeCodes.filter(cc =>
    cc.charge_code.toString().includes(search) ||
    cc.charge_name.toLowerCase().includes(search.toLowerCase()) ||
    (cc.description || '').toLowerCase().includes(search.toLowerCase())
  ), [chargeCodes, search]);
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleExportCsv = useCallback(() => {
    const headers = ['charge_code', 'charge_name', 'description', 'segment', 'category'];
    const escapeField = (value: string | number | undefined) => {
      const str = String(value ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const csvRows = [
      headers.join(','),
      ...chargeCodes.map(cc =>
        headers.map(h => escapeField(cc[h as keyof ChargeCode])).join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `charge-codes-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }, [chargeCodes]);

  return (
    <>
      <div className="flex items-center justify-between mb-4">
        <Input
          placeholder="Search charge codes..."
          value={search}
          onChange={e => { setSearch(e.target.value); setPage(1); }}
          className="max-w-xs"
        />
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            data-test="export-charge-codes-csv"
          >
            <Download className="mr-2 h-4 w-4" />
            Export CSV
          </Button>
          <SimplePagination
            page={page}
            pageSize={pageSize}
            total={filtered.length}
            onPageChange={setPage}
          />
        </div>
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Charge Code</TableHead>
              <TableHead>Charge Name</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Segment</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Created</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paged.map((chargeCode) => (
              <TableRow key={chargeCode.id}>
                <TableCell className="font-medium">
                  <Badge variant="outline">{chargeCode.charge_code}</Badge>
                </TableCell>
                <TableCell>{chargeCode.charge_name}</TableCell>
                <TableCell>{chargeCode.description}</TableCell>
                <TableCell>
                  <Badge variant="secondary">{chargeCode.segment}</Badge>
                </TableCell>
                <TableCell>
                  <Badge variant="secondary">{chargeCode.category}</Badge>
                </TableCell>
                <TableCell>
                  {new Date(chargeCode.created_at).toLocaleDateString()}
                </TableCell>
                <TableCell className="text-right space-x-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditingChargeCode(chargeCode)}
                  >
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setDeletingChargeCode(chargeCode)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {editingChargeCode && (
        <EditChargeCodeDialog
          chargeCode={editingChargeCode}
          open={!!editingChargeCode}
          onOpenChange={(open: boolean) => !open && setEditingChargeCode(null)}
        />
      )}

      {deletingChargeCode && (
        <DeleteChargeCodeDialog
          chargeCode={deletingChargeCode}
          open={!!deletingChargeCode}
          onOpenChange={(open: boolean) => !open && setDeletingChargeCode(null)}
        />
      )}
    </>
  );
} 