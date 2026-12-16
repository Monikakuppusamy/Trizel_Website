# Invoice Background Processing

## Overview

To prevent system overload and stack overflow errors, invoice processing has been implemented using a **phased/batched approach** rather than immediate processing during upload.

## Architecture

### Phase 1: Upload
When users upload invoices:
1. Files are uploaded to Supabase Storage
2. Invoice records are created with `status = 'received'`
3. `file_path` is stored in the invoice record
4. **NO immediate Edge Function calls** - prevents concurrent overload

### Phase 2: Background Processing
Invoices are processed in small batches (default: 5 at a time):
1. Background processor finds invoices with `status = 'received'` and `file_path IS NOT NULL`
2. Processes them sequentially (not in parallel)
3. Adds 1-second delay between each invoice
4. Calls the `process-invoice` Edge Function for each invoice

### Phase 3: AI Extraction
The `process-invoice` Edge Function:
1. Downloads file from storage
2. Converts to base64
3. Sends to Gemini AI for extraction
4. Updates invoice with extracted data
5. Sets status to `processing` when extraction completes

### Phase 4: User Confirmation
After AI extraction:
1. Real-time subscription detects status change
2. Extraction confirmation dialog appears
3. User reviews and confirms extracted data
4. Invoice status updates to `validated`

## Manual Triggering

Users can manually trigger batch processing via the "Process Now" button in the UI when there are pending invoices.

## Production Setup: Automated Cron Job

### Option 1: Supabase Cron (Recommended for Supabase Hosting)

Add to your `supabase/migrations/` folder:

```sql
-- Create pg_cron extension (if not already enabled)
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Schedule background processing every 2 minutes
SELECT cron.schedule(
  'process-pending-invoices',
  '*/2 * * * *', -- Every 2 minutes
  $$
  SELECT
    net.http_post(
      url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/process-pending-invoices',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key')
      ),
      body := jsonb_build_object(
        'batchSize', 5
      )
    );
  $$
);
```

**Important:** Replace `YOUR_PROJECT_REF` with your actual Supabase project reference.

### Option 2: External Cron Service (e.g., GitHub Actions, Vercel Cron)

**GitHub Actions Example:**

`.github/workflows/process-invoices.yml`:

```yaml
name: Process Pending Invoices

on:
  schedule:
    # Runs every 2 minutes
    - cron: '*/2 * * * *'
  workflow_dispatch: # Allow manual triggering

jobs:
  process:
    runs-on: ubuntu-latest
    steps:
      - name: Trigger Processing
        run: |
          curl -X POST \
            'https://YOUR_PROJECT_REF.supabase.co/functions/v1/process-pending-invoices' \
            -H 'Content-Type: application/json' \
            -H 'Authorization: Bearer ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}' \
            -d '{"batchSize": 5}'
```

### Option 3: Vercel Cron

Add to `vercel.json`:

```json
{
  "crons": [
    {
      "path": "/api/cron/process-invoices",
      "schedule": "*/2 * * * *"
    }
  ]
}
```

Create API route at `pages/api/cron/process-invoices.ts`:

```typescript
import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  // Verify cron secret
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const supabase = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data, error } = await supabase.functions.invoke(
    'process-pending-invoices',
    {
      body: { batchSize: 5 },
    }
  );

  if (error) {
    return res.status(500).json({ error: error.message });
  }

  return res.status(200).json(data);
}
```

## Monitoring

### Check Pending Invoices

```sql
SELECT COUNT(*)
FROM invoices
WHERE status = 'received'
  AND file_path IS NOT NULL;
```

### Check Processing Status

```sql
SELECT
  status,
  COUNT(*) as count,
  AVG(EXTRACT(EPOCH FROM (NOW() - created_at))) as avg_age_seconds
FROM invoices
WHERE created_at > NOW() - INTERVAL '1 hour'
GROUP BY status
ORDER BY status;
```

### View Failed Invoices

```sql
SELECT
  id,
  file_name,
  status,
  processing_notes,
  created_at
FROM invoices
WHERE status = 'received'
  AND processing_notes LIKE '%failed%'
ORDER BY created_at DESC
LIMIT 20;
```

## Configuration

### Batch Size
Default: 5 invoices per batch

Adjust based on your system capacity:
- **Small deployments:** 3-5 invoices
- **Medium deployments:** 5-10 invoices
- **Large deployments:** 10-20 invoices

### Processing Frequency
Default: Every 2 minutes

Adjust based on your needs:
- **Real-time processing:** Every 1 minute (may increase costs)
- **Standard processing:** Every 2-5 minutes
- **Batch processing:** Every 10-15 minutes (cost-efficient)

## Troubleshooting

### Invoices Stuck in "Received" Status

**Check Edge Function Logs:**
```bash
supabase functions logs process-pending-invoices
```

**Manual Processing:**
```bash
curl -X POST \
  'http://localhost:54321/functions/v1/process-pending-invoices' \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer YOUR_ANON_KEY' \
  -d '{"batchSize": 1}'
```

### Stack Overflow Errors

If you still see stack overflow:
1. **Reduce batch size** to 1-2 invoices
2. **Increase delay** between processing (currently 1 second)
3. **Check database triggers** - ensure no recursive triggers exist
4. **Review Edge Function logs** for specific error location

### High Processing Time

**Optimize:**
1. Reduce batch size
2. Increase processing frequency (run cron more often)
3. Consider upgrading Gemini AI tier for faster responses
4. Check file sizes - large PDFs take longer to process

## Migration from Direct Processing

If you had immediate processing before:

1. **Remove direct Edge Function calls** from upload actions ✅ (Already done)
2. **Set up cron job** for background processing (See Production Setup above)
3. **Add `file_path` column** to invoices table (Already exists)
4. **Update invoice status flow** (Already done)

## Best Practices

1. **Monitor pending queue size** - if it grows beyond 50, increase processing frequency
2. **Set up alerts** for failed invoices (status = 'received' + processing_notes contains 'failed')
3. **Regularly review logs** to identify patterns in failures
4. **Consider user communication** - show estimated processing time based on queue size
5. **Test with various file sizes** - ensure large PDFs (10MB) process without issues

## Future Improvements

1. **Priority Queue:** Process high-priority invoices first
2. **Parallel Processing:** Process multiple invoices in parallel with rate limiting
3. **Retry Logic:** Automatic retry with exponential backoff for failed invoices
4. **User Notifications:** Email/push notifications when processing completes
5. **Analytics Dashboard:** Real-time view of processing metrics
