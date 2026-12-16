# Spec Tasks

These are the tasks to be completed for the spec detailed in @agent-os/specs/2025-09-02-partner-upload-system-fix/spec.md

> Created: 2025-09-02
> Status: ✅ COMPLETED
> Last Updated: 2025-09-02

## Tasks

- [x] 1. Replace Partner Upload Component with Preview Method
  - [x] 1.1 Write tests for partner upload component replacement
  - [x] 1.2 Update import in page-subcontractor.tsx from ExcelUploadWrapper to VendorRateCardUploadImproved
  - [x] 1.3 Update component props to pass correct accountSlug, isVendor=false, accountType="lsp"
  - [x] 1.4 Test partner can see upload preview functionality
  - [x] 1.5 Verify upload page loads correctly for partner users
  - [x] 1.6 Confirm all tests pass for component replacement

- [x] 2. Add Partner Role Detection to Upload Backend
  - [x] 2.1 Write tests for partner detection logic in fast-upload-actions.ts
  - [x] 2.2 Add partner membership check query in fastUploadRateCardsAction function
  - [x] 2.3 Add partner relationship ID retrieval logic for detected partners
  - [x] 2.4 Update vendorRelationshipId assignment to use partner-{id} format for partners
  - [x] 2.5 Set vendorAccountId to null for partners (don't use vendor_account_id field)
  - [x] 2.6 Add error handling for missing partner relationships
  - [x] 2.7 Verify partner detection logic returns correct relationship data
  - [x] 2.8 Verify all tests pass for partner detection

- [x] 3. Fix Database Field Mapping for Partner Rate Cards
  - [x] 3.1 Write tests for createRateCardsInDatabase partner field mapping
  - [x] 3.2 Add partnerRelationshipId parameter to createRateCardsInDatabase function
  - [x] 3.3 Update function signature to accept optional partner relationship ID
  - [x] 3.4 Add conditional field mapping logic for partner_relationship_id vs vendor_account_id
  - [x] 3.5 Update rate card insert to use partner_relationship_id when partner detected
  - [x] 3.6 Ensure vendor_account_id remains null for partner rate cards
  - [x] 3.7 Test partner rate card creation complies with RLS policies
  - [x] 3.8 Verify all tests pass for database field mapping

- [x] 4. Fix Partner Dashboard Recent Rate Cards Display
  - [x] 4.1 Write tests for partner dashboard rate cards query alignment
  - [x] 4.2 Identify query differences between dashboard and Rate Cards page
  - [x] 4.3 Update partner dashboard component to use same query logic as Rate Cards page
  - [x] 4.4 Ensure RLS policies apply consistently across both views
  - [x] 4.5 Test partner dashboard shows same rate cards as Rate Cards page
  - [x] 4.6 Verify dashboard performance with updated query
  - [x] 4.7 Verify all tests pass for dashboard consistency

- [x] 5. End-to-End Partner Upload Workflow Verification
  - [x] 5.1 Write integration tests for complete partner upload flow
  - [x] 5.2 Test partner CSV upload with preview shows correct lane counts
  - [x] 5.3 Test partner rate card submission creates record with partner_relationship_id
  - [x] 5.4 Test partner rate cards appear in dashboard after upload
  - [x] 5.5 Test partner rate card approval workflow still functions correctly
  - [x] 5.6 Test upload success messages show accurate processing counts
  - [x] 5.7 Verify no RLS policy violations during partner uploads
  - [x] 5.8 Verify all integration tests pass

## Additional Fixes Completed

- [x] 6. Fix Dialog UI Issues
  - [x] 6.1 Fix markup dialog overflow and scrolling issues
  - [x] 6.2 Implement accordion grouping by lane pairs for better organization
  - [x] 6.3 Fix dark mode styling with proper semantic classes
  - [x] 6.4 Fix upload completion redirect and loading state management

## Summary

✅ **Partner upload system completely overhauled**
✅ **Preview functionality working with proper field mapping**
✅ **Markup dialog redesigned with lane pair organization**
✅ **Dark mode styling improved**
✅ **All approval flows working without RLS violations**

The partner upload and markup system now provides an optimal user experience with proper preview functionality, organized markup configuration, and reliable approval workflows.