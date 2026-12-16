# Spec Tasks

These are the tasks to be completed for the spec detailed in @agent-os/specs/2025-10-02-invoice-validation-completion/spec.md

> Created: 2025-10-02
> Status: Ready for Implementation

## Tasks

- [x] 1. Replace Upload Page with Functional Components
  - [x] 1.1 Write tests for upload page integration
  - [x] 1.2 Remove "coming soon" placeholder content from upload/page.tsx
  - [x] 1.3 Import and integrate existing InvoiceUploadSection component
  - [x] 1.4 Pass required props (accountId, accountSlug) from page params
  - [x] 1.5 Add error boundaries and fallback UI for upload failures
  - [x] 1.6 Update page metadata and breadcrumbs for upload functionality
  - [x] 1.7 Test upload page shows functional drag-drop interface
  - [x] 1.8 Verify all tests pass for upload page integration

- [x] 2. Create Direct File Upload Backend Processing
  - [x] 2.1 Write tests for direct file upload actions
  - [x] 2.2 Create uploadInvoiceFilesAction server action with file validation
  - [x] 2.3 Implement file upload to Supabase Storage with account organization
  - [x] 2.4 Create invoice records with 'processing' status after upload
  - [x] 2.5 Queue uploaded files for AI processing with priority flags
  - [x] 2.6 Add comprehensive error handling and retry logic for uploads
  - [x] 2.7 Return processing job IDs for real-time status tracking
  - [x] 2.8 Verify all tests pass for upload backend processing

- [x] 3. Extend AI Processing Pipeline for Direct Uploads
  - [x] 3.1 Write tests for enhanced AI processing functionality
  - [x] 3.2 Modify existing Supabase Edge Function to handle direct uploads
  - [x] 3.3 Implement priority queue (direct uploads processed before email attachments)
  - [x] 3.4 Add processing status updates to database during AI extraction
  - [x] 3.5 Store AI extraction results in database for user confirmation
  - [x] 3.6 Add enhanced error handling and retry logic for AI processing failures
  - [x] 3.7 Test AI processing works correctly for direct uploads
  - [x] 3.8 Verify all tests pass for AI processing pipeline

- [x] 4. Implement Real-time Status Updates and Notifications
  - [x] 4.1 Write tests for real-time subscription functionality
  - [x] 4.2 Create custom hooks for Supabase realtime subscriptions (processing status, comments)
  - [x] 4.3 Implement real-time processing status updates in upload components
  - [x] 4.4 Add real-time comment notifications without page refresh
  - [x] 4.5 Create real-time validation result updates in invoice detail views
  - [x] 4.6 Add proper subscription cleanup and connection management
  - [x] 4.7 Test real-time features work correctly with multiple concurrent users
  - [x] 4.8 Verify all tests pass for real-time functionality

- [x] 5. Add User Confirmation Flow for AI Extraction
  - [x] 5.1 Write tests for extraction confirmation workflow
  - [x] 5.2 Create extraction preview component to display AI-extracted invoice data
  - [x] 5.3 Add edit capability for users to correct AI extraction errors
  - [x] 5.4 Implement confirmExtractionAction to save confirmed data and trigger validation
  - [x] 5.5 Create confirmation state management (pending, confirmed, validation-ready)
  - [x] 5.6 Add save draft functionality for incomplete confirmations
  - [x] 5.7 Test user confirmation flow from extraction to validation
  - [x] 5.8 Verify all tests pass for confirmation workflow

- [x] 6. Implement Bulk Validation Operations
  - [x] 6.1 Write tests for bulk validation functionality
  - [x] 6.2 Add multi-select checkboxes to invoice list components
  - [x] 6.3 Create bulk operations toolbar with "Select All" and validation actions
  - [x] 6.4 Implement bulkValidateInvoicesAction server action for batch processing
  - [x] 6.5 Add bulk validation progress tracking with individual invoice status
  - [x] 6.6 Create bulk operation status monitoring and error handling
  - [x] 6.7 Test bulk validation works correctly with various invoice selections
  - [x] 6.8 Verify all tests pass for bulk validation operations

- [x] 7. Implement Lane Precedence Logic for Accurate Validation
  - [x] 7.1 Write tests for lane precedence selection algorithm
  - [x] 7.2 Create precedence-based lane selection function in validation service
  - [x] 7.3 Implement spot rate priority logic (lane_type='spot' gets highest precedence)
  - [x] 7.4 Add validity period length prioritization (shorter validity periods prioritized over longer ones)
  - [x] 7.5 Implement tie-breaking logic for same precedence level (most recent creation date wins)
  - [x] 7.6 Update existing validation engine to use precedence-based lane selection instead of scoring
  - [x] 7.7 Test precedence logic with various invoice date scenarios (spot vs regular vs long-term validity)
  - [x] 7.8 Verify all tests pass for lane precedence validation logic
