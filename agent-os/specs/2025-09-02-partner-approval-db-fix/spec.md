# Spec Requirements Document

> Spec: Partner Approval Flow Database Fix
> Created: 2025-09-02
> Status: Planning

## Overview

Fix the database trigger function causing "relation rate_card_lane_pairs does not exist" error during partner rate card approval submission workflow.

## User Stories

### Partner Rate Card Approval Submission

As a partner LSP, I want to submit my rate cards for approval to the primary LSP, so that I can get my rates approved and start providing services through their platform.

When a partner submits a rate card for approval, the system should successfully update the rate card status to "submitted" and trigger the approval workflow without database errors. The partner should receive confirmation that their submission was successful.

## Spec Scope

1. **Database Function Search Path Fix** - Correct the missing search_path setting in the fix_lane_pair_ownership_after_update trigger function
2. **Table Reference Qualification** - Ensure all table references use proper public schema qualification
3. **Trigger Function Security** - Add SECURITY DEFINER permissions for proper function execution
4. **Error Resolution** - Eliminate the "relation does not exist" error during rate card status updates

## Out of Scope

- Changes to the partner rate card creation workflow
- Modifications to the approval email notification system
- Updates to partner dashboard or UI components
- Changes to other database trigger functions not causing this specific error

## Expected Deliverable

1. Partner rate card approval submissions complete successfully without database relation errors
2. The fix_lane_pair_ownership_after_update trigger function executes properly during rate card status updates
3. All existing partner approval workflow functionality remains intact and functional

## Spec Documentation

- Tasks: @agent-os/specs/2025-09-02-partner-approval-db-fix/tasks.md
- Technical Specification: @agent-os/specs/2025-09-02-partner-approval-db-fix/sub-specs/technical-spec.md