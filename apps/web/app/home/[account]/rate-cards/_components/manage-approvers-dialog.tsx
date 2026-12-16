'use client';

import { useState, useTransition, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2, UserPlus, User, AlertCircle } from 'lucide-react';
import { z } from 'zod';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@kit/ui/dialog';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Checkbox } from '@kit/ui/checkbox';
import { toast } from '@kit/ui/sonner';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import { useUser } from '@kit/supabase/hooks/use-user';

import { updateRateCardApproversAction } from '../_lib/server/rate-card-vendor-actions';

const ApproverSchema = z.object({
  email: z.string().email('Invalid email address'),
  name: z.string().min(1, 'Name is required'),
  role: z.string().min(1, 'Role is required'),
  sequence: z.number().min(1),
  is_final: z.boolean(),
});

interface Approver {
  email: string;
  name: string;
  role: string;
  sequence: number;
  is_final: boolean;
  approval_status?: string;
}

interface TeamMember {
  id: string;
  email: string;
  name: string;
  picture_url?: string;
}

interface ManageApproversDialogProps {
  rateCardId: string;
  rateCardName: string;
  currentApprovers?: Approver[];
  trigger?: React.ReactNode;
  customerAccountId?: string;
}

export function ManageApproversDialog({
  rateCardId,
  rateCardName,
  currentApprovers = [],
  trigger,
  customerAccountId,
}: ManageApproversDialogProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [selectedTeamMember, setSelectedTeamMember] = useState<string>('');
  const supabase = useSupabase();
  const { data: currentUser } = useUser();
  
  // Initialize approvers with current ones (excluding already approved/rejected)
  const [approvers, setApprovers] = useState<Approver[]>(
    currentApprovers
      .filter(a => !a.approval_status || a.approval_status === 'pending')
      .map((a, index) => ({
        ...a,
        sequence: index + 1,
      }))
  );

  const fetchTeamMembers = async () => {
    if (!customerAccountId) return;

    // Get team members from the customer account (excluding vendors - they shouldn't see other vendors as they are competitors)
    const { data, error } = await supabase
      .from('accounts_memberships')
      .select(`
        user_id,
        account_id,
        account_role,
        user:accounts!accounts_primary_owner_user_id_fkey (
          id,
          email,
          name,
          picture_url
        )
      `)
      .eq('account_id', customerAccountId)
      .neq('account_role', 'vendor'); // Exclude vendors from approver list

    if (error) {
      console.error('Error fetching team members:', error);
      // Try fallback query - exclude vendors
      const { data: memberships } = await supabase
        .from('accounts_memberships')
        .select('user_id, account_role')
        .eq('account_id', customerAccountId)
        .neq('account_role', 'vendor'); // Exclude vendors from approver list

      if (memberships) {
        const userIds = memberships.map(m => m.user_id);
        const { data: accounts } = await supabase
          .from('accounts')
          .select('id, email, name, picture_url, primary_owner_user_id')
          .eq('is_personal_account', true)
          .in('primary_owner_user_id', userIds);

        if (accounts) {
          const members: TeamMember[] = accounts
            .filter(account => account.primary_owner_user_id !== currentUser?.id)
            .map(account => ({
              id: account.primary_owner_user_id,
              email: account.email || '',
              name: account.name || account.email?.split('@')[0] || 'Unknown',
              picture_url: account.picture_url || undefined
            }));
          setTeamMembers(members);
        }
      }
      return;
    }

    if (data) {
      // Filter out current user and vendors (vendors shouldn't see other vendors as competitors)
      const members: TeamMember[] = data
        .filter(membership =>
          membership.user_id !== currentUser?.id &&
          membership.account_role !== 'vendor' // Additional filter in case DB query doesn't catch all
        )
        .map(membership => ({
          id: membership.user_id,
          email: (membership.user as any)?.email || '',
          name: (membership.user as any)?.name || (membership.user as any)?.email?.split('@')[0] || 'Unknown',
          picture_url: (membership.user as any)?.picture_url
        }));
      setTeamMembers(members);
    }
  };

  // Fetch team members when dialog opens
  useEffect(() => {
    if (isOpen && customerAccountId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Async data fetch when dialog opens
      fetchTeamMembers();
    }
  }, [isOpen, customerAccountId]);

  const addTeamMemberApprover = (memberId: string) => {
    const member = teamMembers.find(m => m.id === memberId);
    if (!member) return;
    
    // Check if already added
    if (approvers.some(a => a.email === member.email)) {
      toast.error('This approver has already been added');
      return;
    }
    
    const newSequence = approvers.length + 1;
    setApprovers([
      ...approvers,
      {
        email: member.email,
        name: member.name,
        role: 'Team Member',
        sequence: newSequence,
        is_final: false,
      },
    ]);
    
    setSelectedTeamMember('');
  };

  const addApprover = () => {
    const newSequence = approvers.length + 1;
    setApprovers([
      ...approvers,
      {
        email: '',
        name: '',
        role: 'Manager',
        sequence: newSequence,
        is_final: false,
      },
    ]);
  };

  const removeApprover = (index: number) => {
    const updated = approvers.filter((_, i) => i !== index);
    // Resequence
    setApprovers(
      updated.map((approver, i) => ({
        ...approver,
        sequence: i + 1,
        is_final: i === updated.length - 1 ? approver.is_final : false,
      }))
    );
  };

  const updateApprover = (index: number, field: keyof Approver, value: any) => {
    const updated = [...approvers];
    updated[index] = { ...updated[index]!, [field]: value };
    
    // If marking as final, unmark others
    if (field === 'is_final' && value === true) {
      updated.forEach((approver, i) => {
        if (i !== index) {
          approver.is_final = false;
        }
      });
    }
    
    setApprovers(updated);
  };

  const handleSubmit = () => {
    if (approvers.length === 0) {
      toast.error('Please add at least one approver');
      return;
    }

    // Validate all approvers
    const validationErrors: string[] = [];
    approvers.forEach((approver, index) => {
      try {
        ApproverSchema.parse(approver);
      } catch (error) {
        if (error instanceof z.ZodError) {
          error.errors.forEach((err) => {
            validationErrors.push(`Approver ${index + 1}: ${err.message}`);
          });
        }
      }
    });

    if (validationErrors.length > 0) {
      toast.error(validationErrors.join('\n'));
      return;
    }

    // Ensure at least one final approver
    const hasFinalApprover = approvers.some((a) => a.is_final);
    if (!hasFinalApprover) {
      toast.error('Please mark at least one approver as final');
      return;
    }

    startTransition(async () => {
      try {
        const result = await updateRateCardApproversAction({
          rate_card_id: rateCardId,
          approvers,
        });

        if (result.success) {
          toast.success('Approvers updated successfully');
          setIsOpen(false);
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to update approvers');
        }
      } catch (error) {
        console.error('Error updating approvers:', error);
        toast.error('An unexpected error occurred');
      }
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline" size="sm">
            <UserPlus className="mr-2 h-4 w-4" />
            Manage Approvers
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Manage Approvers</DialogTitle>
          <DialogDescription>
            Update the approval workflow for &quot;{rateCardName}&quot;
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <Alert>
            <AlertDescription>
              Add approvers in the order they should review. Mark the final approver who will make the ultimate decision.
            </AlertDescription>
          </Alert>

          {/* Team Members Dropdown */}
          {teamMembers.length > 0 && (
            <div className="space-y-2">
              <Label>Add Team Members</Label>
              <div className="flex gap-2">
                <Select
                  value={selectedTeamMember}
                  onValueChange={setSelectedTeamMember}
                >
                  <SelectTrigger className="flex-1">
                    <SelectValue placeholder="Select team member" />
                  </SelectTrigger>
                  <SelectContent>
                    {teamMembers.map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        <div className="flex items-center gap-2">
                          <User className="h-4 w-4 text-muted-foreground" />
                          <span>{member.name}</span>
                          <span className="text-muted-foreground">({member.email})</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => selectedTeamMember && addTeamMemberApprover(selectedTeamMember)}
                  disabled={!selectedTeamMember || isPending}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {approvers.map((approver, index) => (
            <div
              key={index}
              className="space-y-3 rounded-lg border p-4"
            >
              <div className="flex items-center justify-between">
                <Label className="text-sm font-medium">
                  Approver {index + 1}
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => removeApprover(index)}
                  disabled={isPending}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor={`email-${index}`}>Email</Label>
                  <Input
                    id={`email-${index}`}
                    type="email"
                    value={approver.email}
                    onChange={(e) => updateApprover(index, 'email', e.target.value)}
                    placeholder="approver@example.com"
                    disabled={isPending}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor={`name-${index}`}>Name</Label>
                  <Input
                    id={`name-${index}`}
                    value={approver.name}
                    onChange={(e) => updateApprover(index, 'name', e.target.value)}
                    placeholder="John Doe"
                    disabled={isPending}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor={`role-${index}`}>Role</Label>
                  <Select
                    value={approver.role}
                    onValueChange={(value) => updateApprover(index, 'role', value)}
                    disabled={isPending}
                  >
                    <SelectTrigger id={`role-${index}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Manager">Manager</SelectItem>
                      <SelectItem value="Director">Director</SelectItem>
                      <SelectItem value="VP">VP</SelectItem>
                      <SelectItem value="C-Suite">C-Suite</SelectItem>
                      <SelectItem value="Finance">Finance</SelectItem>
                      <SelectItem value="Operations">Operations</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center space-x-2 pt-8">
                  <Checkbox
                    id={`final-${index}`}
                    checked={approver.is_final}
                    onCheckedChange={(checked) =>
                      updateApprover(index, 'is_final', checked)
                    }
                    disabled={isPending}
                  />
                  <Label
                    htmlFor={`final-${index}`}
                    className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                  >
                    Final Approver
                  </Label>
                </div>
              </div>
            </div>
          ))}

          <Button
            type="button"
            variant="outline"
            onClick={addApprover}
            className="w-full"
            disabled={isPending}
          >
            <Plus className="mr-2 h-4 w-4" />
            Add Approver
          </Button>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setIsOpen(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isPending}>
            Update Approvers
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}