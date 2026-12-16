# Spec Requirements Document

> Spec: Partner Upload System Complete Fix
> Created: 2025-09-02
> Status: Planning

## Overview

Fix the partner rate card upload system by implementing partner role detection, correcting field mappings for partner_relationship_id, unifying upload workflows on the better preview method, and resolving dashboard data display issues.

## User Stories

### Partner CSV Upload with Preview

As a partner LSP, I want to upload my rate cards via CSV with a preview showing lane counts and validation, so that I can verify my data before submission and ensure successful uploads without RLS errors.

When I upload a CSV file, the system should detect my partner role, show a detailed preview with lane information, and use the correct partner_relationship_id field mapping for successful database insertion.

### Unified Upload Experience

As a partner LSP, I want a single, consistent upload workflow with preview functionality, so that I'm not confused by multiple upload options and can efficiently submit my rates with confidence.

The system should provide one clear "Import from CSV" workflow that works for both partners and vendors, with role-specific field mapping and proper preview functionality.

### Partner Dashboard Data Consistency

As a partner LSP, I want to see my recent rate cards on my dashboard matching what appears in the Rate Cards page, so that I can track my submissions and activity status consistently across the platform.

The dashboard and Rate Cards page should use the same queries and RLS policies to ensure data consistency for partner rate card display.

## Spec Scope

1. **Partner Role Detection** - Add partner detection logic to both upload methods (fast-upload-actions and bulk-import)
2. **Field Mapping Correction** - Fix uploads to use partner_relationship_id instead of vendor_account_id for partners
3. **Upload Workflow Unification** - Replace "Bulk Import" tab with "Import from CSV" method that has preview functionality
4. **Dashboard Data Fix** - Align partner dashboard "recent rate cards" query with Rate Cards page query for consistency
5. **Batch Processing Enhancement** - Ensure proper client-side and server-side batch processing for large CSV files

## Out of Scope

- Partner markup calculation logic (already implemented)
- Rate card approval workflow modifications (working correctly)
- Production upload performance optimization
- Email notification system changes

## Expected Deliverable

1. Partner CSV uploads complete successfully with correct partner_relationship_id field mapping
2. Single unified upload workflow using "Import from CSV" method with preview for all users
3. Partner dashboard shows recent rate cards matching the Rate Cards page data
4. Upload process handles large CSV files with proper batch processing
5. Success messages show accurate counts and processing status for partner uploads

## Spec Documentation

- Tasks: @agent-os/specs/2025-09-02-partner-upload-system-fix/tasks.md
- Technical Specification: @agent-os/specs/2025-09-02-partner-upload-system-fix/sub-specs/technical-spec.md