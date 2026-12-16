
-- Create the status type for email processing
CREATE TYPE public.email_status AS ENUM ('pending', 'processing', 'processed', 'failed');

-- Create the table to store incoming emails
CREATE TABLE public.incoming_emails (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE,
    sender text,
    recipient text,
    subject text,
    body_text text,
    body_html text,
    headers jsonb,
    status public.email_status NOT NULL DEFAULT 'pending',
    received_at timestamptz NOT NULL DEFAULT now(),
    processed_at timestamptz,
    error_message text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Add indexes for performance
CREATE INDEX idx_incoming_emails_account_id ON public.incoming_emails(account_id);
CREATE INDEX idx_incoming_emails_status ON public.incoming_emails(status);

-- Add comments to the table and columns
COMMENT ON TABLE public.incoming_emails IS 'Stores raw incoming emails from various sources before they are processed.';
COMMENT ON COLUMN public.incoming_emails.account_id IS 'The account this email is associated with, derived from the recipient address.';
COMMENT ON COLUMN public.incoming_emails.status IS 'The processing status of the email.';

-- Create the table for email attachments
CREATE TABLE public.email_attachments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    incoming_email_id uuid NOT NULL REFERENCES public.incoming_emails(id) ON DELETE CASCADE,
    file_name text NOT NULL,
    mime_type text NOT NULL,
    size_bytes integer NOT NULL,
    storage_path text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Add indexes for performance
CREATE INDEX idx_email_attachments_incoming_email_id ON public.email_attachments(incoming_email_id);

-- Add comments to the table and columns
COMMENT ON TABLE public.email_attachments IS 'Stores metadata about email attachments and their location in Supabase Storage.';
COMMENT ON COLUMN public.email_attachments.storage_path IS 'The path to the file in the Supabase Storage bucket.';

-- Enable RLS for the new tables
ALTER TABLE public.incoming_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_attachments ENABLE ROW LEVEL SECURITY;

-- RLS Policies for incoming_emails
CREATE POLICY "Allow full access to own account emails"
ON public.incoming_emails
FOR ALL
USING (public.has_role_on_account(account_id));

CREATE POLICY "Allow service_role to bypass RLS"
ON public.incoming_emails
FOR ALL
USING (auth.role() = 'service_role');

-- RLS Policies for email_attachments
CREATE POLICY "Allow full access to attachments of own account emails"
ON public.email_attachments
FOR ALL
USING (
  EXISTS (
    SELECT 1
    FROM public.incoming_emails
    WHERE
      id = email_attachments.incoming_email_id AND
      public.has_role_on_account(incoming_emails.account_id)
  )
);

CREATE POLICY "Allow service_role to bypass RLS on attachments"
ON public.email_attachments
FOR ALL
USING (auth.role() = 'service_role');

-- Create a trigger to update the updated_at timestamp
CREATE OR REPLACE FUNCTION public.set_current_timestamp_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_incoming_emails_updated_at
BEFORE UPDATE ON public.incoming_emails
FOR EACH ROW
EXECUTE FUNCTION public.set_current_timestamp_updated_at();
