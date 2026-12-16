'use client';

import { useState, useTransition, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle, XCircle, FileText, Download, Eye } from 'lucide-react';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Label } from '@kit/ui/label';
import { Textarea } from '@kit/ui/textarea';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';
import { Badge } from '@kit/ui/badge';

interface DocumentReviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  document: {
    id: string;
    document_name: string;
    document_type: string;
    file_name: string;
    status: string;
    storage_path?: string;
  };
}

export function DocumentReviewDialog({
  open,
  onOpenChange,
  document,
}: DocumentReviewDialogProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [notes, setNotes] = useState('');
  const [action, setAction] = useState<'verify' | 'reject' | null>(null);
  const [downloadState, setDownloadState] = useState<'idle' | 'downloading' | 'previewing'>('idle');
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  const handleReview = () => {
    if (!action) return;

    startTransition(async () => {
      try {
        const { reviewDocumentAction } = await import('../../../_lib/server/document-actions');
        
        await reviewDocumentAction({
          documentId: document.id,
          status: action === 'verify' ? 'verified' : 'rejected',
          notes,
        });

        toast.success(
          action === 'verify' 
            ? 'Document verified successfully' 
            : 'Document rejected'
        );
        
        onOpenChange(false);
        router.refresh();
      } catch (error) {
        toast.error('Failed to review document');
      }
    });
  };

  const handleDownload = () => {
    if (!isClient || downloadState !== 'idle') return;
    
    setDownloadState('downloading');
    
    // Simple approach - just navigate to the download URL
    // The browser will handle the download based on content-disposition header
    const downloadUrl = `/api/admin/documents/${document.id}/download`;
    
    if (typeof window !== 'undefined') {
      window.location.href = downloadUrl;
      
      // Reset state after a delay
      setTimeout(() => {
        setDownloadState('idle');
        toast.success('Download started');
      }, 1000);
    }
  };

  const handlePreview = () => {
    if (!isClient || downloadState !== 'idle') return;
    
    setDownloadState('previewing');
    
    try {
      // For preview, open in new tab
      const previewUrl = `/api/admin/documents/${document.id}/preview`;
      
      if (typeof window !== 'undefined') {
        window.open(previewUrl, '_blank');
        
        setTimeout(() => {
          setDownloadState('idle');
        }, 500);
      }
    } catch (error) {
      console.error('Preview error:', error);
      toast.error('Failed to preview document');
      setDownloadState('idle');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Review Document</DialogTitle>
          <DialogDescription>
            Review and verify the uploaded document
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Document Information</Label>
            <div className="rounded-lg border p-4 space-y-2">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium">{document.document_name}</span>
              </div>
              <p className="text-sm text-muted-foreground">
                Type: {document.document_type.replace(/_/g, ' ')}
              </p>
              <p className="text-sm text-muted-foreground">
                File: {document.file_name}
              </p>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                Current Status: 
                <Badge 
                  variant={
                    document.status === 'verified' ? 'default' :
                    document.status === 'rejected' ? 'destructive' :
                    'secondary'
                  }
                >
                  {document.status}
                </Badge>
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleDownload}
              disabled={downloadState !== 'idle' || isPending}
              className="flex-1"
            >
              {downloadState === 'downloading' ? (
                <>
                  <Spinner className="mr-2 h-4 w-4" />
                  Loading...
                </>
              ) : (
                <>
                  <Download className="mr-2 h-4 w-4" />
                  Download
                </>
              )}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handlePreview}
              disabled={downloadState !== 'idle' || isPending}
              className="flex-1"
            >
              {downloadState === 'previewing' ? (
                <>
                  <Spinner className="mr-2 h-4 w-4" />
                  Loading...
                </>
              ) : (
                <>
                  <Eye className="mr-2 h-4 w-4" />
                  Preview
                </>
              )}
            </Button>
          </div>

          <div className="space-y-2">
            <Label htmlFor="notes">Review Notes (Optional)</Label>
            <Textarea
              id="notes"
              placeholder="Add any notes about this document..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
            />
          </div>

          <div className="flex gap-2">
            <Button
              variant={action === 'verify' ? 'default' : 'outline'}
              className="flex-1"
              onClick={() => setAction('verify')}
            >
              <CheckCircle className="mr-2 h-4 w-4" />
              Verify Document
            </Button>
            <Button
              variant={action === 'reject' ? 'destructive' : 'outline'}
              className="flex-1"
              onClick={() => setAction('reject')}
            >
              <XCircle className="mr-2 h-4 w-4" />
              Reject Document
            </Button>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            onClick={handleReview}
            disabled={isPending || !action}
          >
            {isPending ? (
              <>
                <Spinner className="mr-2 h-4 w-4" />
                Processing...
              </>
            ) : (
              'Confirm Review'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}