# Technical Specification

This is the technical specification for the spec detailed in @agent-os/specs/2025-10-02-invoice-validation-completion/spec.md

> Created: 2025-10-02
> Version: 1.0.0

## Technical Requirements

### Upload Page Integration
- **Component Integration**: Replace placeholder content in upload/page.tsx with existing InvoiceUploadSection component
- **Props Configuration**: Pass accountId and accountSlug from page params to upload component
- **Error Boundary**: Add proper error handling and fallback UI for upload failures
- **Progress Tracking**: Integrate real upload progress with existing progress indicators
- **File Validation**: Connect file type and size validation with user feedback

### AI Processing Pipeline Enhancement
- **Direct Upload Support**: Extend existing Supabase Edge Function to process direct uploads in addition to email attachments
- **Processing Queue**: Implement priority queue where direct uploads get immediate processing priority over email attachments
- **Status Tracking**: Add processing status updates to database for real-time UI feedback
- **File Storage Integration**: Organize uploaded files in account-specific storage buckets with proper naming conventions
- **Error Recovery**: Implement retry logic for failed AI processing with exponential backoff

### Real-time Status Updates
- **Supabase Realtime**: Implement subscriptions for processing status, comments, and validation results
- **WebSocket Management**: Proper connection lifecycle management with cleanup on component unmount
- **Optimistic Updates**: Immediate UI feedback for user actions while background operations complete
- **Connection Resilience**: Handle connection drops and automatic reconnection for realtime features
- **Performance Optimization**: Minimize subscription scope to prevent unnecessary updates

### User Confirmation Flow
- **Extraction Preview**: Display AI-extracted invoice data in structured format for user review
- **Data Validation**: Client-side validation of extracted data with field-level error handling
- **Edit Capability**: Allow users to correct AI extraction errors before proceeding to validation
- **Confirmation State**: Clear UI states for pending confirmation, confirmed, and validation-ready
- **Save Draft**: Option to save extracted data as draft before validation

### Bulk Validation Operations
- **Multi-select Interface**: Checkbox selection with "Select All" functionality for invoice lists
- **Batch Processing**: Server-side batch validation with individual result tracking
- **Progress Monitoring**: Real-time progress indicators for bulk operations with individual file status
- **Partial Failure Handling**: Graceful handling when some invoices fail validation in bulk operations
- **Bulk Actions Toolbar**: Contextual action bar that appears when items are selected

## Integration Points

### Existing Systems Integration
- **Rate Validation Service**: Leverage existing 95% accuracy validation engine without modification
- **Email Processing**: Maintain compatibility with existing email ingestion workflow
- **Approval Workflows**: Integrate with existing approval and discrepancy resolution systems
- **Database Schema**: Use existing invoice and validation tables without schema changes
- **Permission System**: Respect existing RLS policies and authentication patterns

### File Processing Integration
- **Storage Organization**: Files stored in `/invoices/{accountId}/{date}/` structure
- **Metadata Tracking**: Track upload source (direct vs email), processing status, and timestamps
- **AI Service Integration**: Use existing Gemini Vision API integration with enhanced direct upload support
- **Validation Triggering**: Connect AI extraction completion to automatic validation triggering
- **Result Display**: Integrate validation results with existing invoice detail view components

### Performance Requirements
- **Upload Speed**: Files under 10MB should upload within 30 seconds
- **AI Processing**: PDF extraction should complete within 2 minutes for standard invoices
- **Real-time Latency**: Status updates should appear within 3 seconds of backend changes
- **Bulk Operations**: Bulk validation of 10 invoices should complete within 5 minutes
- **UI Responsiveness**: All user interactions should provide immediate feedback within 300ms

## Implementation Architecture

### Frontend Components
- **Enhanced Upload Page**: Modified upload/page.tsx with integrated InvoiceUploadSection
- **Processing Status Widget**: Real-time status display for ongoing processing operations
- **Extraction Confirmation Dialog**: Review and edit AI-extracted data before validation
- **Bulk Operations Panel**: Multi-select interface with contextual action toolbar
- **Real-time Notification System**: Toast notifications for processing events and approval updates

### Backend Services
- **Upload Processing Service**: Handle direct file uploads with storage and queue management
- **Enhanced AI Processing**: Extended Supabase Edge Function for direct upload processing
- **Real-time Event Service**: Manage Supabase realtime subscriptions and event broadcasting
- **Bulk Operation Service**: Coordinate batch processing with individual result tracking
- **Status Management Service**: Update and track processing status across all operations

### API Endpoints
- **POST /api/invoices/upload**: Direct file upload with AI processing queue
- **GET /api/invoices/processing-status/{jobId}**: Check processing status for uploaded files
- **POST /api/invoices/bulk-validate**: Trigger bulk validation for selected invoices
- **POST /api/invoices/confirm-extraction**: Confirm AI-extracted data and trigger validation
- **WebSocket /api/invoices/realtime**: Real-time status updates and notifications

## External Dependencies

### Supabase Services
- **Storage Buckets**: For secure file upload and organization
- **Edge Functions**: For AI processing and validation workflows
- **Realtime**: For live status updates and notifications
- **RLS Policies**: Ensuring data security and access control

### AI Services
- **Gemini Vision API**: Enhanced for direct upload processing
- **Rate Validation Engine**: Existing 95% accuracy validation system
- **File Processing**: PDF text extraction and data parsing

### Performance Monitoring
- **Upload Metrics**: Track upload success rates and processing times
- **Processing Analytics**: Monitor AI extraction accuracy and validation performance
- **User Experience**: Track confirmation flow completion rates
- **System Health**: Monitor realtime connection stability and bulk operation performance