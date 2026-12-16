'use client';

import { useState, useTransition, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useFieldArray } from 'react-hook-form';
import { z } from 'zod';
import {
  Send,
  Plus,
  AlertCircle,
  Building2,
  X,
  User
} from 'lucide-react';
import { toast } from '@kit/ui/sonner';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@kit/ui/dialog';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { Label } from '@kit/ui/label';
import { Badge } from '@kit/ui/badge';
import { Separator } from '@kit/ui/separator';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Checkbox } from '@kit/ui/checkbox';
import { Spinner } from '@kit/ui/spinner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Card, CardContent } from '@kit/ui/card';

import { submitRateCardForApprovalAction, getApproversForRateCard } from '../_lib/server/rate-card-vendor-actions';

// Schema for the approval submission form
const ApproverSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  name: z.string().min(1, 'Name is required'),
  role: z.string().min(1, 'Role is required'),
  sequence: z.number(),
  is_final: z.boolean()
});

const SubmitForApprovalSchema = z.object({
  rate_card_id: z.string().uuid(),
  approvers: z.array(ApproverSchema).min(1, 'At least one approver is required')
});

type FormData = z.infer<typeof SubmitForApprovalSchema>;

interface TeamMember {
  id: string;
  email: string;
  name: string;
  picture_url?: string;
}

interface SubmitForApprovalDialogProps {
  rateCardId: string;
  rateCardName?: string;
  customerName?: string;
  customerAccountId?: string;
  trigger?: React.ReactNode;
  isOpen?: boolean;
  onClose?: () => void;
  accountSlug?: string;
}

export function SubmitForApprovalDialog({
  rateCardId,
  rateCardName = '',
  customerName = '',
  customerAccountId,
  trigger,
  isOpen,
  onClose,
  accountSlug
}: SubmitForApprovalDialogProps) {
  const [open, setOpen] = useState(false);
  const controlledOpen = isOpen !== undefined ? isOpen : open;
  const handleOpenChange = (newOpen: boolean) => {
    if (onClose && !newOpen) {
      onClose();
    } else if (isOpen === undefined) {
      setOpen(newOpen);
    }
  };
  const [isPending, startTransition] = useTransition();
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [emailInput, setEmailInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [selectedTeamMember, setSelectedTeamMember] = useState<string>('');
  const [rateCardDetails, setRateCardDetails] = useState<{name: string, customerName: string, customerId: string} | null>(null);
  const router = useRouter();

  const form = useForm<FormData>({
    resolver: zodResolver(SubmitForApprovalSchema),
    defaultValues: {
      rate_card_id: rateCardId,
      approvers: []
    }
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'approvers'
  });

  // Fetch rate card details and approvers when dialog opens
  // Uses a server action to bypass RLS (LSP users can't read customer memberships client-side)
  useEffect(() => {
    if (controlledOpen && rateCardId) {
      loadApprovers();
    }
  }, [controlledOpen, rateCardId]);

  const loadApprovers = async () => {
    try {
      const result = await getApproversForRateCard(rateCardId);

      setRateCardDetails({
        name: result.rateCardName || rateCardName || 'Rate Card',
        customerName: result.customerName || customerName || 'Customer',
        customerId: ''
      });

      setTeamMembers(
        result.members.map(m => ({
          id: m.id,
          email: m.email,
          name: m.name,
          picture_url: m.picture_url,
        }))
      );
    } catch (error) {
      console.error('Error loading approvers:', error);
    }
  };

  const addTeamMemberApprover = (memberId: string) => {
    const member = teamMembers.find(m => m.id === memberId);
    if (!member) return;
    
    // Check if already added
    if (fields.some(f => f.email === member.email)) {
      toast.error('This approver has already been added');
      return;
    }
    
    append({
      email: member.email,
      name: member.name,
      role: 'Team Member',
      sequence: fields.length + 1,
      is_final: false
    });
    
    setSelectedTeamMember('');
  };

  const addExternalApprover = () => {
    const email = emailInput.trim();
    const name = nameInput.trim();
    
    if (!email) {
      toast.error('Please enter an email address');
      return;
    }

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      toast.error('Please enter a valid email address');
      return;
    }

    // Check if already added
    if (fields.some(f => f.email === email)) {
      toast.error('This approver has already been added');
      return;
    }

    append({
      email: email,
      name: name || email.split('@')[0] || 'Approver', // Use email prefix if no name provided
      role: 'External Approver',
      sequence: fields.length + 1,
      is_final: false
    });

    // Clear inputs after adding
    setEmailInput('');
    setNameInput('');
  };

  const onSubmit = (data: FormData) => {
    if (data.approvers.length === 0) {
      toast.error('Please add at least one approver');
      return;
    }

    startTransition(async () => {
      try {
        // Update sequence numbers and ensure only last approver is final
        const approversWithSequence = data.approvers.map((approver, index) => ({
          ...approver,
          sequence: index + 1,
          is_final: index === data.approvers.length - 1
        }));

        const result = await submitRateCardForApprovalAction({
          rate_card_id: data.rate_card_id,
          approvers: approversWithSequence
        });

        if (result.success) {
          toast.success('Rate card submitted for approval', {
            description: 'The approvers will be notified via email.'
          });
          handleOpenChange(false);
          router.refresh();
        } else {
          toast.error('Failed to submit rate card', {
            description: result.error || 'Please try again.'
          });
        }
      } catch (error) {
        console.error('Error submitting rate card:', error);
        toast.error('An unexpected error occurred');
      }
    });
  };

  return (
    <Dialog open={controlledOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {trigger || (
          <Button>
            <Send className="mr-2 h-4 w-4" />
            Submit for Approval
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle>Submit Rate Card for Approval</DialogTitle>
              <DialogDescription>
                Submit this rate card to {rateCardDetails?.customerName || customerName || 'the customer'} for review and approval
              </DialogDescription>
            </DialogHeader>

            <div className="mt-6 space-y-6">
              {/* Rate Card Info */}
              <div className="bg-muted/50 rounded-lg p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Building2 className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium">Rate Card Details</span>
                </div>
                <p className="text-sm text-muted-foreground">
                  <strong>Rate Card:</strong> {rateCardDetails?.name || rateCardName || 'Loading...'}
                </p>
                <p className="text-sm text-muted-foreground">
                  <strong>Customer:</strong> {rateCardDetails?.customerName || customerName || 'Loading...'}
                </p>
              </div>

              {/* Approval Workflow Info */}
              <Alert>
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  Add approvers in the order they should review the rate card. 
                  Each approver will receive an email notification when it&apos;s their turn to review.
                </AlertDescription>
              </Alert>

              {/* Add Approvers Section */}
              <div className="space-y-4">
                <Label className="text-base">Add Approvers</Label>
                
                {/* Team Members Dropdown */}
                <div className="flex gap-2">
                  <Select
                    value={selectedTeamMember}
                    onValueChange={setSelectedTeamMember}
                  >
                    <SelectTrigger className="flex-1">
                      <SelectValue placeholder={teamMembers.length === 0 ? "No approvers available" : "Select approver"} />
                    </SelectTrigger>
                    <SelectContent>
                      {teamMembers.length === 0 ? (
                        <div className="p-2 text-sm text-muted-foreground text-center">
                          No approvers found. Use the email input below.
                        </div>
                      ) : (
                        teamMembers.map((member) => (
                        <SelectItem key={member.id} value={member.id}>
                          <div className="flex items-center gap-2">
                            <User className="h-4 w-4 text-muted-foreground" />
                            <span>{member.name}</span>
                            <span className="text-muted-foreground">({member.email})</span>
                          </div>
                        </SelectItem>
                      ))
                      )}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => selectedTeamMember && addTeamMemberApprover(selectedTeamMember)}
                    disabled={!selectedTeamMember}
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>

                {/* External Email Input */}
                <div className="space-y-2">
                  <div className="text-sm font-medium text-muted-foreground">Or add external approver</div>
                  <div className="flex gap-2">
                    <Input
                      type="text"
                      placeholder="Name (optional)"
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      className="flex-1"
                    />
                    <Input
                      type="email"
                      placeholder="Email address"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      onKeyPress={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addExternalApprover();
                        }
                      }}
                      className="flex-1"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={addExternalApprover}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>

              {/* Approvers List */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <Label className="text-base">Approval Chain ({fields.length})</Label>
                </div>

                {fields.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-4">
                    No approvers added yet. Select team members or add external emails above.
                  </p>
                ) : (
                  fields.map((field, index) => {
                    const approver = form.watch(`approvers.${index}`);
                    return (
                      <div key={field.id} className="flex items-center justify-between p-3 border rounded-lg">
                        <div className="flex items-center gap-3">
                          <Badge variant="secondary" className="rounded-full h-6 w-6 p-0 justify-center">
                            {index + 1}
                          </Badge>
                          <div>
                            <div className="font-medium">
                              {approver.name || 'Unnamed Approver'}
                              {index === fields.length - 1 && (
                                <Badge variant="outline" className="ml-2 text-xs">Final</Badge>
                              )}
                            </div>
                            <p className="text-sm text-muted-foreground">{approver.email}</p>
                            <p className="text-xs text-muted-foreground">{approver.role}</p>
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => remove(index)}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Summary */}
              {fields.length > 1 && (
                <div className="bg-muted/50 rounded-lg p-4">
                  <p className="text-sm font-medium mb-2">Approval Flow Summary:</p>
                  <ol className="text-sm text-muted-foreground space-y-1">
                    {fields.map((field, index) => {
                      const approver = form.watch(`approvers.${index}`);
                      return (
                        <li key={field.id} className="flex items-center gap-2">
                          <Badge variant="outline" className="h-5 w-5 p-0 justify-center">
                            {index + 1}
                          </Badge>
                          <span>
                            {approver.name || 'Approver'} ({approver.role || 'Role'})
                            {index === fields.length - 1 && ' - Final Approval'}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
            </div>

            <DialogFooter className="mt-6">
              <Button 
                type="button" 
                variant="outline" 
                onClick={() => handleOpenChange(false)}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? (
                  <>
                    <Spinner className="mr-2 h-4 w-4" />
                    Submitting...
                  </>
                ) : (
                  <>
                    <Send className="mr-2 h-4 w-4" />
                    Submit for Approval
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}