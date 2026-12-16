'use client';
import { fetchWithCsrf } from '~/lib/csrf';

import { useEffect, useState } from 'react';
import { Plus, Edit, Trash2, Save, X } from 'lucide-react';

import { Button } from '@kit/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Input } from '@kit/ui/input';
import { Textarea } from '@kit/ui/textarea';
import { Badge } from '@kit/ui/badge';
import { toast } from '@kit/ui/sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@kit/ui/alert-dialog';

interface Incoterm {
  id: string;
  incoterm: string;
  incoterm_code: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface FormData {
  incoterm: string;
  incoterm_code: string;
  description: string;
  is_active: boolean;
}

export function IncotermsTable() {
  const [incoterms, setIncoterms] = useState<Incoterm[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [addingNew, setAddingNew] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [formData, setFormData] = useState<FormData>({
    incoterm: '',
    incoterm_code: '',
    description: '',
    is_active: true,
  });

  useEffect(() => {
    fetchIncoterms();
  }, []);

  const fetchIncoterms = async () => {
    try {
      const response = await fetchWithCsrf('/api/admin/incoterms');
      if (!response.ok) throw new Error('Failed to fetch incoterms');
      const data = await response.json();
      setIncoterms(data);
    } catch (error) {
      toast.error('Failed to load incoterms');
      console.error('Error fetching incoterms:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (incoterm: Incoterm) => {
    setEditingId(incoterm.id);
    setFormData({
      incoterm: incoterm.incoterm,
      incoterm_code: incoterm.incoterm_code,
      description: incoterm.description || '',
      is_active: incoterm.is_active,
    });
  };

  const handleCancel = () => {
    setEditingId(null);
    setAddingNew(false);
    setFormData({
      incoterm: '',
      incoterm_code: '',
      description: '',
      is_active: true,
    });
  };

  const handleSave = async (id?: string) => {
    try {
      const url = id ? `/api/admin/incoterms/${id}` : '/api/admin/incoterms';
      const method = id ? 'PUT' : 'POST';

      const response = await fetchWithCsrf(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      if (!response.ok) throw new Error('Failed to save incoterm');

      toast.success(id ? 'Incoterm updated' : 'Incoterm created');
      await fetchIncoterms();
      handleCancel();
    } catch (error) {
      toast.error('Failed to save incoterm');
      console.error('Error saving incoterm:', error);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const response = await fetchWithCsrf(`/api/admin/incoterms/${id}`, {
        method: 'DELETE',
      });

      if (!response.ok) throw new Error('Failed to delete incoterm');

      toast.success('Incoterm deleted');
      await fetchIncoterms();
      setDeleteId(null);
    } catch (error) {
      toast.error('Failed to delete incoterm');
      console.error('Error deleting incoterm:', error);
    }
  };

  const handleToggleActive = async (id: string, isActive: boolean) => {
    try {
      const response = await fetchWithCsrf(`/api/admin/incoterms/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: !isActive }),
      });

      if (!response.ok) throw new Error('Failed to update incoterm status');

      toast.success(`Incoterm ${!isActive ? 'activated' : 'deactivated'}`);
      await fetchIncoterms();
    } catch (error) {
      toast.error('Failed to update incoterm status');
      console.error('Error updating incoterm status:', error);
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center p-8">Loading...</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-medium">Incoterms</h2>
        {!addingNew && (
          <Button onClick={() => setAddingNew(true)} size="sm">
            <Plus className="h-4 w-4 mr-2" />
            Add Incoterm
          </Button>
        )}
      </div>

      <div className="border rounded-lg">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {addingNew && (
              <TableRow>
                <TableCell>
                  <Input
                    placeholder="e.g., FOB"
                    value={formData.incoterm_code}
                    onChange={(e) =>
                      setFormData({ ...formData, incoterm_code: e.target.value.toUpperCase() })
                    }
                    className="w-24"
                  />
                </TableCell>
                <TableCell>
                  <Input
                    placeholder="e.g., Free On Board"
                    value={formData.incoterm}
                    onChange={(e) =>
                      setFormData({ ...formData, incoterm: e.target.value })
                    }
                  />
                </TableCell>
                <TableCell>
                  <Textarea
                    placeholder="Description"
                    value={formData.description}
                    onChange={(e) =>
                      setFormData({ ...formData, description: e.target.value })
                    }
                    className="min-h-[60px]"
                  />
                </TableCell>
                <TableCell>
                  <Badge variant="outline">Active</Badge>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex gap-2 justify-end">
                    <Button
                      size="sm"
                      onClick={() => handleSave()}
                      disabled={!formData.incoterm_code || !formData.incoterm}
                    >
                      <Save className="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="outline" onClick={handleCancel}>
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            )}

            {incoterms.map((incoterm) => (
              <TableRow key={incoterm.id}>
                <TableCell>
                  {editingId === incoterm.id ? (
                    <Input
                      value={formData.incoterm_code}
                      onChange={(e) =>
                        setFormData({ ...formData, incoterm_code: e.target.value.toUpperCase() })
                      }
                      className="w-24"
                    />
                  ) : (
                    <span className="font-mono">{incoterm.incoterm_code}</span>
                  )}
                </TableCell>
                <TableCell>
                  {editingId === incoterm.id ? (
                    <Input
                      value={formData.incoterm}
                      onChange={(e) =>
                        setFormData({ ...formData, incoterm: e.target.value })
                      }
                    />
                  ) : (
                    incoterm.incoterm
                  )}
                </TableCell>
                <TableCell>
                  {editingId === incoterm.id ? (
                    <Textarea
                      value={formData.description}
                      onChange={(e) =>
                        setFormData({ ...formData, description: e.target.value })
                      }
                      className="min-h-[60px]"
                    />
                  ) : (
                    <span className="text-sm text-muted-foreground">
                      {incoterm.description || '-'}
                    </span>
                  )}
                </TableCell>
                <TableCell>
                  <Badge
                    variant={incoterm.is_active ? 'default' : 'secondary'}
                    className="cursor-pointer"
                    onClick={() =>
                      editingId !== incoterm.id &&
                      handleToggleActive(incoterm.id, incoterm.is_active)
                    }
                  >
                    {incoterm.is_active ? 'Active' : 'Inactive'}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  {editingId === incoterm.id ? (
                    <div className="flex gap-2 justify-end">
                      <Button
                        size="sm"
                        onClick={() => handleSave(incoterm.id)}
                        disabled={!formData.incoterm_code || !formData.incoterm}
                      >
                        <Save className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="outline" onClick={handleCancel}>
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex gap-2 justify-end">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleEdit(incoterm)}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDeleteId(incoterm.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}

            {incoterms.length === 0 && !addingNew && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  No incoterms found. Add one to get started.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this incoterm. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteId && handleDelete(deleteId)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}