'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import {
  Upload,
  FileText,
  Check,
  X,
  Loader2,
  Download,
  Eye,
} from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';

import { uploadDocumentAction, getDocumentUrlAction } from '../../_lib/server/document-actions';

interface ApplicationDocumentsProps {
  applicationId: string;
  existingDocuments?: Array<{
    id: string;
    document_type: string;
    file_name: string;
    status: string;
    created_at: string;
  }>;
}

const REQUIRED_DOCUMENTS = [
  {
    type: 'company_registration',
    label: 'Company Registration Certificate',
    description: 'Official registration document from your country',
  },
  {
    type: 'tax_id',
    label: 'Tax ID Certificate',
    description: 'VAT registration or tax identification document',
  },
  {
    type: 'bank_statement',
    label: 'Bank Statement',
    description: 'Recent bank statement (last 3 months)',
  },
];

export function ApplicationDocuments({
  applicationId,
  existingDocuments = [],
}: ApplicationDocumentsProps) {
  const router = useRouter();
  const [uploadingType, setUploadingType] = useState<string | null>(null);
  const [recentlyUploaded, setRecentlyUploaded] = useState<Set<string>>(new Set());
  
  // Create a map of existing documents by type
  const documentsMap = existingDocuments.reduce((acc, doc) => {
    acc[doc.document_type] = doc;
    return acc;
  }, {} as Record<string, any>);
  
  // Check if all required documents are uploaded
  const allDocumentsUploaded = REQUIRED_DOCUMENTS.every(doc => 
    documentsMap[doc.type] || recentlyUploaded.has(doc.type)
  );

  const handleFileUpload = async (
    documentType: string,
    file: File,
  ) => {
    if (!file) return;

    // Validate file size (max 10MB)
    if (file.size > 10 * 1024 * 1024) {
      toast.error('File size must be less than 10MB');
      return;
    }

    // Validate file type
    const allowedTypes = [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/jpg',
    ];
    if (!allowedTypes.includes(file.type)) {
      toast.error('Please upload PDF, JPEG, or PNG files only');
      return;
    }

    setUploadingType(documentType);

    try {
      // Convert file to base64
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64 = reader.result as string;
        
        const result = await uploadDocumentAction({
          applicationId,
          documentType,
          fileName: file.name,
          fileSize: file.size,
          mimeType: file.type,
          fileData: base64,
        });

        if (result.success) {
          toast.success('Document uploaded successfully');
          setRecentlyUploaded(prev => new Set([...prev, documentType]));
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to upload document');
        }
        
        setUploadingType(null);
      };
      
      reader.readAsDataURL(file);
    } catch (error) {
      console.error('Upload error:', error);
      toast.error('Failed to upload document');
      setUploadingType(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Required Documents</CardTitle>
        <CardDescription>
          Upload the following documents to complete your application
        </CardDescription>
      </CardHeader>
      <CardContent>
        {/* Success banner when all documents are uploaded */}
        {allDocumentsUploaded && (
          <div className="mb-6 rounded-lg bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 p-4">
            <div className="flex items-center gap-2">
              <Check className="h-5 w-5 text-green-600 dark:text-green-400" />
              <div>
                <p className="font-medium text-green-900 dark:text-green-100">
                  All documents uploaded successfully!
                </p>
                <p className="text-sm text-green-700 dark:text-green-300 mt-1">
                  Your documents are being reviewed. You don&apos;t need to do anything else.
                </p>
              </div>
            </div>
          </div>
        )}
        
        <div className="space-y-6">
          {REQUIRED_DOCUMENTS.map((doc) => {
            const isUploaded = documentsMap[doc.type] || recentlyUploaded.has(doc.type);
            
            return (
              <div
                key={doc.type}
                className={`rounded-lg border p-4 space-y-3 transition-colors ${
                  isUploaded ? 'bg-muted/30' : ''
                }`}
              >
              <div className="flex items-start justify-between">
                <div className="space-y-1">
                  <Label>{doc.label}</Label>
                  <p className="text-sm text-muted-foreground">
                    {doc.description}
                  </p>
                </div>
                {documentsMap[doc.type] && (
                  <Badge 
                    variant={
                      documentsMap[doc.type].status === 'verified' 
                        ? 'success' 
                        : documentsMap[doc.type].status === 'rejected'
                        ? 'destructive'
                        : 'default'
                    }
                  >
                    {documentsMap[doc.type].status === 'verified' && (
                      <Check className="mr-1 h-3 w-3" />
                    )}
                    {documentsMap[doc.type].status === 'rejected' && (
                      <X className="mr-1 h-3 w-3" />
                    )}
                    {documentsMap[doc.type].status === 'verified' 
                      ? 'Verified' 
                      : documentsMap[doc.type].status === 'rejected'
                      ? 'Rejected'
                      : 'Uploaded'}
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-3">
                <Input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFileUpload(doc.type, file);
                  }}
                  disabled={uploadingType === doc.type || documentsMap[doc.type]?.status === 'verified'}
                  className="max-w-sm"
                  data-doc-type={doc.type}
                />
                {uploadingType === doc.type && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
              </div>

              {documentsMap[doc.type] && (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm">
                    <FileText className="h-4 w-4" />
                    <span>{documentsMap[doc.type].file_name}</span>
                    <span className="text-muted-foreground">
                      ({new Date(documentsMap[doc.type].created_at).toLocaleDateString()})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        const result = await getDocumentUrlAction({
                          documentId: documentsMap[doc.type].id,
                          applicationId: applicationId,
                        });
                        
                        if (result.success && result.url) {
                          // Open document in new tab
                          window.open(result.url, '_blank');
                        } else {
                          toast.error(result.error || 'Failed to open document');
                        }
                      }}
                    >
                      <Eye className="h-4 w-4 mr-1" />
                      View
                    </Button>
                    {documentsMap[doc.type].status !== 'verified' && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          // Clear the file input and allow re-upload
                          const input = document.querySelector(`input[data-doc-type="${doc.type}"]`) as HTMLInputElement;
                          if (input) {
                            input.value = '';
                            input.click();
                          }
                        }}
                      >
                        <Upload className="h-4 w-4 mr-1" />
                        Replace
                      </Button>
                    )}
                  </div>
                </div>
              )}
              </div>
            );
          })}
        </div>

        <div className="mt-6 rounded-lg bg-muted p-4 space-y-2">
          <p className="text-sm text-muted-foreground">
            <strong>Note:</strong> All documents must be clear and legible.
            Accepted formats: PDF, JPEG, PNG (max 10MB per file).
          </p>
          <p className="text-sm text-muted-foreground">
            <strong>Document Management:</strong>
            • You can view uploaded documents by clicking the &quot;View&quot; button
            • Documents can be replaced while your application is under review
            • Once a document is verified, it cannot be changed
            • All uploads are automatically saved - no manual save required
          </p>
        </div>
      </CardContent>
    </Card>
  );
}