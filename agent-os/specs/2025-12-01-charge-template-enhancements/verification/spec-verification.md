# Specification Verification Report

## Verification Summary
- Overall Status: Issues Found
- Date: 2025-12-01
- Spec: Charge Template Enhancements - Phase 2
- Reusability Check: N/A (new feature enhancement)
- Test Writing Limits: Failed - Tests not specified

## Structural Verification (Checks 1-2)

### Check 1: Requirements Accuracy
Missing requirements.md file - Only idea.md exists

User Requirements from idea.md:
1. Multi-select: Junction tables for scalability (no performance issues)
2. Tax: Each charge has its own tax config + Team admin can configure taxes
3. Specificity: Block until acknowledged + Show impact + Notify LSPs and Vendors
4. Versioning: Notify both LSPs AND Vendors when templates change affect rate cards

Verification Against Spec:
- Junction tables for multi-select: Present and detailed in spec
- Each charge has currency AND tax config: Present in spec
- Team admin tax management: Present (account_tax_rates table + tax_rates.manage permission)
- Block until acknowledged: Present (InheritanceWarningDialog)
- Notify LSPs AND Vendors: Present in Task 8.5

All user requirements accurately captured in spec.md

### Check 2: Visual Assets
No visual assets found in planning/visuals folder
This is acceptable for a backend-heavy enhancement feature

## Content Validation (Checks 3-7)

### Check 3: Visual Design Tracking
Not applicable - no visual assets provided

### Check 4: Requirements Coverage

**Explicit Features Requested:**
- Multi-select for transport modes/container types/sizes: Covered in spec Section 1
- Junction tables (not arrays): Covered - proper normalized schema
- Country-specific tax configuration: Covered in spec Section 2
- Team admin tax management: Covered (account_tax_rates + permissions)
- Each charge has currency AND tax: Covered (charge_template_charge_taxes)
- Specificity scoring with inheritance: Covered in spec Section 3
- Block creation until acknowledged: Covered (InheritanceWarningDialog)
- Template versioning: Covered in spec Section 4
- Notify LSPs AND Vendors: Covered in Task 8.5

**Implicit Needs:**
- RLS policies for tax tables: Present in Task 1.3-1.4
- Data migration strategy: Present in spec "Migration Strategy" section
- Performance considerations for matching: Addressed via junction table indexes

**Out-of-Scope Items:**
Properly documented:
- Automatic propagation to rate cards (manual upgrade only)
- Template approval workflow
- Template import/export
- Tax calculation on invoice extraction
- Historical tax rate lookups

### Check 5: Core Specification Issues

**Goal Alignment:**
Goal clearly states four enhancement areas matching user requirements

**User Stories:**
- All four user stories directly aligned with requirements
- Covers LSP user needs, Team Admin needs, inheritance warnings, and notifications

**Core Requirements:**
All requirements sections (1-4) map to user's explicit requests:
1. Multi-select with junction tables
2. Tax configuration system (super admin + team admin)
3. Specificity scoring with inheritance validation
4. Template versioning and notifications

**Out of Scope:**
Properly documented and reasonable exclusions

**Reusability Notes:**
Not applicable - this is an enhancement to existing charge template system

### Check 6: Task List Detailed Validation

**Critical Issue - Test Writing Limits:**
FAILED - No test tasks specified in any task group
- Implementation tasks (Groups 1-8) do not specify test writing
- No test verification subtasks
- No testing-engineer task group
- Expected: 2-8 tests per implementation group (~16-34 total)
- Actual: 0 tests specified

**Task Specificity:**
- All tasks are specific and actionable
- Each database task specifies exact fields and constraints
- Each UI task specifies exact component names and file paths
- Service tasks specify function names and responsibilities

**Traceability:**
- Task Group 1: Maps to tax configuration (Section 2)
- Task Group 2: Maps to multi-select support (Section 1)
- Task Group 3: Maps to versioning and inheritance (Sections 3-4)
- Task Group 4: Maps to super admin tax UI (Section 2)
- Task Group 5: Maps to team admin tax UI (Section 2)
- Task Group 6: Maps to template UI enhancements (Sections 1-2)
- Task Group 7: Maps to inheritance validation (Section 3)
- Task Group 8: Maps to versioning and notifications (Section 4)

**Scope Alignment:**
All tasks directly implement features from spec
No tasks for out-of-scope features

**Visual Alignment:**
Not applicable - no visual assets

**Task Count per Group:**
- Task Group 1: 6 tasks (database migrations)
- Task Group 2: 7 tasks (database migrations)
- Task Group 3: 7 tasks (database migrations)
- Task Group 4: 7 tasks (super admin UI)
- Task Group 5: 5 tasks (team admin UI)
- Task Group 6: 7 tasks (template UI)
- Task Group 7: 5 tasks (inheritance validation)
- Task Group 8: 7 tasks (versioning and notifications)

All within acceptable range (3-10 tasks per group)

**Dependencies:**
- Properly documented in each task group header
- Parallel execution identified (Groups 1 & 2, Groups 4 & 5)
- Sequential dependencies respect data requirements
- Execution order diagram provided

### Check 7: Reusability and Over-Engineering Check

**Reusability:**
Not applicable - this is an enhancement to existing charge template system
- Builds on Phase 1 location-based templates
- No similar features mentioned to reuse

**Over-Engineering Concerns:**
No significant over-engineering detected:
- Junction tables are the correct normalized approach for multi-select
- Tax system follows proper hierarchical structure (jurisdiction > type > account rate)
- Versioning system is appropriately scoped (snapshot on change)
- Deviation tracking is necessary for audit trail

**Appropriate Complexity:**
All features serve explicit user requirements:
- Multi-select via junctions: Scalability requirement
- Tax hierarchy: Country-specific rates requirement
- Inheritance validation: Block until acknowledged requirement
- Versioning: Rate card impact tracking requirement

## User Standards & Preferences Compliance

### Migration Standards Compliance
Tasks correctly follow migration workflow from CLAUDE.md and standards:
- Ask user to run: `pnpm --filter web supabase migration new <name>`
- Write SQL to migration file
- Ask user to run: `pnpm --filter web supabase db push`
- Ask user to run: `pnpm supabase:web:typegen`
- NEVER use reset commands

Migration tasks (1.1-1.6, 2.1-2.7, 3.1-3.7) correctly specify this workflow

### Database Security Compliance

**Critical Issue - RLS Policies:**
Tasks 1.3 and 1.4 mention RLS policies but lack detail:
- Task 1.3: "RLS: Users with tax_rates.manage permission can CRUD"
- Task 1.4: "RLS: Inherit from parent charge/template"

Missing specific RLS policy SQL:
- account_tax_rates needs explicit policy using public.has_permission()
- charge_template_charge_taxes needs policy leveraging parent template RLS
- Should reference existing helper functions from schemas/06-roles-permissions.sql

**Security Definer Functions:**
Not applicable - no SECURITY DEFINER functions proposed

**Helper Function Usage:**
Spec correctly references existing permissions system:
- Uses public.has_permission() for tax_rates.manage
- Adds new permissions to app_permissions enum (correct approach)

### Test Writing Standards Compliance

FAILED - Tasks do not follow test writing standards:
- Standard requires: "Write Minimal Tests During Development"
- Standard requires: "2-8 focused tests maximum per implementation group"
- Standard requires: "Test verification subtasks run ONLY newly written tests"
- Tasks specify: No tests at all

Should have:
- Implementation groups 1-8: Each specify 2-8 tests for critical paths
- Total expected: ~16-34 tests across all groups
- Test verification subtasks after implementation
- Testing-engineer group with max 10 additional tests if needed

## Critical Issues

1. **Missing Test Specifications (BLOCKING)**
   - No test tasks in any implementation group
   - Violates test writing standards requiring 2-8 tests per group
   - Must add test subtasks to each implementation group
   - Must add test verification subtasks
   - Must add testing-engineer task group (max 10 tests)

2. **Incomplete RLS Policy Details (CRITICAL)**
   - Tasks 1.3 and 1.4 need explicit RLS policy SQL
   - Must specify exact policy names and conditions
   - Must reference existing helper functions (public.has_permission)
   - Must follow security patterns from existing schemas

3. **Missing Tax Jurisdiction Seeding Details**
   - Task 1.1 mentions "Seed common jurisdictions" but seeds should NOT be in migrations
   - Must clarify: Initial jurisdictions should be in seed.sql, not migration
   - Migration should only create the table structure

## Minor Issues

1. **Vague RLS Descriptions**
   - Task 1.3: "Users with tax_rates.manage permission can CRUD" - needs specific policy syntax
   - Task 1.4: "Inherit from parent charge/template" - needs to explain how inheritance works in RLS context

2. **Junction Table RLS Not Specified**
   - Tasks 2.1-2.3 create junction tables but don't specify RLS policies
   - Should explicitly state: RLS inherited from parent charge_templates table

3. **Migration Naming Convention**
   - Some migration names could be more descriptive
   - Example: Task 1.6 "add_tax_permissions" could be "add_tax_rate_management_permissions"

4. **Version Migration Missing**
   - Task 3.1 creates charge_template_versions but doesn't specify initial version creation for existing templates
   - Should add subtask: "Create version 1 for all existing templates"

5. **No Error Handling Guidance**
   - UI tasks don't specify error handling patterns
   - Should reference error handling standards from global/error-handling.md

## Over-Engineering Concerns

None identified - all proposed features serve explicit user requirements:
- Junction tables: Required for scalability
- Tax hierarchy: Required for country-specific taxes
- Inheritance validation: Required to block until acknowledged
- Versioning: Required for rate card impact tracking

## Recommendations

### MUST FIX (Blocking Implementation):

1. **Add Test Specifications to All Task Groups**
   ```
   Add to each implementation group (1-8):
   - [ ] X.Y Write 2-8 focused tests for critical paths
     - Test happy path scenarios
     - Test permission checks
     - Test data validation
   - [ ] X.Z Verify tests pass
     - Run ONLY newly written tests
     - Fix any failures

   Add new Task Group 9: Testing Engineer
   - [ ] 9.1 Review existing test coverage
   - [ ] 9.2 Add maximum 10 additional tests for edge cases
   - [ ] 9.3 Run full test suite verification
   ```

2. **Expand RLS Policy Details in Migration Tasks**
   ```
   Task 1.3 should include:
   - [ ] 1.3.1 Create account_tax_rates table
   - [ ] 1.3.2 Create RLS policy "account_tax_rates_read"
     USING (account_id = auth.uid() OR public.has_role_on_account(account_id))
   - [ ] 1.3.3 Create RLS policy "account_tax_rates_manage"
     WITH CHECK (public.has_permission(auth.uid(), account_id, 'tax_rates.manage'))

   Task 1.4 should include:
   - [ ] 1.4.1 Create charge_template_charge_taxes table
   - [ ] 1.4.2 Create RLS policy inheriting from parent charge template
     Using EXISTS subquery to check parent charge's template RLS
   ```

3. **Separate Seed Data from Migrations**
   ```
   Task 1.1 should:
   - Create table structure ONLY in migration
   - Add note: "Initial jurisdictions added via seed.sql for local dev"
   - Create separate subtask: "Update seed.sql with common jurisdictions"
   ```

### SHOULD FIX (Quality Improvements):

4. **Add RLS Policies to Junction Tables**
   ```
   Tasks 2.1-2.3 should each add:
   - Create RLS policy inheriting from parent charge_templates table
   ```

5. **Add Initial Versioning for Existing Templates**
   ```
   Task 3.1 should add subtask:
   - [ ] 3.1.X Create version 1 for all existing charge_templates
   ```

6. **Improve Migration Naming**
   ```
   More descriptive names:
   - create_tax_rate_management_permissions (instead of add_tax_permissions)
   - create_template_multi_select_junctions (instead of create_template_junction_tables)
   ```

7. **Add Error Handling References**
   ```
   UI tasks should reference:
   - Standard error handling patterns from global/error-handling.md
   - Toast notifications for user feedback
   - Validation error display patterns
   ```

8. **Add Data Migration Verification**
   ```
   Task 2.4 (migrate to junction tables) should add:
   - [ ] 2.4.X Verify migration: Count original records = count junction records
   ```

## Standards Compliance Summary

- Migration Workflow: PASSED - Correctly uses pnpm commands
- Security (RLS): FAILED - Missing detailed policies
- Test Writing: FAILED - No tests specified (expected 16-34 tests)
- Database Design: PASSED - Proper normalization and constraints
- Permissions: PASSED - Uses existing permission system correctly
- File Organization: PASSED - Follows Next.js App Router conventions

## Conclusion

The specification accurately captures all user requirements and provides a well-structured implementation plan. The database schema design is sound with proper normalization using junction tables for multi-select support and a hierarchical tax configuration system.

However, there are two BLOCKING issues that must be addressed before implementation:

1. **Missing Test Specifications**: The tasks completely omit test writing, which violates the testing standards requiring 2-8 focused tests per implementation group. Tests must be added to each task group with verification subtasks.

2. **Incomplete RLS Policies**: The migration tasks mention RLS but lack the specific SQL policies needed. Each table creation must include explicit RLS policy definitions following the security patterns from existing schemas.

Additionally, there is a critical distinction needed between migration data (schema only) and seed data (development jurisdictions), which should be clarified in Task 1.1.

Once these issues are addressed, the specification will be ready for implementation. The proposed architecture is not over-engineered - each feature serves an explicit user requirement and follows best practices for scalability and maintainability.

**Status: REQUIRES REVISION**
- Fix test specifications (add ~16-34 tests across groups)
- Fix RLS policy details in migration tasks
- Fix seed vs migration data separation
- Then: Ready for implementation
