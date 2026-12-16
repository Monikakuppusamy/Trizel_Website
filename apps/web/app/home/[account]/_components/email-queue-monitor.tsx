'use client';

import { useEffect, useState } from 'react';
import { Mail, ExternalLink } from 'lucide-react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { If } from '@kit/ui/if';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

interface EmailQueueItem {
  id: string;
  to_email: string;
  to_name: string;
  subject: string;
  template: string;
  template_data: any;
  sent_at: string | null;
  created_at: string;
}

export function EmailQueueMonitor() {
  const [emails, setEmails] = useState<EmailQueueItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const supabase = useSupabase();

  useEffect(() => {
    loadEmails();
    
    // Subscribe to real-time updates
    const subscription = supabase
      .channel('email_queue_changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'email_queue'
        },
        () => {
          loadEmails();
        }
      )
      .subscribe();

    return () => {
      subscription.unsubscribe();
    };
  }, [supabase]);

  const loadEmails = async () => {
    const { data } = await supabase
      .from('email_queue')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(10);
    
    if (data) {
      setEmails(data as any);
    }
  };

  const processQueue = async () => {
    setIsProcessing(true);
    try {
      const response = await fetch('/api/process-email-queue');
      const result = await response.json();
      console.log('Process result:', result);
      await loadEmails();
    } catch (error) {
      console.error('Error processing queue:', error);
    } finally {
      setIsProcessing(false);
    }
  };

  const pendingEmails = emails.filter(e => !e.sent_at);

  if (process.env.NODE_ENV !== 'development') {
    return null;
  }

  return (
    <Card className="mt-6">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Mail className="h-5 w-5" />
              Email Queue (Dev Only)
            </CardTitle>
            <CardDescription>
              Monitor email notifications in development
            </CardDescription>
          </div>
          <Button 
            onClick={processQueue} 
            disabled={isProcessing || pendingEmails.length === 0}
            size="sm"
          >
            Process Queue ({pendingEmails.length})
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <If condition={emails.length === 0}>
          <p className="text-sm text-muted-foreground">No emails in queue</p>
        </If>
        
        <div className="space-y-3">
          {emails.map((email) => (
            <div 
              key={email.id} 
              className="flex items-start justify-between border rounded-lg p-3"
            >
              <div className="space-y-1 flex-1">
                <div className="flex items-center gap-2">
                  <p className="font-medium text-sm">{email.subject}</p>
                  <Badge variant={email.sent_at ? "outline" : "default"} className="text-xs">
                    {email.sent_at ? 'Sent' : 'Pending'}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  To: {email.to_name} ({email.to_email})
                </p>
                {email.template === 'rate_card_approval' && email.template_data?.approval_url && (
                  <div className="mt-2">
                    <a 
                      href={email.template_data.approval_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-primary hover:underline flex items-center gap-1"
                    >
                      Open Approval Link
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
        
        <If condition={pendingEmails.length > 0}>
          <Alert className="mt-4">
            <AlertDescription className="text-xs">
              In production, emails would be sent automatically. Click &quot;Process Queue&quot; to simulate sending.
            </AlertDescription>
          </Alert>
        </If>
      </CardContent>
    </Card>
  );
}