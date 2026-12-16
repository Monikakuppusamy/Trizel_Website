---
status: complete
phase: 16-hbl-detail-integration
source: [16-01-SUMMARY.md, 16-02-SUMMARY.md]
started: 2026-03-11T01:20:00Z
updated: 2026-03-11T01:20:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Documents Section Collapsed by Default
expected: Navigate to an HBL detail page. Below the tabs section, you should see a "Documents (N)" header where N is the number of active documents. The section should be collapsed by default — no document rows visible until you click to expand.
result: pass

### 2. Documents Grouped by Type with Metadata
expected: Expand the documents section. Each document type should show as a row with: a version badge (e.g. "v1"), filename (truncated if long), file size (e.g. "2.4 MB"), upload date (formatted like "11 Mar 2026"), and a download button icon.
result: pass

### 3. Download Document via Signed URL
expected: Click the download button on any document row. A new browser tab should open with the file (signed URL). If the download fails, a toast error "Failed to download document" should appear.
result: pass

### 4. Version History Expansion
expected: If a document type has superseded versions, clicking the expand chevron on that type row should reveal older versions below. Superseded versions should appear with reduced opacity (muted) but still have download buttons. Each shows its version number badge (v1, v2, etc.).
result: pass

### 5. Empty State When No Documents
expected: Navigate to an HBL that has no documents uploaded. Expand the documents section. You should see "No documents uploaded yet." as muted text.
result: pass

### 6. Upload Button Opens Modal
expected: In the documents section header row, there should be an "Upload" button. Clicking it opens a modal dialog titled "Upload Document" with a description "Select a document type and upload a file."
result: pass

### 7. Document Type Selector in Upload Modal
expected: The upload modal has a dropdown selector with all document types (Bill of Lading, Packing List, Commercial Invoice, etc. — 10 standard types plus "Other"). When "Other" is selected, an additional text input appears for a custom type label.
result: pass

### 8. Drag-and-Drop File Zone
expected: The upload modal has a drag-and-drop zone. You can either drag a file onto it or click to browse. It should accept PDF, JPG, PNG, and TIFF files up to 20MB. Dropping an unsupported file type or a file over 20MB should show an error toast and NOT select the file.
result: pass

### 9. Pre-flight Version Warning
expected: In the upload modal, select a document type that already has an uploaded document for this HBL. A yellow warning banner should appear saying something like "A [type] already exists. Uploading will create version N, superseding the current version." This is informational — upload should still be allowed.
result: pass

### 10. Successful Upload Flow
expected: Select a document type, choose a valid file, and click Upload. The button should show a loading spinner. On success: a "Document uploaded successfully" toast appears, the modal closes, and the documents list refreshes to show the newly uploaded document with the correct version number.
result: pass

## Summary

total: 10
passed: 0
passed: 10
issues: 0
pending: 0
skipped: 0
## Gaps

- truth: "Documents section is visible and accessible by scrolling the HBL detail page"
  status: failed
  reason: "User reported: The Documents section renders below the timeline but the page won't scroll to it. The content area appears fixed-height with the Documents section outside the scrollable viewport. Users can't reach it."
  severity: major
  test: 1
  root_cause: "PageWithSidebar in packages/ui/src/makerkit/page.tsx uses h-screen (100vh fixed height) on the content container, preventing the page from scrolling to content below the fold"
  artifacts:
    - path: "packages/ui/src/makerkit/page.tsx"
      issue: "h-screen on line 46 constrains content to viewport height"
  missing:
    - "Change h-screen to min-h-screen so container can grow beyond viewport"
