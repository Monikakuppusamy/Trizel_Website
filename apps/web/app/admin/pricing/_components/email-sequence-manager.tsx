'use client';
import { fetchWithCsrf } from '~/lib/csrf';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Edit, Mail } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';
import { Badge } from '@kit/ui/badge';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@kit/ui/dialog';
import { Textarea } from '@kit/ui/textarea';
import { Skeleton } from '@kit/ui/skeleton';
import { toast } from '@kit/ui/sonner';
import { Database } from '~/lib/database.types';

type EmailSequence = Database['public']['Tables']['usage_email_sequences']['Row'];

// Define trigger types based on the CHECK constraint in the database
type TriggerType = 'usage_threshold' | 'overage' | 'billing_cycle';

const triggerTypes: Record<TriggerType, string> = {
  usage_threshold: 'Usage Threshold',
  overage: 'Overage Alert',
  billing_cycle: 'Billing Cycle',
};

export function EmailSequenceManager() {
  const queryClient = useQueryClient();
  const [editingSequence, setEditingSequence] = useState<EmailSequence | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const { data: sequences, isLoading } = useQuery({
    queryKey: ['email-sequences'],
    queryFn: async () => {
      const response = await fetchWithCsrf('/api/admin/email-sequences');
      if (!response.ok) throw new Error('Failed to fetch email sequences');
      return response.json();
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetchWithCsrf(`/api/admin/email-sequences/${id}`, {
        method: 'DELETE',
      });
      if (!response.ok) throw new Error('Failed to delete sequence');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['email-sequences'] });
      toast.success('Email sequence deleted successfully');
    },
    onError: (error) => {
      toast.error(`Failed to delete sequence: ${error.message}`);
    },
  });

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Email Sequences</CardTitle>
          <CardDescription>
            Configure automated email sequences for usage notifications
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Email Sequences</CardTitle>
              <CardDescription>
                Configure automated email sequences for usage notifications
              </CardDescription>
            </div>
            <Button onClick={() => setIsCreateOpen(true)} size="sm">
              <Plus className="mr-2 h-4 w-4" />
              Add Sequence
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {sequences?.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No email sequences configured yet
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Trigger</TableHead>
                  <TableHead>Subject</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[100px]">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sequences?.map((sequence: EmailSequence) => (
                  <TableRow key={sequence.id}>
                    <TableCell>
                      <div className="space-y-1">
                        <div className="font-medium">{sequence.name}</div>
                        <div className="text-sm text-muted-foreground">
                          {sequence.description}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        <div className="font-medium">
                          {triggerTypes[sequence.trigger_type as TriggerType]}
                        </div>
                        {sequence.threshold_percentage && (
                          <div className="text-sm text-muted-foreground">
                            At {sequence.threshold_percentage}%
                          </div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-xs truncate">{sequence.email_subject}</TableCell>
                    <TableCell>
                      <Badge variant={sequence.is_active ?? true ? 'default' : 'secondary'}>
                        {sequence.is_active ?? true ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setEditingSequence(sequence)}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => deleteMutation.mutate(sequence.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="p-4 bg-muted rounded-lg">
              <h4 className="font-medium mb-2 flex items-center gap-2">
                <Mail className="h-4 w-4" />
                Common Email Triggers
              </h4>
              <ul className="text-sm text-muted-foreground space-y-1">
                <li>• 50% usage: First gentle reminder</li>
                <li>• 80% usage: Warning about approaching limits</li>
                <li>• 100% usage: Upgrade prompt with overage info</li>
                <li>• 7 days before billing: Usage summary</li>
              </ul>
            </div>

            <div className="p-4 bg-muted rounded-lg">
              <h4 className="font-medium mb-2">Email Variables</h4>
              <ul className="text-sm text-muted-foreground space-y-1">
                <li>• {'{{customer_name}}'} - Customer&apos;s name</li>
                <li>• {'{{metric}}'} - Usage metric type</li>
                <li>• {'{{current_usage}}'} - Current usage amount</li>
                <li>• {'{{limit}}'} - Usage limit</li>
                <li>• {'{{unit}}'} - Unit of measurement</li>
                <li>• {'{{overage_rate}}'} - Overage rate per unit</li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>

      <CreateEmailSequenceDialog 
        isOpen={isCreateOpen} 
        onClose={() => setIsCreateOpen(false)} 
      />
      
      {editingSequence && (
        <EditEmailSequenceDialog 
          sequence={editingSequence}
          isOpen={!!editingSequence} 
          onClose={() => setEditingSequence(null)} 
        />
      )}
    </>
  );
}

function CreateEmailSequenceDialog({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Create Email Sequence</DialogTitle>
          <DialogDescription>
            Set up an automated email to notify customers about their usage
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Name</Label>
            <Input placeholder="e.g., 80% Usage Warning" />
          </div>

          <div className="space-y-2">
            <Label>Description</Label>
            <Input placeholder="Sent when usage reaches 80% of limit" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Trigger Type</Label>
              <Select>
                <SelectTrigger>
                  <SelectValue placeholder="Select trigger" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(triggerTypes).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Threshold Percentage</Label>
              <Input type="number" placeholder="e.g., 80" />
              <p className="text-sm text-muted-foreground">
                For usage threshold triggers only
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Email Subject</Label>
            <Input placeholder="Usage Alert: You've reached 80% of your {{metric}} limit" />
          </div>

          <div className="space-y-2">
            <Label>Email Template</Label>
            <Textarea 
              rows={8}
              placeholder="Hi {{customer_name}},

You've used 80% of your included {{metric}} for this billing period.

Current usage: {{current_usage}} {{unit}}
Included limit: {{limit}} {{unit}}

Consider upgrading your plan to avoid overage charges.

Best regards,
The Trizel Team"
            />
          </div>

          <div className="space-y-2">
            <Label>Status</Label>
            <Select defaultValue="active">
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button>Create Sequence</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditEmailSequenceDialog({ 
  sequence, 
  isOpen, 
  onClose 
}: { 
  sequence: EmailSequence;
  isOpen: boolean; 
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState({
    name: sequence.name,
    description: sequence.description || '',
    trigger_type: sequence.trigger_type,
    threshold_percentage: sequence.threshold_percentage || 0,
    email_subject: sequence.email_subject,
    email_template: sequence.email_template,
    is_active: sequence.is_active ?? true,
  });

  const mutation = useMutation({
    mutationFn: async (data: typeof formData) => {
      const response = await fetchWithCsrf(`/api/admin/email-sequences/${sequence.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!response.ok) throw new Error('Failed to update email sequence');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['email-sequences'] });
      toast.success('Email sequence updated successfully');
      onClose();
    },
    onError: (error: Error) => {
      toast.error(`Failed to update sequence: ${error.message}`);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    mutation.mutate(formData);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit Email Sequence</DialogTitle>
          <DialogDescription>
            Update the automated email sequence settings
          </DialogDescription>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>Name</Label>
            <Input 
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="e.g., 80% Usage Warning" 
            />
          </div>

          <div className="space-y-2">
            <Label>Description</Label>
            <Input 
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Sent when usage reaches 80% of limit" 
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Trigger Type</Label>
              <Select 
                value={formData.trigger_type}
                onValueChange={(value) => setFormData({ ...formData, trigger_type: value as TriggerType })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(triggerTypes).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Threshold Percentage</Label>
              <Input 
                type="number" 
                value={formData.threshold_percentage}
                onChange={(e) => setFormData({ ...formData, threshold_percentage: parseInt(e.target.value) || 0 })}
                placeholder="e.g., 80"
                disabled={formData.trigger_type !== 'usage_threshold'}
              />
              <p className="text-sm text-muted-foreground">
                For usage threshold triggers only
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Email Subject</Label>
            <Input 
              value={formData.email_subject}
              onChange={(e) => setFormData({ ...formData, email_subject: e.target.value })}
              placeholder="Usage Alert: You've reached 80% of your {{metric}} limit" 
            />
          </div>

          <div className="space-y-2">
            <Label>Email Template</Label>
            <Textarea 
              rows={8}
              value={formData.email_template}
              onChange={(e) => setFormData({ ...formData, email_template: e.target.value })}
              placeholder="Hi {{customer_name}},

You've used 80% of your included {{metric}} for this billing period.

Current usage: {{current_usage}} {{unit}}
Included limit: {{limit}} {{unit}}

Consider upgrading your plan to avoid overage charges.

Best regards,
The Trizel Team"
            />
          </div>

          <div className="space-y-2">
            <Label>Status</Label>
            <Select 
              value={formData.is_active ? 'active' : 'inactive'}
              onValueChange={(value) => setFormData({ ...formData, is_active: value === 'active' })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Updating...' : 'Update Sequence'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}