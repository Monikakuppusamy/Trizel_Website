'use client';

import { useState, useCallback, useRef, useTransition, useEffect, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { toast } from '@kit/ui/sonner';
import {
  Upload,
  FileText,
  X,
  CheckCircle,
  AlertCircle,
  Loader2,
  Plus,
  Mail
} from 'lucide-react';
import { InvoiceCsvUpload } from './invoice-csv-upload';
import { uploadInvoiceFilesAction, retryProcessingAction } from '../_lib/server/upload-actions';
import { triggerBackgroundProcessingAction, getPendingInvoicesCountAction } from '../_lib/server/background-processing-actions';
import { useMultipleInvoicesRealtime } from '../_lib/hooks/use-invoice-realtime';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import { EMAIL_INGEST_DOMAIN } from '~/lib/env/email-domain';

interface UploadedFile {
  id: string;
  file: File;
  status: 'uploading' | 'processing' | 'completed' | 'error';
  progress: number;
  errorMessage?: string;
  invoiceId?: string;
}

interface InvoiceUploadSectionProps {
  accountId: string;
  accountSlug: string; // Added accountSlug prop
  onUploadComplete?: (files: UploadedFile[]) => void;
}

// Simple Progress Component
function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={`bg-secondary relative h-2 w-full overflow-hidden rounded-full ${className || ''}`}>
      <div 
        className="bg-primary h-full transition-all duration-300 ease-in-out"
        style={{ width: `${value}%` }}
      />
    </div>
  );
}

export function InvoiceUploadSection({ accountId, accountSlug, onUploadComplete }: InvoiceUploadSectionProps) {
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [isDragActive, setIsDragActive] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [isProcessing, setIsProcessing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const notifiedCompletions = useRef<Set<string>>(new Set()); // Track which invoices we've notified about
  const supabase = useSupabase();

  // Get invoice IDs for realtime tracking
  const invoiceIds = uploadedFiles
    .filter((f) => f.invoiceId)
    .map((f) => f.invoiceId!);

  console.log('[Upload] Uploaded files:', uploadedFiles.map(f => ({
    id: f.id,
    fileName: f.file.name,
    status: f.status,
    invoiceId: f.invoiceId
  })));
  console.log('[Upload] Invoice IDs for realtime tracking:', invoiceIds);

  // Subscribe to real-time updates for all uploaded invoices
  const { statuses, isConnected } = useMultipleInvoicesRealtime(invoiceIds, accountId);

  console.log('[Upload] Realtime connection status:', isConnected, 'Statuses map size:', statuses.size);

  // Check for pending invoices on mount and after uploads
  useEffect(() => {
    const checkPending = async () => {
      try {
        const result = await getPendingInvoicesCountAction({ accountId });
        if (result.success) {
          setPendingCount(result.pendingCount);
        }
      } catch (error) {
        console.error('Failed to get pending count:', error);
      }
    };

    checkPending();

    // Recheck every 10 seconds
    const interval = setInterval(checkPending, 10000);
    return () => clearInterval(interval);
  }, [accountId, uploadedFiles.length]);

  // Polling fallback: Check invoice statuses every 3 seconds for processing invoices
  useEffect(() => {
    const processingInvoices = uploadedFiles.filter(
      f => f.status === 'processing' && f.invoiceId
    );

    if (processingInvoices.length === 0) {
      console.log('[Upload] No processing invoices, polling disabled');
      return;
    }

    console.log('[Upload] Starting polling for', processingInvoices.length, 'processing invoices');

    const pollStatuses = async () => {
      const invoiceIds = processingInvoices.map(f => f.invoiceId!);
      console.log('[Upload] Polling statuses for:', invoiceIds);

      try {
        const { data, error } = await supabase
          .from('invoices')
          .select('id, status, processing_notes, extracted_data')
          .in('id', invoiceIds)
          .eq('account_id', accountId);

        if (error) {
          console.error('[Upload] Polling error:', error);
          return;
        }

        if (data) {
          console.log('[Upload] Polled data:', data.map(inv => ({
            id: inv.id,
            status: inv.status,
            hasExtractedData: !!inv.extracted_data && Object.keys(inv.extracted_data).length > 0
          })));

          // Directly update uploadedFiles based on polled data
          // This bypasses the real-time hook's Map and ensures React detects changes
          setUploadedFiles(prev => prev.map(file => {
            if (!file.invoiceId) return file;

            const polledInvoice = data.find(inv => inv.id === file.invoiceId);
            if (!polledInvoice) return file;

            const hasExtractedData = polledInvoice.extracted_data &&
              typeof polledInvoice.extracted_data === 'object' &&
              Object.keys(polledInvoice.extracted_data).length > 0;

            let newStatus: UploadedFile['status'] = file.status;

            if (polledInvoice.status === 'processing' && hasExtractedData) {
              console.log('[Upload] Poll detected completion for:', file.invoiceId);
              newStatus = 'completed';
            } else if (polledInvoice.status === 'processing') {
              newStatus = 'processing';
            } else if (polledInvoice.status === 'extracted') {
              // Phase 50-18 introduced `extracted` as the post-AI / pre-validation
              // state. Edge fns now write this on extraction completion. Without
              // a branch here the mapper falls through and the UI stays stuck on
              // 'processing' until the user refreshes the page.
              console.log('[Upload] Poll detected extracted status for:', file.invoiceId);
              newStatus = 'completed';
            } else if (polledInvoice.status === 'validated' || polledInvoice.status === 'approved') {
              newStatus = 'completed';
            } else if (polledInvoice.status === 'discrepancy_found' || polledInvoice.status === 'disputed') {
              newStatus = 'error';
            }

            if (newStatus !== file.status) {
              console.log('[Upload] Updating file status from', file.status, 'to', newStatus, 'for', file.invoiceId);
              return {
                ...file,
                status: newStatus,
                progress: newStatus === 'completed' ? 100 : file.progress,
                errorMessage: polledInvoice.processing_notes || file.errorMessage,
              };
            }

            return file;
          }));
        }
      } catch (error) {
        console.error('[Upload] Polling error:', error);
      }
    };

    // Poll immediately, then every 3 seconds
    pollStatuses();
    const pollInterval = setInterval(pollStatuses, 3000);

    return () => {
      console.log('[Upload] Stopping polling');
      clearInterval(pollInterval);
    };
  }, [uploadedFiles.filter(f => f.status === 'processing').length, supabase, accountId, statuses]);

  // Update file statuses based on real-time updates
  useEffect(() => {
    if (statuses.size === 0) {
      console.log('[Upload] No statuses in map yet');
      return;
    }

    console.log('[Upload] Processing status updates, map size:', statuses.size);

    setUploadedFiles((prev) => {
      const updatedFiles = prev.map((file) => {
        if (!file.invoiceId) return file;

        const realtimeStatus = statuses.get(file.invoiceId);
        if (!realtimeStatus) {
          console.log('[Upload] No realtime status found for invoice:', file.invoiceId);
          return file;
        }

        // Map database status to file status
        // Valid statuses: 'received', 'processing', 'extracted', 'validated', 'discrepancy_found', 'approved', 'disputed', 'paid'
        let newStatus: UploadedFile['status'] = file.status;

        // If invoice has extracted_data, extraction is complete (even if status is still 'processing')
        const hasExtractedData = realtimeStatus.extracted_data &&
          typeof realtimeStatus.extracted_data === 'object' &&
          Object.keys(realtimeStatus.extracted_data).length > 0;

        console.log('[Upload] Checking invoice:', {
          invoiceId: file.invoiceId,
          currentStatus: file.status,
          dbStatus: realtimeStatus.status,
          hasExtractedData,
          extractedDataKeys: realtimeStatus.extracted_data ? Object.keys(realtimeStatus.extracted_data) : []
        });

        if (realtimeStatus.status === 'processing' && hasExtractedData) {
          // Extraction complete, ready for confirmation - show as completed in upload progress
          console.log('[Upload] Marking as completed (has extracted data):', file.invoiceId);
          newStatus = 'completed';
        } else if (realtimeStatus.status === 'processing') {
          // Still being processed (no extracted_data yet)
          console.log('[Upload] Still processing (no extracted data yet):', file.invoiceId);
          newStatus = 'processing';
        } else if (realtimeStatus.status === 'extracted') {
          // Phase 50-18: `extracted` = AI complete, awaiting validation cron.
          // Without this branch the realtime mapper falls through, leaving the
          // upload UI stuck on 'processing' until the user refreshes.
          console.log('[Upload] Realtime detected extracted status for:', file.invoiceId);
          newStatus = 'completed';
        } else if (realtimeStatus.status === 'validated' || realtimeStatus.status === 'approved') {
          newStatus = 'completed';
        } else if (realtimeStatus.status === 'discrepancy_found' || realtimeStatus.status === 'disputed') {
          newStatus = 'error';
        }

        return {
          ...file,
          status: newStatus,
          progress: newStatus === 'completed' ? 100 : file.progress,
          errorMessage: realtimeStatus.processing_notes || file.errorMessage,
        };
      });

      return updatedFiles;
    });
  }, [statuses]);

  // Auto-hide upload progress when all uploads complete successfully
  useEffect(() => {
    if (uploadedFiles.length === 0) return;

    const allCompleted = uploadedFiles.every(f => f.status === 'completed' || f.status === 'error');
    const hasErrors = uploadedFiles.some(f => f.status === 'error');

    // Only auto-hide if all completed and no errors
    if (allCompleted && !hasErrors) {
      console.log('[Upload] All uploads completed successfully, auto-hiding in 3 seconds...');
      const timeout = setTimeout(() => {
        console.log('[Upload] Auto-clearing completed uploads');
        setUploadedFiles([]);
        notifiedCompletions.current.clear();
      }, 3000);

      return () => clearTimeout(timeout);
    }
  }, [uploadedFiles]);

  // Separate effect to detect NEW completions and notify parent (runs after state update)
  useEffect(() => {
    if (!onUploadComplete) return;

    const completedFiles = uploadedFiles.filter(f => f.status === 'completed' && f.invoiceId);
    const newlyCompleted = completedFiles.filter(f => !notifiedCompletions.current.has(f.invoiceId!));

    if (newlyCompleted.length > 0) {
      console.log('[Upload] New completions detected:', newlyCompleted.length);

      // Mark these as notified
      newlyCompleted.forEach(f => {
        if (f.invoiceId) {
          notifiedCompletions.current.add(f.invoiceId);
        }
      });

      // Notify parent once
      toast.success('Invoice extraction completed! Data is ready for review.');
      onUploadComplete(completedFiles);
    }
  }, [uploadedFiles, onUploadComplete]); // Runs when uploadedFiles changes

  const handleFiles = useCallback(async (files: FileList) => {
    const fileArray = Array.from(files);
    const newFiles: UploadedFile[] = fileArray.map((file) => ({
      id: Math.random().toString(36).substr(2, 9),
      file,
      status: 'uploading' as const,
      progress: 0,
    }));

    setUploadedFiles(prev => [...prev, ...newFiles]);

    // Process files with real upload
    startTransition(async () => {
      try {
        // Convert files to base64
        const filesWithData = await Promise.all(
          newFiles.map(async (uploadFile) => {
            const base64 = await fileToBase64(uploadFile.file);
            return {
              name: uploadFile.file.name,
              type: uploadFile.file.type,
              size: uploadFile.file.size,
              data: base64,
              localId: uploadFile.id,
            };
          })
        );

        // Call server action
        console.log('[Upload] Starting upload for', filesWithData.length, 'files');
        const result = await uploadInvoiceFilesAction({
          accountId,
          files: filesWithData.map(f => ({
            name: f.name,
            type: f.type,
            size: f.size,
            data: f.data,
          })),
        });

        console.log('[Upload] Upload action completed:', {
          success: result.success,
          resultsCount: result.results?.length,
          summary: result.summary
        });

        // Update file statuses based on results
        if (result.success && result.results) {
          setUploadedFiles(prev =>
            prev.map(file => {
              const uploadResult = result.results.find(r => r.fileName === file.file.name);
              if (uploadResult) {
                if (uploadResult.status === 'queued') {
                  return {
                    ...file,
                    status: 'processing' as const,
                    progress: 100,
                    invoiceId: uploadResult.invoiceId,
                  };
                } else {
                  return {
                    ...file,
                    status: 'error' as const,
                    errorMessage: uploadResult.error || 'Upload failed',
                  };
                }
              }
              return file;
            })
          );

          toast.success(`Successfully uploaded ${result.summary.succeeded} file(s)`);

          if (result.summary.failed > 0) {
            toast.error(`Failed to upload ${result.summary.failed} file(s)`);
          }

          console.log('[Upload] Files after upload update:', uploadedFiles.map(f => ({
            id: f.id,
            fileName: f.file.name,
            status: f.status,
            invoiceId: f.invoiceId
          })));

          // Automatically trigger background processing after successful upload
          if (result.summary.succeeded > 0) {
            console.log('[Upload] Triggering automatic processing for', result.summary.succeeded, 'files');
            try {
              const processingResult = await triggerBackgroundProcessingAction({
                accountId,
                batchSize: Math.min(result.summary.succeeded, 5), // Process up to 5 at a time
              });
              console.log('[Upload] Processing triggered successfully:', processingResult);
              toast.info('AI processing started automatically');
            } catch (processingError) {
              console.error('[Upload] Failed to auto-trigger processing:', processingError);
              toast.warning('Upload successful, but auto-processing failed. Use "Process More" button.');
            }
          } else {
            console.log('[Upload] No files succeeded, skipping automatic processing');
          }
        }
      } catch (error) {
        toast.error('Failed to upload files. Please try again.');

        // Mark all new files as errored
        setUploadedFiles(prev =>
          prev.map(file =>
            newFiles.find(nf => nf.id === file.id)
              ? { ...file, status: 'error' as const, errorMessage: 'Upload failed' }
              : file
          )
        );
      }
    });
  }, [accountId]);

  // Helper function to convert File to base64
  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const base64 = reader.result?.toString().split(',')[1];
        if (base64) {
          resolve(base64);
        } else {
          reject(new Error('Failed to convert file to base64'));
        }
      };
      reader.onerror = error => reject(error);
    });
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragActive(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragActive(false);
    const files = e.dataTransfer.files;
    if (files.length > 0) {
      handleFiles(files);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleFiles(files);
    }
  };

  const handleBrowseClick = () => {
    fileInputRef.current?.click();
  };

  const removeFile = useCallback((fileId: string) => {
    console.log('[Upload] Removing file:', fileId);
    setUploadedFiles(prev => prev.filter(f => f.id !== fileId));

    // Clear from notified completions as well
    const file = uploadedFiles.find(f => f.id === fileId);
    if (file?.invoiceId) {
      notifiedCompletions.current.delete(file.invoiceId);
    }
  }, [uploadedFiles]);

  const retryFile = async (fileId: string) => {
    const file = uploadedFiles.find(f => f.id === fileId);
    if (!file || !file.invoiceId) {
      toast.error('Cannot retry: Invoice ID not found');
      return;
    }

    setUploadedFiles(prev =>
      prev.map(f =>
        f.id === fileId
          ? { ...f, status: 'uploading' as const, progress: 0, errorMessage: undefined }
          : f
      )
    );

    startTransition(async () => {
      try {
        const result = await retryProcessingAction({
          accountId,
          invoiceId: file.invoiceId!,
        });

        if (result.success) {
          setUploadedFiles(prev =>
            prev.map(f =>
              f.id === fileId
                ? { ...f, status: 'processing' as const, progress: 100 }
                : f
            )
          );
          toast.success('File queued for reprocessing');
        }
      } catch (error) {
        setUploadedFiles(prev =>
          prev.map(f =>
            f.id === fileId
              ? { ...f, status: 'error' as const, errorMessage: 'Retry failed' }
              : f
          )
        );
        toast.error('Failed to retry processing');
      }
    });
  };

  const getStatusIcon = (status: UploadedFile['status']) => {
    switch (status) {
      case 'uploading':
      case 'processing':
        return <Loader2 className="h-4 w-4 animate-spin" />;
      case 'completed':
        return <CheckCircle className="h-4 w-4 text-green-500" />;
      case 'error':
        return <AlertCircle className="h-4 w-4 text-red-500" />;
    }
  };

  const getStatusBadge = (status: UploadedFile['status']) => {
    const config = {
      uploading: { label: 'Uploading...', variant: 'secondary' as const },
      processing: { label: 'Processing...', variant: 'default' as const },
      completed: { label: 'Completed', variant: 'default' as const },
      error: { label: 'Error', variant: 'destructive' as const },
    };

    const { label, variant } = config[status];
    return <Badge variant={variant}>{label}</Badge>;
  };

  const handleProcessPending = async () => {
    setIsProcessing(true);

    try {
      const result = await triggerBackgroundProcessingAction({
        accountId,
        batchSize: 5,
      });

      if (result.success) {
        toast.success(`Processing ${result.processed} invoice(s)`);

        // Refresh pending count
        const countResult = await getPendingInvoicesCountAction({ accountId });
        if (countResult.success) {
          setPendingCount(countResult.pendingCount);
        }
      }
    } catch (error) {
      toast.error('Failed to process pending invoices');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Pending Processing Alert - shown only if processing hasn't been auto-triggered */}
      {pendingCount > 0 && (
        <Card className="border-blue-500/50 bg-blue-50/50 dark:bg-blue-950/20">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="rounded-full bg-blue-100 dark:bg-blue-900/30 p-2">
                  <Loader2 className="h-5 w-5 text-blue-600 dark:text-blue-400 animate-spin" />
                </div>
                <div>
                  <p className="font-medium text-blue-900 dark:text-blue-100">
                    {pendingCount} invoice{pendingCount !== 1 ? 's' : ''} being processed
                  </p>
                  <p className="text-sm text-blue-700 dark:text-blue-300">
                    AI extraction in progress - processing happens automatically
                  </p>
                </div>
              </div>
              <Button
                onClick={handleProcessPending}
                disabled={isProcessing}
                variant="outline"
                size="sm"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4 mr-2" />
                    Process More
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Upload Area */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5" />
            Upload Invoices
          </CardTitle>
          <CardDescription>
            Upload freight invoices in PDF, Excel, or image format. Multiple files supported.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Drag & Drop Area */}
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={handleBrowseClick}
              className={`
                border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors
                ${isDragActive 
                  ? 'border-primary bg-primary/5' 
                  : 'border-muted-foreground/25 hover:border-primary/50'
                }
              `}
            >
              <input 
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.xls,.xlsx,.png,.jpg,.jpeg"
                onChange={handleFileInput}
                className="hidden"
              />
              <div className="flex flex-col items-center gap-4">
                <div className="rounded-full bg-primary/10 p-4">
                  <Upload className="h-8 w-8 text-primary" />
                </div>
                <div>
                  <p className="text-lg font-medium">
                    {isDragActive ? 'Drop files here' : 'Drag & drop invoices'}
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">
                    or <span className="text-primary font-medium">browse files</span>
                  </p>
                  <p className="text-xs text-muted-foreground mt-2">
                    Supports PDF, Excel, PNG, JPG (Max 10MB each)
                  </p>
                </div>
              </div>
            </div>

            {/* Email Instructions */}
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Mail className="h-4 w-4" />
                Email Processing
              </div>
              <div className="bg-muted/50 rounded-lg p-4 space-y-3">
                <p className="text-sm text-muted-foreground">
                  You can also email invoices directly to:
                </p>
                <div className="bg-background rounded border p-3">
                  <code className="text-sm font-mono">
                    invoices+{accountSlug}@{EMAIL_INGEST_DOMAIN}
                  </code>
                </div>
                <p className="text-xs text-muted-foreground">
                  Invoices sent to this address will be automatically processed and appear in your dashboard.
                </p>
              </div>
              
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Upload Progress */}
      {uploadedFiles.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">Upload Progress</CardTitle>
                <CardDescription>
                  {uploadedFiles.filter(f => f.status === 'completed').length} of {uploadedFiles.length} files processed
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  console.log('[Upload] Clearing all upload progress');
                  setUploadedFiles([]);
                  notifiedCompletions.current.clear();
                }}
              >
                Clear All
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {uploadedFiles.map((file) => (
                <div key={file.id} className="flex items-center gap-3 p-3 border rounded-lg">
                  <div className="flex-shrink-0">
                    {getStatusIcon(file.status)}
                  </div>
                  
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium truncate">{file.file.name}</p>
                      {getStatusBadge(file.status)}
                    </div>
                    
                    {file.status === 'uploading' && (
                      <Progress value={file.progress} className="mt-2 h-1" />
                    )}
                    
                    {file.errorMessage && (
                      <p className="text-xs text-red-600 mt-1">{file.errorMessage}</p>
                    )}
                    
                    <p className="text-xs text-muted-foreground mt-1">
                      {(file.file.size / 1024 / 1024).toFixed(1)} MB
                    </p>
                  </div>
                  
                  <div className="flex items-center gap-2">
                    {file.status === 'error' && (
                      <Button 
                        variant="outline" 
                        size="sm"
                        onClick={() => retryFile(file.id)}
                      >
                        Retry
                      </Button>
                    )}
                    <Button 
                      variant="ghost" 
                      size="sm"
                      onClick={() => removeFile(file.id)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
