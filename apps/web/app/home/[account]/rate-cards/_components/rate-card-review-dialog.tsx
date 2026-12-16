'use client';

import { useState, useTransition } from 'react';
import { Button } from '@kit/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@kit/ui/dialog';
import { Textarea } from '@kit/ui/textarea';
import { Label } from '@kit/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import { MessageSquare, Send } from 'lucide-react';
import { toast } from '@kit/ui/sonner';
import { addRateCardCommentAction } from '../_lib/server/rate-card-vendor-actions';
import { useRouter } from 'next/navigation';

interface RateCardReviewDialogProps {
  rateCardId: string;
  accountId: string;
  trigger?: React.ReactNode;
}

export function RateCardReviewDialog({ rateCardId, accountId, trigger }: RateCardReviewDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentType, setCommentType] = useState<'general' | 'revision_request'>('general');
  const [isPending, startTransition] = useTransition();

  const handleSubmit = () => {
    if (!commentText.trim()) {
      toast.error('Please enter a comment');
      return;
    }

    startTransition(async () => {
      try {
        const result = await addRateCardCommentAction({
          rate_card_id: rateCardId,
          account_id: accountId,
          comment_text: commentText,
          comment_type: commentType,
          is_internal: false,
        });

        if (result.success) {
          toast.success(
            commentType === 'revision_request' 
              ? 'Revision request sent' 
              : 'Comment added'
          );
          setOpen(false);
          setCommentText('');
          setCommentType('general');
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to add comment');
        }
      } catch (error) {
        console.error('Error adding comment:', error);
        toast.error('An unexpected error occurred');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline">
            <MessageSquare className="mr-2 h-4 w-4" />
            Add Comment / Review
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Add Comment or Review</DialogTitle>
          <DialogDescription>
            Add a comment or request revisions for this rate card
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="type">Comment Type</Label>
            <Select
              value={commentType}
              onValueChange={(value) => setCommentType(value as 'general' | 'revision_request')}
              disabled={isPending}
            >
              <SelectTrigger id="type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="general">General Comment</SelectItem>
                <SelectItem value="revision_request">Request Revision</SelectItem>
              </SelectContent>
            </Select>
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="comment">
              {commentType === 'revision_request' ? 'Revision Details' : 'Comment'}
            </Label>
            <Textarea
              id="comment"
              placeholder={
                commentType === 'revision_request'
                  ? "Please describe what needs to be revised..."
                  : "Add your comment..."
              }
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              rows={5}
              disabled={isPending}
            />
          </div>
        </div>
        
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={isPending || !commentText.trim()}
          >
            <Send className="mr-2 h-4 w-4" />
            {commentType === 'revision_request' ? 'Request Revision' : 'Send Comment'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}