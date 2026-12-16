'use client';

import { useState, useTransition, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { GitBranch, Users, AlertTriangle, CheckCircle } from 'lucide-react';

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
import { Textarea } from '@kit/ui/textarea';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';
import { Badge } from '@kit/ui/badge';
import { RadioGroup, RadioGroupItem } from '@kit/ui/radio-group';
import { Checkbox } from '@kit/ui/checkbox';
import { Alert, AlertDescription } from '@kit/ui/alert';

import { 
  checkTemplateVersioningNeeds,
  createTemplateVersionAction,
  createIndividualVersionAction 
} from '../_lib/server/rate-card-vendor-actions';

interface VersioningInfo {
  needsVersioning: boolean;
  reason: string;
  isTemplate: boolean;
  approvedAssignments: Array<{
    id: string;
    name: string;
    customerName: string;
    customerId?: string;
  }>;
  templateStatus?: string;
}

interface EnhancedVersionDialogProps {
  rateCardId: string;
  rateCardName: string;
  accountSlug: string;
  isTemplate?: boolean;
  approvalStatus?: string;
  trigger?: React.ReactNode;
}

export function EnhancedVersionDialog({
  rateCardId,
  rateCardName,
  accountSlug,
  isTemplate = false,
  approvalStatus = 'draft',
  trigger,
}: EnhancedVersionDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [versionNotes, setVersionNotes] = useState('');
  const [isPending, startTransition] = useTransition();
  const [versioningInfo, setVersioningInfo] = useState<VersioningInfo | null>(null);
  const [updateStrategy, setUpdateStrategy] = useState<'template_only' | 'all_assignments' | 'selected_assignments'>('template_only');
  const [selectedAssignments, setSelectedAssignments] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  // Load versioning information when dialog opens
  useEffect(() => {
    if (open) {
      setLoading(true);
      startTransition(async () => {
        try {
          const info = await checkTemplateVersioningNeeds(rateCardId);
          setVersioningInfo(info as VersioningInfo);
          
          // Set default strategy based on template status
          if (info.isTemplate && info.approvedAssignments.length > 0) {
            setUpdateStrategy('template_only');
          }
        } catch (error) {
          console.error('Error loading versioning info:', error);
          toast.error('Failed to load versioning information');
        } finally {
          setLoading(false);
        }
      });
    }
  }, [open, rateCardId]);

  const handleCreateVersion = () => {
    if (!versioningInfo) return;

    startTransition(async () => {
      try {
        let result;
        
        if (versioningInfo.isTemplate) {
          // Use enhanced template versioning
          result = await createTemplateVersionAction({
            template_rate_card_id: rateCardId,
            version_notes: versionNotes,
            update_strategy: updateStrategy,
            selected_assignment_ids: updateStrategy === 'selected_assignments' ? selectedAssignments : undefined,
            preserve_custom_changes: true
          });
        } else {
          // Use individual versioning for assignments
          result = await createIndividualVersionAction({
            rate_card_id: rateCardId,
            version_notes: versionNotes,
            change_type: 'general_update'
          });
        }

        if (result.success) {
          const resultData = result.data as any;
          const newVersionId = versioningInfo.isTemplate
            ? resultData?.newTemplateVersionId
            : resultData?.newVersionId;

          toast.success('New version created successfully');

          if (versioningInfo.isTemplate && resultData?.assignmentResults) {
            const updated = resultData.updatedAssignments || 0;
            const failed = resultData.failedAssignments || 0;
            
            if (updated > 0) {
              toast.success(`Updated ${updated} customer assignment${updated !== 1 ? 's' : ''}`);
            }
            if (failed > 0) {
              toast.error(`Failed to update ${failed} assignment${failed !== 1 ? 's' : ''}`);
            }
          }
          
          setOpen(false);
          
          if (newVersionId) {
            router.push(`/home/${accountSlug}/rate-cards/${newVersionId}/edit`);
          }
        } else {
          toast.error(result.error || 'Failed to create new version');
        }
      } catch (error) {
        console.error('Error creating version:', error);
        toast.error('An unexpected error occurred');
      }
    });
  };

  const handleAssignmentSelection = (assignmentId: string, checked: boolean) => {
    setSelectedAssignments(prev => 
      checked 
        ? [...prev, assignmentId]
        : prev.filter(id => id !== assignmentId)
    );
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button>
            <GitBranch className="mr-2 h-4 w-4" />
            Create New Version
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[600px] max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitBranch className="h-5 w-5" />
            Create New Version
          </DialogTitle>
          <DialogDescription>
            {versioningInfo?.isTemplate 
              ? "Create a new version of this template and optionally update customer assignments"
              : "Create a new version to make changes to this approved rate card"
            }
          </DialogDescription>
        </DialogHeader>
        
        {loading || !versioningInfo ? (
          <div className="py-8 text-center">
            <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full mx-auto mb-4"></div>
            <p className="text-muted-foreground">Loading versioning information...</p>
          </div>
        ) : (
          <div className="space-y-6 py-4">
            {/* Versioning Status */}
            <Alert>
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                <strong>Current Status:</strong> {versioningInfo.reason}
                {versioningInfo.isTemplate && versioningInfo.templateStatus && (
                  <div className="mt-1">
                    <Badge variant={versioningInfo.templateStatus === 'approved' ? 'default' : 'secondary'}>
                      Template: {versioningInfo.templateStatus}
                    </Badge>
                  </div>
                )}
              </AlertDescription>
            </Alert>

            {/* Template-specific options */}
            {versioningInfo.isTemplate && versioningInfo.approvedAssignments.length > 0 && (
              <div className="space-y-4">
                <div>
                  <Label className="text-base font-medium">Update Strategy</Label>
                  <p className="text-sm text-muted-foreground mb-3">
                    Choose how to handle customer assignments when creating the new template version.
                  </p>
                  
                  <RadioGroup value={updateStrategy} onValueChange={(value) => setUpdateStrategy(value as 'template_only' | 'all_assignments' | 'selected_assignments')}>
                    <div className="flex items-center space-x-2">
                      <RadioGroupItem value="template_only" id="template_only" />
                      <Label htmlFor="template_only" className="font-normal">
                        Template only - Don&apos;t update customer assignments
                      </Label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <RadioGroupItem value="all_assignments" id="all_assignments" />
                      <Label htmlFor="all_assignments" className="font-normal">
                        Update all approved customer assignments ({versioningInfo.approvedAssignments.length})
                      </Label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <RadioGroupItem value="selected_assignments" id="selected_assignments" />
                      <Label htmlFor="selected_assignments" className="font-normal">
                        Update selected customer assignments
                      </Label>
                    </div>
                  </RadioGroup>
                </div>

                {/* Assignment selection */}
                {updateStrategy === 'selected_assignments' && (
                  <div className="space-y-3">
                    <Label className="text-sm font-medium">Select Customer Assignments to Update:</Label>
                    <div className="space-y-2 max-h-32 overflow-y-auto border rounded-md p-3">
                      {versioningInfo.approvedAssignments.map((assignment) => (
                        <div key={assignment.id} className="flex items-center space-x-2">
                          <Checkbox
                            id={assignment.id}
                            checked={selectedAssignments.includes(assignment.id)}
                            onCheckedChange={(checked) => handleAssignmentSelection(assignment.id, checked as boolean)}
                          />
                          <Label htmlFor={assignment.id} className="text-sm font-normal">
                            <span className="font-medium">{assignment.customerName}</span>
                            <span className="text-muted-foreground"> - {assignment.name}</span>
                          </Label>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Update strategy warning */}
                {updateStrategy !== 'template_only' && (
                  <Alert>
                    <CheckCircle className="h-4 w-4" />
                    <AlertDescription>
                      {updateStrategy === 'all_assignments' 
                        ? `All ${versioningInfo.approvedAssignments.length} approved customer assignment(s) will get new versions.`
                        : `${selectedAssignments.length} selected assignment(s) will get new versions.`
                      }
                      <br />
                      <strong>Note:</strong> This creates new draft versions for customers to review and approve.
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            )}

            {/* Version Notes */}
            <div className="space-y-2">
              <Label htmlFor="version-notes">
                Version Notes {versioningInfo.isTemplate ? '(Template)' : ''}
              </Label>
              <Textarea
                id="version-notes"
                placeholder={versioningInfo.isTemplate 
                  ? "Describe the changes you're making to this template..."
                  : "Describe what changes you plan to make in this version..."
                }
                value={versionNotes}
                onChange={(e) => setVersionNotes(e.target.value)}
                className="min-h-[80px]"
              />
            </div>

            {/* Process explanation */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">What will happen:</Label>
              <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground">
                <li>Create a new draft version of this rate card</li>
                <li>Copy all lane pairs and charges to the new version</li>
                <li>Allow you to make changes without affecting the current version</li>
                {versioningInfo.isTemplate && updateStrategy !== 'template_only' && (
                  <li>Create new draft versions for selected customer assignments</li>
                )}
                <li>Require approval once changes are complete</li>
              </ul>
            </div>
          </div>
        )}
        
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button 
            onClick={handleCreateVersion} 
            disabled={isPending || loading || !versioningInfo}
          >
            {isPending ? 'Creating...' : 'Create Version & Edit'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}