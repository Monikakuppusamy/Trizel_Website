'use client';

import { useState, useTransition } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Mail, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from '@kit/ui/sonner';
import { getSupabaseClient } from '@kit/supabase/client';
import { Database } from '~/lib/database.types';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Label } from '@kit/ui/label';
import { Input } from '@kit/ui/input';
import { Textarea } from '@kit/ui/textarea';
import { Switch } from '@kit/ui/switch';
import { Badge } from '@kit/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@kit/ui/accordion';

type EmailSequence = Database['public']['Tables']['usage_email_sequences']['Row'];
type EmailPreference = Database['public']['Tables']['customer_email_preferences']['Row'];

interface EmailPreferencesProps {
  accountId: string;
}

export function EmailPreferences({ accountId }: EmailPreferencesProps) {
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const [editingPreference, setEditingPreference] = useState<string | null>(null);
  const [additionalEmail, setAdditionalEmail] = useState('');
  const [isPending, startTransition] = useTransition();

  // Fetch email sequences
  const { data: sequences = [], isLoading: sequencesLoading } = useQuery({
    queryKey: ['email-sequences'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('usage_email_sequences')
        .select('*')
        .eq('is_active', true)
        .order('trigger_type', { ascending: true })
        .order('threshold_percentage', { ascending: true });

      if (error) throw error;
      return data;
    },
  });

  // Fetch customer preferences
  const { data: preferences = [], isLoading: preferencesLoading } = useQuery({
    queryKey: ['email-preferences', accountId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('customer_email_preferences')
        .select('*')
        .eq('account_id', accountId);

      if (error) throw error;
      return data;
    },
  });

  // Get preference for a specific sequence
  const getPreference = (sequenceId: string) => {
    return preferences.find(p => p.email_sequence_id === sequenceId);
  };

  // Save preference mutation
  const savePreferenceMutation = useMutation({
    mutationFn: async ({
      sequenceId,
      data,
    }: {
      sequenceId: string;
      data: Partial<EmailPreference>;
    }) => {
      const existing = getPreference(sequenceId);
      
      if (existing) {
        const { error } = await supabase
          .from('customer_email_preferences')
          .update({
            ...data,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existing.id);
          
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('customer_email_preferences')
          .insert({
            account_id: accountId,
            email_sequence_id: sequenceId,
            ...data,
          });
          
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['email-preferences', accountId] });
      toast.success('Email preferences saved');
      setEditingPreference(null);
    },
    onError: () => {
      toast.error('Failed to save preferences');
    },
  });

  // Group sequences by type
  const groupedSequences = sequences.reduce((acc, seq) => {
    const type = seq.trigger_type;
    if (!acc[type]) acc[type] = [];
    acc[type].push(seq);
    return acc;
  }, {} as Record<string, EmailSequence[]>);

  const triggerTypeLabels = {
    usage_threshold: 'Usage Alerts',
    overage: 'Overage Notifications',
    billing_cycle: 'Billing Summaries',
  };

  if (sequencesLoading || preferencesLoading) {
    return <div>Loading email preferences...</div>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Mail className="h-5 w-5" />
          Email Notification Preferences
        </CardTitle>
        <CardDescription>
          Customize how you receive usage alerts and billing notifications
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="preferences" className="space-y-4">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="preferences">Notification Settings</TabsTrigger>
            <TabsTrigger value="recipients">Recipients</TabsTrigger>
          </TabsList>

          <TabsContent value="preferences" className="space-y-4">
            {Object.entries(groupedSequences).map(([type, typeSequences]) => (
              <div key={type} className="space-y-2">
                <h3 className="text-lg font-medium">
                  {triggerTypeLabels[type as keyof typeof triggerTypeLabels]}
                </h3>
                
                <Accordion type="single" collapsible className="w-full">
                  {typeSequences.map((sequence) => {
                    const preference = getPreference(sequence.id);
                    const isEditing = editingPreference === sequence.id;
                    const isEnabled = preference?.is_enabled ?? true;

                    return (
                      <AccordionItem key={sequence.id} value={sequence.id}>
                        <AccordionTrigger className="hover:no-underline">
                          <div className="flex items-center justify-between w-full pr-4">
                            <div className="flex items-center gap-3">
                              <Switch
                                checked={isEnabled}
                                onCheckedChange={(checked) => {
                                  startTransition(() => {
                                    savePreferenceMutation.mutate({
                                      sequenceId: sequence.id,
                                      data: { is_enabled: checked },
                                    });
                                  });
                                }}
                                onClick={(e) => e.stopPropagation()}
                              />
                              <span className="font-medium">{sequence.name}</span>
                            </div>
                            {preference?.custom_subject && (
                              <Badge variant="secondary">Customized</Badge>
                            )}
                          </div>
                        </AccordionTrigger>
                        <AccordionContent className="space-y-4 pt-4">
                          <p className="text-sm text-muted-foreground">
                            {sequence.description}
                          </p>

                          {isEditing ? (
                            <div className="space-y-4">
                              <div className="space-y-2">
                                <Label>Custom Subject (optional)</Label>
                                <Input
                                  id={`subject-${sequence.id}`}
                                  defaultValue={preference?.custom_subject || ''}
                                  placeholder={sequence.email_subject}
                                />
                                <p className="text-xs text-muted-foreground">
                                  Leave empty to use default template
                                </p>
                              </div>

                              <div className="space-y-2">
                                <Label>Custom Email Template (optional)</Label>
                                <Textarea
                                  id={`template-${sequence.id}`}
                                  rows={6}
                                  defaultValue={preference?.custom_template || ''}
                                  placeholder={sequence.email_template}
                                />
                                <p className="text-xs text-muted-foreground">
                                  Available variables: {'{{customer_name}}'}, {'{{metric}}'}, 
                                  {'{{current_usage}}'}, {'{{limit}}'}, {'{{unit}}'}
                                </p>
                              </div>

                              <div className="space-y-2">
                                <Label>Reply-To Email (optional)</Label>
                                <Input
                                  id={`replyto-${sequence.id}`}
                                  type="email"
                                  defaultValue={preference?.reply_to_email || ''}
                                  placeholder="support@yourcompany.com"
                                />
                              </div>

                              <div className="flex gap-2">
                                <Button
                                  size="sm"
                                  onClick={() => {
                                    const subject = (document.getElementById(`subject-${sequence.id}`) as HTMLInputElement)?.value;
                                    const template = (document.getElementById(`template-${sequence.id}`) as HTMLTextAreaElement)?.value;
                                    const replyTo = (document.getElementById(`replyto-${sequence.id}`) as HTMLInputElement)?.value;

                                    savePreferenceMutation.mutate({
                                      sequenceId: sequence.id,
                                      data: {
                                        custom_subject: subject || null,
                                        custom_template: template || null,
                                        reply_to_email: replyTo || null,
                                      },
                                    });
                                  }}
                                  disabled={isPending}
                                >
                                  <Save className="h-4 w-4 mr-2" />
                                  Save Customization
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setEditingPreference(null)}
                                >
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-4">
                              <div className="space-y-2">
                                <p className="text-sm font-medium">Subject:</p>
                                <p className="text-sm text-muted-foreground">
                                  {preference?.custom_subject || sequence.email_subject}
                                </p>
                              </div>

                              <div className="space-y-2">
                                <p className="text-sm font-medium">Template Preview:</p>
                                <pre className="text-sm text-muted-foreground whitespace-pre-wrap bg-muted p-3 rounded">
                                  {(preference?.custom_template || sequence.email_template).slice(0, 200)}...
                                </pre>
                              </div>

                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setEditingPreference(sequence.id)}
                              >
                                Customize Template
                              </Button>
                            </div>
                          )}
                        </AccordionContent>
                      </AccordionItem>
                    );
                  })}
                </Accordion>
              </div>
            ))}
          </TabsContent>

          <TabsContent value="recipients" className="space-y-4">
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-medium mb-2">Additional Recipients</h3>
                <p className="text-sm text-muted-foreground mb-4">
                  Add email addresses that should receive all usage and billing notifications
                </p>
              </div>

              {/* Global preferences */}
              {(() => {
                const globalPref = preferences.find(p => !p.email_sequence_id);
                const recipients = globalPref?.additional_recipients || [];

                return (
                  <div className="space-y-4">
                    {recipients.map((email, index) => (
                      <div key={index} className="flex items-center gap-2">
                        <Input value={email} readOnly />
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => {
                            const newRecipients = recipients.filter((_, i) => i !== index);
                            savePreferenceMutation.mutate({
                              sequenceId: '',
                              data: {
                                additional_recipients: newRecipients,
                              },
                            });
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}

                    <div className="flex items-center gap-2">
                      <Input
                        type="email"
                        placeholder="additional@email.com"
                        value={additionalEmail}
                        onChange={(e) => setAdditionalEmail(e.target.value)}
                      />
                      <Button
                        onClick={() => {
                          if (additionalEmail && additionalEmail.includes('@')) {
                            const newRecipients = [...recipients, additionalEmail];
                            savePreferenceMutation.mutate({
                              sequenceId: '',
                              data: {
                                additional_recipients: newRecipients,
                              },
                            });
                            setAdditionalEmail('');
                          }
                        }}
                        disabled={!additionalEmail || isPending}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add
                      </Button>
                    </div>
                  </div>
                );
              })()}
            </div>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}