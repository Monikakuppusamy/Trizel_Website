import { NextResponse } from 'next/server';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { enhanceRouteHandler } from '@kit/next/routes';

const CRON_SECRET = process.env.CRON_SECRET;

async function processEmailQueue() {
  const client = getSupabaseServerAdminClient();

  const { data: emails, error } = await client
    .from('email_queue')
    .select('*')
    .is('sent_at', null)
    .limit(10);

  if (error) {
    console.error('Error fetching email queue:', error);
    return { processed: 0, error: error.message };
  }

  if (!emails || emails.length === 0) {
    return { processed: 0, message: 'No emails to process' };
  }

  for (const email of emails) {
    console.log('Processing email:', {
      to: email.to_email,
      subject: email.subject,
      template: (email as any).template,
    });

    await client
      .from('email_queue')
      .update({ sent_at: new Date().toISOString() })
      .eq('id', email.id);
  }

  return { processed: emails.length };
}

export const GET = enhanceRouteHandler(
  async ({ request }) => {
    const authHeader = request.headers.get('authorization');
    const providedSecret = authHeader?.replace('Bearer ', '');

    if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 },
      );
    }

    const result = await processEmailQueue();
    return NextResponse.json(result);
  },
  {
    auth: false,
  },
);