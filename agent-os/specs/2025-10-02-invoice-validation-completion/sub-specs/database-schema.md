# Database Schema

This is the database schema implementation for the spec detailed in @agent-os/specs/2025-10-02-invoice-validation-completion/spec.md

> Created: 2025-10-02
> Version: 1.0.0

## Schema Changes

### Table Modifications

#### Enhancement to existing invoice_attachments table
```sql
-- Add upload source tracking
ALTER TABLE public.invoice_attachments 
ADD COLUMN IF NOT EXISTS upload_source VARCHAR(20) DEFAULT 'email';

-- Add processing status tracking  
ALTER TABLE public.invoice_attachments 
ADD COLUMN IF NOT EXISTS processing_status VARCHAR(20) DEFAULT 'pending';

-- Add processing timestamps
ALTER TABLE public.invoice_attachments 
ADD COLUMN IF NOT EXISTS processing_started_at TIMESTAMPTZ;

ALTER TABLE public.invoice_attachments 
ADD COLUMN IF NOT EXISTS processing_completed_at TIMESTAMPTZ;

-- Add AI extraction results storage
ALTER TABLE public.invoice_attachments 
ADD COLUMN IF NOT EXISTS extraction_results JSONB;

-- Add user confirmation status
ALTER TABLE public.invoice_attachments 
ADD COLUMN IF NOT EXISTS user_confirmed BOOLEAN DEFAULT false;
```

#### New bulk_validation_jobs table
```sql
-- Track bulk validation operations
CREATE TABLE IF NOT EXISTS public.bulk_validation_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES public.accounts(id),
    created_by UUID NOT NULL REFERENCES auth.users(id),
    total_invoices INTEGER NOT NULL,
    completed_invoices INTEGER DEFAULT 0,
    failed_invoices INTEGER DEFAULT 0,
    status VARCHAR(20) DEFAULT 'processing',
    started_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    error_message TEXT,
    metadata JSONB DEFAULT '{}'::jsonb
);
```

#### Enhancement to existing invoices table
```sql
-- Add bulk job reference
ALTER TABLE public.invoices 
ADD COLUMN IF NOT EXISTS bulk_job_id UUID REFERENCES public.bulk_validation_jobs(id);

-- Add processing priority for queue management
ALTER TABLE public.invoices 
ADD COLUMN IF NOT EXISTS processing_priority INTEGER DEFAULT 5;

-- Add extraction confirmation tracking
ALTER TABLE public.invoices 
ADD COLUMN IF NOT EXISTS extraction_confirmed_by UUID REFERENCES auth.users(id);

ALTER TABLE public.invoices 
ADD COLUMN IF NOT EXISTS extraction_confirmed_at TIMESTAMPTZ;
```

### Indexes and Constraints

#### Performance Indexes
```sql
-- Index for bulk job queries
CREATE INDEX IF NOT EXISTS idx_bulk_validation_jobs_account_status 
ON public.bulk_validation_jobs(account_id, status);

-- Index for processing queue priority
CREATE INDEX IF NOT EXISTS idx_invoices_processing_priority 
ON public.invoices(processing_priority, created_at) 
WHERE status = 'processing';

-- Index for upload source queries
CREATE INDEX IF NOT EXISTS idx_invoice_attachments_upload_source 
ON public.invoice_attachments(upload_source, processing_status);
```

#### Data Integrity Constraints
```sql
-- Ensure valid upload sources
ALTER TABLE public.invoice_attachments 
ADD CONSTRAINT valid_upload_source 
CHECK (upload_source IN ('email', 'direct_upload', 'api'));

-- Ensure valid processing status
ALTER TABLE public.invoice_attachments 
ADD CONSTRAINT valid_processing_status 
CHECK (processing_status IN ('pending', 'processing', 'completed', 'failed', 'user_confirmation'));

-- Ensure valid bulk job status
ALTER TABLE public.bulk_validation_jobs 
ADD CONSTRAINT valid_bulk_status 
CHECK (status IN ('processing', 'completed', 'failed', 'cancelled'));
```

### Database Functions

#### Processing Status Management
```sql
-- Function to update processing status with notifications
CREATE OR REPLACE FUNCTION public.update_processing_status(
    p_attachment_id UUID,
    p_status VARCHAR(20),
    p_extraction_results JSONB DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    UPDATE invoice_attachments 
    SET 
        processing_status = p_status,
        extraction_results = COALESCE(p_extraction_results, extraction_results),
        processing_completed_at = CASE 
            WHEN p_status IN ('completed', 'failed') THEN NOW() 
            ELSE processing_completed_at 
        END
    WHERE id = p_attachment_id;
    
    -- Trigger realtime notification
    PERFORM pg_notify('processing_status_change', json_build_object(
        'attachment_id', p_attachment_id,
        'status', p_status
    )::text);
END;
$$;
```

#### Bulk Operation Management
```sql
-- Function to create bulk validation job
CREATE OR REPLACE FUNCTION public.create_bulk_validation_job(
    p_account_id UUID,
    p_invoice_ids UUID[],
    p_created_by UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_job_id UUID;
BEGIN
    -- Create bulk job record
    INSERT INTO bulk_validation_jobs (
        account_id,
        created_by,
        total_invoices,
        metadata
    ) VALUES (
        p_account_id,
        p_created_by,
        array_length(p_invoice_ids, 1),
        json_build_object('invoice_ids', p_invoice_ids)
    ) RETURNING id INTO v_job_id;
    
    -- Update invoices with bulk job reference
    UPDATE invoices 
    SET bulk_job_id = v_job_id,
        processing_priority = 1  -- High priority for bulk operations
    WHERE id = ANY(p_invoice_ids);
    
    RETURN v_job_id;
END;
$$;
```

#### Real-time Notification Triggers
```sql
-- Trigger for processing status changes
CREATE OR REPLACE FUNCTION public.notify_processing_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    -- Notify on status changes
    IF OLD.processing_status IS DISTINCT FROM NEW.processing_status THEN
        PERFORM pg_notify('invoice_processing', json_build_object(
            'attachment_id', NEW.id,
            'invoice_id', NEW.invoice_id,
            'status', NEW.processing_status,
            'account_id', (SELECT account_id FROM invoices WHERE id = NEW.invoice_id)
        )::text);
    END IF;
    
    RETURN NEW;
END;
$$;

-- Create trigger
CREATE TRIGGER processing_status_notification_trigger
    AFTER UPDATE ON public.invoice_attachments
    FOR EACH ROW
    EXECUTE FUNCTION public.notify_processing_change();
```

## Migrations

### Migration Order
1. Add new columns to existing tables (invoice_attachments, invoices)
2. Create new bulk_validation_jobs table
3. Add indexes and constraints
4. Create database functions and triggers
5. Enable RLS policies for new table

### Data Migration Strategy
```sql
-- Backfill existing records with default values
UPDATE public.invoice_attachments 
SET 
    upload_source = 'email',
    processing_status = 'completed',
    user_confirmed = true
WHERE processing_status IS NULL;

-- Set processing priority for existing invoices
UPDATE public.invoices 
SET processing_priority = 5
WHERE processing_priority IS NULL;
```

### RLS Policies for New Table
```sql
-- Enable RLS on bulk_validation_jobs
ALTER TABLE public.bulk_validation_jobs ENABLE ROW LEVEL SECURITY;

-- Users can read bulk jobs for their accounts
CREATE POLICY bulk_validation_jobs_read ON public.bulk_validation_jobs 
FOR SELECT TO authenticated 
USING (public.has_role_on_account(account_id));

-- Users can create bulk jobs for accounts they have permission on
CREATE POLICY bulk_validation_jobs_create ON public.bulk_validation_jobs 
FOR INSERT TO authenticated 
WITH CHECK (
    public.has_permission(auth.uid(), account_id, 'invoices.manage'::app_permissions)
);

-- Only job creators and account owners can update bulk jobs
CREATE POLICY bulk_validation_jobs_update ON public.bulk_validation_jobs 
FOR UPDATE TO authenticated 
USING (
    created_by = auth.uid() OR 
    public.has_permission(auth.uid(), account_id, 'invoices.manage'::app_permissions)
);
```