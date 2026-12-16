-- Add parent_comment_id column for Reddit-style threaded replies on tasks.
-- Replies to tasks reference the task comment's ID as the parent.
ALTER TABLE public.invoice_comments
ADD COLUMN IF NOT EXISTS parent_comment_id uuid REFERENCES public.invoice_comments(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS ix_invoice_comments_parent ON public.invoice_comments(parent_comment_id);
