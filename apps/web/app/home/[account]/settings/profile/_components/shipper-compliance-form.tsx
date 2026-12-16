'use client';

import { useState, useTransition, useEffect } from 'react';
import { Upload, FileText, Check, X, Eye, Download, Loader2, AlertCircle, Trash2 } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { toast } from '@kit/ui/sonner';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

interface ShipperComplianceFormProps {
  profile: any;
  accountId: string;
}

interface Document {
  id?: string;
  document_type: string;
  file_name: string;
  file_size?: number;
  status: 'pending' | 'verified' | 'rejected';
  uploaded_at: string;
  storage_path?: string;
  notes?: string;
}

const DOCUMENT_TYPES = [
  { value: 'company_registration', label: 'Company Registration Certificate' },
  { value: 'tax_id', label: 'Tax ID Certificate' },
  { value: 'bank_statement', label: 'Bank Statement' },
  { value: 'insurance_certificate', label: 'Insurance Certificate' },
  { value: 'trade_license', label: 'Trade License' },
  { value: 'other', label: 'Other Document' },
];

export function ShipperComplianceForm({ profile, accountId }: ShipperComplianceFormProps) {
  const supabase = useSupabase();
  const [isPending, startTransition] = useTransition();
  const [isUploading, setIsUploading] = useState(false);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedDocType, setSelectedDocType] = useState('company_registration');

  const loadDocuments = async () => {
    const { data, error } = await supabase
      .from('account_documents')
      .select('*')
      .eq('account_id', accountId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error loading documents:', error);
      return;
    }

    if (data) {
      setDocuments(data.map((doc: any) => ({
        id: doc.id,
        document_type: doc.document_type,
        file_name: doc.file_name,
        file_size: doc.file_size,
        status: doc.status || 'pending',
        uploaded_at: doc.created_at,
        storage_path: doc.storage_path,
        notes: doc.notes || doc.verification_notes,
      })));
    }
  };

  // Load documents when component mounts
  useEffect(() => {
    loadDocuments();
  }, [accountId]);

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      // Validate file size (max 10MB)
      if (file.size > 10 * 1024 * 1024) {
        toast.error('File size must be less than 10MB');
        return;
      }
      
      // Validate file type
      const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg'];
      if (!allowedTypes.includes(file.type)) {
        toast.error('Please upload PDF, JPEG, or PNG files only');
        return;
      }
      
      setSelectedFile(file);
    }
  };

  const handleUpload = async () => {
    if (!selectedFile) {
      toast.error('Please select a file to upload');
      return;
    }

    setIsUploading(true);

    try {
      // Create a unique file name
      const fileExt = selectedFile.name.split('.').pop();
      const fileName = `${accountId}/${selectedDocType}_${Date.now()}.${fileExt}`;
      
      console.log('Uploading file:', {
        fileName,
        fileSize: selectedFile.size,
        fileType: selectedFile.type,
        accountId
      });
      
      // Upload to Supabase Storage (use the existing bucket with hyphen)
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('account-documents')
        .upload(fileName, selectedFile);

      if (uploadError) {
        console.error('Upload error:', uploadError);
        // If bucket doesn't exist, try creating it first
        if (uploadError.message.includes('Bucket not found')) {
          toast.error('Document storage is not configured. Please contact support.');
        } else {
          toast.error('Failed to upload file: ' + uploadError.message);
        }
        return;
      }
      
      console.log('Upload successful:', uploadData);

      // Get current user
      const { data: userData } = await supabase.auth.getUser();
      
      // Prepare document data
      const documentData = {
        account_id: accountId,
        document_type: selectedDocType,
        document_name: DOCUMENT_TYPES.find(t => t.value === selectedDocType)?.label || selectedDocType,
        file_name: selectedFile.name,
        file_size: selectedFile.size,
        mime_type: selectedFile.type,
        storage_path: fileName,
        status: 'pending',
        uploaded_by: userData.user?.id,
      };
      
      console.log('Attempting to insert document with data:', documentData);
      
      // Save document metadata to database
      const { data: docData, error: docError } = await supabase
        .from('account_documents')
        .insert(documentData)
        .select()
        .single();

      if (docError) {
        console.error('Document insert error:', docError);
        console.error('Document data that failed:', documentData);
        toast.error(`Failed to save document: ${docError.message}`);
        // Try to delete the uploaded file (use the correct bucket name)
        await supabase.storage.from('account-documents').remove([fileName]);
        return;
      }

      // Update local state
      setDocuments([...documents, {
        id: docData.id,
        document_type: selectedDocType,
        file_name: selectedFile.name,
        status: 'pending',
        uploaded_at: docData.created_at || new Date().toISOString(),
        storage_path: fileName,
      } as any]);

      // Update KYC status in profile if it's pending
      if (profile?.kyc_status === 'pending') {
        await supabase
          .from('shipper_profiles')
          .update({ kyc_status: 'submitted' })
          .eq('account_id', accountId);
      }

      toast.success('Document uploaded successfully');
      setSelectedFile(null);
      
      // Reset file input
      const fileInput = document.getElementById('file-upload') as HTMLInputElement;
      if (fileInput) fileInput.value = '';
      
    } catch (error) {
      console.error('Upload error:', error);
      toast.error('An unexpected error occurred during upload');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDownload = async (doc: Document) => {
    if (!doc.storage_path) return;

    const { data, error } = await supabase.storage
      .from('account-documents')
      .download(doc.storage_path);

    if (error) {
      toast.error('Failed to download document');
      return;
    }

    // Create a download link
    const url = URL.createObjectURL(data);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.file_name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleView = async (doc: Document) => {
    if (!doc.storage_path) return;

    try {
      // Since the bucket is private, we need to create a signed URL
      const { data, error } = await supabase.storage
        .from('account-documents')
        .createSignedUrl(doc.storage_path, 3600); // URL valid for 1 hour

      if (error) {
        console.error('Error creating signed URL:', error);
        toast.error('Failed to view document');
        return;
      }

      if (data?.signedUrl) {
        window.open(data.signedUrl, '_blank');
      }
    } catch (error) {
      console.error('Error viewing document:', error);
      toast.error('Failed to view document');
    }
  };

  const handleDelete = async (doc: Document) => {
    if (!doc.id || !doc.storage_path) return;

    const confirmDelete = window.confirm(
      `Are you sure you want to delete "${doc.file_name}"? This action cannot be undone.`
    );
    
    if (!confirmDelete) return;

    try {
      // Delete from storage
      const { error: storageError } = await supabase.storage
        .from('account-documents')
        .remove([doc.storage_path]);

      if (storageError) {
        console.error('Storage deletion error:', storageError);
        // Continue to delete database record even if storage fails
      }

      // Delete from database
      const { error: dbError } = await supabase
        .from('account_documents')
        .delete()
        .eq('id', doc.id);

      if (dbError) {
        console.error('Database deletion error:', dbError);
        toast.error('Failed to delete document record');
        return;
      }

      // Update local state
      setDocuments(documents.filter(d => d.id !== doc.id));
      toast.success('Document deleted successfully');
      
    } catch (error) {
      console.error('Error deleting document:', error);
      toast.error('Failed to delete document');
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'verified':
        return <Badge variant="success" className="flex items-center gap-1">
          <Check className="h-3 w-3" />
          Verified
        </Badge>;
      case 'rejected':
        return <Badge variant="destructive" className="flex items-center gap-1">
          <X className="h-3 w-3" />
          Rejected
        </Badge>;
      default:
        return <Badge variant="default">Pending Review</Badge>;
    }
  };

  const getKycStatusAlert = () => {
    if (!profile?.kyc_status) return null;

    switch (profile.kyc_status) {
      case 'verified':
        return (
          <Alert className="mb-4">
            <Check className="h-4 w-4" />
            <AlertDescription>
              Your KYC verification is complete. All documents have been verified.
            </AlertDescription>
          </Alert>
        );
      case 'rejected':
        return (
          <Alert variant="destructive" className="mb-4">
            <X className="h-4 w-4" />
            <AlertDescription>
              Your KYC verification was rejected. Please upload the required documents again.
            </AlertDescription>
          </Alert>
        );
      case 'submitted':
      case 'in_review':
        return (
          <Alert className="mb-4">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              Your documents are under review. We&apos;ll notify you once the verification is complete.
            </AlertDescription>
          </Alert>
        );
      default:
        return (
          <Alert className="mb-4">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              Please upload the required documents to complete your KYC verification.
            </AlertDescription>
          </Alert>
        );
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileText className="h-5 w-5" />
          KYC Documents & Compliance
        </CardTitle>
        <CardDescription>
          Upload and manage your company verification documents
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {getKycStatusAlert()}
        
        {/* Upload Section */}
        <div className="space-y-4 p-4 border rounded-lg">
          <h3 className="font-medium">Upload New Document</h3>
          
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="doc-type">Document Type</Label>
              <select
                id="doc-type"
                value={selectedDocType}
                onChange={(e) => setSelectedDocType(e.target.value)}
                className="w-full h-10 px-3 rounded-md border border-input bg-background"
              >
                {DOCUMENT_TYPES.map(type => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="file-upload">Select File</Label>
              <Input
                id="file-upload"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={handleFileSelect}
                disabled={isUploading}
              />
              <p className="text-xs text-muted-foreground">
                PDF, JPEG, or PNG. Max 10MB
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-2">
            <Button
              onClick={handleUpload}
              disabled={!selectedFile || isUploading}
              size="sm"
            >
              {isUploading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Uploading...
                </>
              ) : (
                <>
                  <Upload className="mr-2 h-4 w-4" />
                  Upload Document
                </>
              )}
            </Button>
            {selectedFile && (
              <span className="text-sm text-muted-foreground">
                Selected: {selectedFile.name}
              </span>
            )}
          </div>
        </div>
        
        {/* Documents List */}
        <div className="space-y-4">
          <h3 className="font-medium">Uploaded Documents</h3>
          
          {documents.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <FileText className="h-12 w-12 mx-auto mb-2 opacity-50" />
              <p>No documents uploaded yet</p>
              <p className="text-sm">Upload your company documents to get started</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Document Type</TableHead>
                  <TableHead>File Name</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Uploaded</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {documents.map((doc) => (
                  <TableRow key={doc.id}>
                    <TableCell>
                      {DOCUMENT_TYPES.find(t => t.value === doc.document_type)?.label || doc.document_type}
                    </TableCell>
                    <TableCell className="font-medium">{doc.file_name}</TableCell>
                    <TableCell>{getStatusBadge(doc.status)}</TableCell>
                    <TableCell>
                      {new Date(doc.uploaded_at).toLocaleDateString()}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleView(doc)}
                          title="View document"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDownload(doc)}
                          title="Download document"
                        >
                          <Download className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDelete(doc)}
                          className="text-destructive hover:text-destructive"
                          title="Delete document"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
        
        {/* Required Documents Checklist */}
        <div className="space-y-4 p-4 bg-muted/50 rounded-lg">
          <h3 className="font-medium">Required Documents</h3>
          <ul className="space-y-2 text-sm">
            {DOCUMENT_TYPES.slice(0, 3).map(type => {
              const hasDoc = documents.some(d => d.document_type === type.value);
              const isVerified = documents.some(d => d.document_type === type.value && d.status === 'verified');
              
              return (
                <li key={type.value} className="flex items-center gap-2">
                  {isVerified ? (
                    <Check className="h-4 w-4 text-green-600" />
                  ) : hasDoc ? (
                    <AlertCircle className="h-4 w-4 text-yellow-600" />
                  ) : (
                    <X className="h-4 w-4 text-muted-foreground" />
                  )}
                  <span className={isVerified ? 'text-green-600' : hasDoc ? 'text-yellow-600' : ''}>
                    {type.label}
                  </span>
                  {hasDoc && !isVerified && (
                    <Badge variant="outline" className="text-xs">Under Review</Badge>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}