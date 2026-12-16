'use client';

import { useState, useTransition } from 'react';
import { X, Plus, Mail, User } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Badge } from '@kit/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Textarea } from '@kit/ui/textarea';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';
import { cn } from '@kit/ui/utils';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@kit/ui/card';
import { useUser } from '@kit/supabase/hooks/use-user';

import { createApprovalRequestAction } from '../../_lib/server/approval-actions';

interface TeamMember {
  id: string;
  email: string;
  name: string;
  picture_url?: string;
}

interface ApprovalRequestFormProps {
  invoiceId: string;
  accountId: string;
  teamMembers: TeamMember[];
  approvalType: 'discrepancy_resolution' | 'invoice_approval' | 'status_change';
  approvalContext: any;
  onSuccess?: () => void;
  onCancel?: () => void;
}

interface Approver {
  email: string;
  name?: string;
  isTeamMember: boolean;
}

export function ApprovalRequestForm({
  invoiceId,
  accountId,
  teamMembers,
  approvalType,
  approvalContext,
  onSuccess,
  onCancel,
}: ApprovalRequestFormProps) {
  const [approvers, setApprovers] = useState<Approver[]>([]);
  const [emailInput, setEmailInput] = useState('');
  const [message, setMessage] = useState('');
  const [isPending, startTransition] = useTransition();
  
  // Get current user to filter them out from team members list
  const { data: currentUser } = useUser();
  
  // Filter out current user from team members
  const availableTeamMembers = teamMembers.filter(
    member => member.email !== currentUser?.email
  );

  const addApprover = (email: string, name?: string, isTeamMember = false) => {
    // Check if trying to add current user
    if (email === currentUser?.email) {
      toast.error('You cannot approve your own request');
      return;
    }
    
    // Check if already added
    if (approvers.some(a => a.email === email)) {
      toast.error('This approver has already been added');
      return;
    }

    setApprovers([...approvers, { email, name, isTeamMember }]);
    setEmailInput('');
  };

  const removeApprover = (email: string) => {
    setApprovers(approvers.filter(a => a.email !== email));
  };

  const handleAddEmail = () => {
    const email = emailInput.trim();
    if (!email) return;

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      toast.error('Please enter a valid email address');
      return;
    }

    addApprover(email);
  };

  const handleSelectTeamMember = (memberId: string) => {
    const member = availableTeamMembers.find(m => m.id === memberId);
    if (member) {
      addApprover(member.email, member.name, true);
    }
  };

  const handleSubmit = () => {
    if (approvers.length === 0) {
      toast.error('Please add at least one approver');
      return;
    }

    startTransition(async () => {
      try {
        const approverEmails = approvers.map(a => a.email);
        
        await createApprovalRequestAction({
          invoiceId,
          accountId,
          approverEmails,
          approvalType,
          approvalContext,
          message,
        });

        toast.success('Approval requests sent successfully');
        onSuccess?.();
      } catch (error) {
        toast.error('Failed to send approval requests');
        console.error('Error creating approval requests:', error);
      }
    });
  };

  const getApprovalTypeLabel = () => {
    switch (approvalType) {
      case 'discrepancy_resolution':
        return 'Discrepancy Resolution';
      case 'invoice_approval':
        return 'Invoice Approval';
      case 'status_change':
        return 'Status Change';
      default:
        return 'Approval';
    }
  };

  return (
    <Card className="w-full max-w-2xl">
      <CardHeader>
        <CardTitle>Request {getApprovalTypeLabel()}</CardTitle>
        <CardDescription>
          Select team members or add email addresses to request approval
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Approver Selection */}
        <div className="space-y-4">
          <Label>Get approvals from:</Label>
          
          {/* Team Member Selector */}
          <div className="flex gap-2">
            <Select onValueChange={handleSelectTeamMember}>
              <SelectTrigger className="flex-1">
                <SelectValue placeholder="Select a team member" />
              </SelectTrigger>
              <SelectContent>
                {availableTeamMembers
                  .filter(member => !approvers.some(a => a.email === member.email))
                  .map((member) => (
                    <SelectItem key={member.id} value={member.id}>
                      <div className="flex items-center gap-2">
                        <User className="h-4 w-4" />
                        <span>{member.name}</span>
                        <span className="text-muted-foreground text-sm">({member.email})</span>
                      </div>
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>

          {/* External Email Input */}
          <div className="flex gap-2">
            <Input
              type="email"
              placeholder="Enter email address"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              onKeyPress={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddEmail();
                }
              }}
              className="flex-1"
            />
            <Button
              type="button"
              variant="outline"
              onClick={handleAddEmail}
              disabled={!emailInput.trim()}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>

          {/* Selected Approvers */}
          {approvers.length > 0 && (
            <div className="space-y-2">
              <Label className="text-sm text-muted-foreground">Selected approvers:</Label>
              <div className="flex flex-wrap gap-2">
                {approvers.map((approver) => (
                  <Badge
                    key={approver.email}
                    variant="secondary"
                    className="pl-2 pr-1 py-1 flex items-center gap-2"
                  >
                    {approver.isTeamMember ? (
                      <User className="h-3 w-3" />
                    ) : (
                      <Mail className="h-3 w-3" />
                    )}
                    <span className="text-sm">
                      {approver.name || approver.email}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-4 w-4 p-0 hover:bg-transparent"
                      onClick={() => removeApprover(approver.email)}
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Message */}
        <div className="space-y-2">
          <Label htmlFor="message">Message (optional)</Label>
          <Textarea
            id="message"
            placeholder="Add a message for the approvers..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={3}
          />
        </div>

        {/* Context Preview */}
        <div className="rounded-lg bg-muted p-4 space-y-2">
          <p className="text-sm font-medium">Approval Details:</p>
          <div className="text-sm text-muted-foreground">
            {approvalType === 'discrepancy_resolution' && (
              <div>
                <p>Discrepancy Amount: ${approvalContext.discrepancy_amount?.toFixed(2) || '0.00'}</p>
                <p>Resolution Type: {approvalContext.resolution_type || 'N/A'}</p>
              </div>
            )}
            {approvalType === 'invoice_approval' && (
              <div>
                <p>Invoice Total: ${approvalContext.total_amount?.toFixed(2) || '0.00'}</p>
                <p>Status: {approvalContext.current_status || 'N/A'} → {approvalContext.new_status || 'N/A'}</p>
              </div>
            )}
            {approvalType === 'status_change' && (
              <div>
                <p>Current Status: {approvalContext.current_status || 'N/A'}</p>
                <p>New Status: {approvalContext.new_status || 'N/A'}</p>
              </div>
            )}
          </div>
        </div>
      </CardContent>

      <CardFooter className="flex justify-end gap-2">
        <Button
          variant="outline"
          onClick={onCancel}
          disabled={isPending}
        >
          Cancel
        </Button>
        <Button
          onClick={handleSubmit}
          disabled={isPending || approvers.length === 0}
        >
          {isPending ? (
            <>
              <Spinner className="mr-2 h-4 w-4" />
              Sending...
            </>
          ) : (
            'Send Approval Requests'
          )}
        </Button>
      </CardFooter>
    </Card>
  );
}