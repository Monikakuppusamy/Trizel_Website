# Migration Files Cleanup Guide

## Overview
This document provides a clean, organized list of all migration files in the project, categorized by functionality and with recommendations for consolidation.

## Core Schema Migrations (Keep as-is)
These are foundational migrations that should remain unchanged:

```
20221215192558_schema.sql - Base schema setup
20240319163440_roles-seed.sql - Initial role definitions
20241007151024_delete-team-account.sql - Team account deletion functionality
20250301095452_one-time-tokens.sql - OTP functionality
20250302043537_mfa-rls-super-admin.sql - MFA and super admin setup
20250304104340_set-otp-search-path.sql - OTP search path fix
```

## Vendor Management System
These migrations handle vendor/LSP functionality:

```
20250108121001_vendor_management_system.sql - Initial vendor system
20250108142000_vendor_team_invitation_hook.sql - Vendor invitations
20250108150000_add_vendor_role.sql - Vendor role definition
20250109000000_fix_vendor_invitation_policy.sql - Vendor invitation policies
20250109000001_fix_cross_account_invitations.sql - Cross-account invitation fixes
20250109000002_add_customer_role.sql - Customer role
20250109000003_custom_roles_system.sql - Custom roles system
20250109000011_resend_business_invitation.sql - Business invitation resend
20250110000001_fix_resend_invitation_url.sql - URL fixes
```

## Rate Card Vendor Submission Fixes
Multiple fixes for vendor rate card submission (candidates for consolidation):

```
20250111120000_fix_vendor_rate_card_submission.sql
20250111130000_fix_vendor_submission_logic.sql
20250111131000_add_vendor_access_debug_function.sql
20250111140000_simplify_vendor_submission_access.sql
20250111141000_fix_rate_card_updated_at.sql
20250111142000_fix_jsonb_parsing.sql
```

## InAudit System (June 16)
Invoice auditing system:

```
20250616120000_inaudit_schema.sql - Main InAudit schema
20250616120001_inaudit_rls.sql - InAudit RLS policies
20250616120002_inaudit_roles.sql - InAudit roles
20250616120003_inaudit_functions.sql - InAudit functions
20250616120004_invoice-comments-and-seed-data.sql - Invoice comments
20250616120005_super_admin_setup.sql - Super admin setup
```

## Global Services/Locations (June 17-18)
Making services and locations global:

```
20250617120006_charge_codes_schema.sql - Charge codes schema
20250617120007_unlocode_schema.sql - UN/LOCODE schema
20250617120008_enhanced_rate_card_schema.sql - Enhanced rate card schema
20250617120009_unlocode_import_functions.sql - Import functions
20250617120010_sample_rate_card_data.sql - Sample data
20250617120011_fix_dashboard_function_permanent.sql - Dashboard fixes
20250617120012_add_account_id_to_rate_card_tables.sql - Account ID additions
20250617120013_comprehensive_schema_fixes.sql - Comprehensive fixes
20250617120014_enhanced_seed_data.sql - Enhanced seed data
20250617120015_make_service_types_charge_codes_global.sql - Global services
20250617120017_fix_carriers_global_migration.sql - Carriers fixes
20250618120000_carriers_global_simple.sql - Simplified carriers
20250618120001_final_carriers_global_migration.sql - Final carriers migration
```

## Rate Card Redesign (June 19)
Major rate card redesign:

```
20250619120000_rate_card_schema_redesign.sql - Main redesign
20250619120001_sample_rate_card_redesigned_data.sql - Sample data
20250619120002_add_incoterms_to_lane_pairs.sql - Incoterms
20250619120003_fix_lane_pair_summary_permissions.sql - Permissions fix
```

## UOM and Validation Engine (June 24-26)
Units of measurement and validation:

```
20250624120000_uom_management_schema.sql - UOM schema
20250624120001_locations_global_migration.sql - Locations migration
20250624120002_populate_initial_locations.sql - Initial locations
20250624120003_rate_validation_engine_schema.sql - Validation engine
20250624120004_rate_validation_triggers.sql - Validation triggers
20250624120025_add_validation_columns_to_line_items.sql - Line item columns
20250624120026_fix_container_sizes_relationship.sql - Container sizes
20250624120027_add_missing_container_size_fk.sql - Foreign key fix
20250624120028_fix_invoice_validation_summary.sql - Invoice validation
20250625120000_fix_rate_card_validation_constraints.sql - Constraints
20250625120001_fix_resolution_columns.sql - Resolution columns
20250625120002_fix_force_refresh_validation.sql - Force refresh
```

## Invoice and Approval System (June 27-29)
Invoice approval workflow:

```
20250627120001_fix_audit_trail_user_id.sql - Audit trail
20250627120002_add_invoice_dates.sql - Invoice dates
20250627120003_fix_production_security_issues.sql - Security fixes
20250628120000_invoice_approval_system.sql - Main approval system
20250628120001_enforce_invoice_validation_rules.sql - Validation rules
20250629120000_fix_notification_system.sql - Notification system
20250629120001_fix_approval_rls.sql - Approval RLS
20250629120002_simplify_approval_rls.sql - Simplified RLS
20250629120003_add_approval_audit_trail.sql - Audit trail
20250629120004_user_dashboard_functions.sql - Dashboard functions
20250629120005_fix_audit_trail_action_length.sql - Action length fix
20250629120006_fix_approval_function_overload.sql - Function overload
20250629120007_grant_approval_function_permissions.sql - Permissions
20250629120008_fix_approval_magic_link_access.sql - Magic link
20250629120011_remove_public_permissions.sql - Remove permissions
20250629120012_add_updated_at_to_invoices.sql - Updated at column
20250629120013_fix_validation_trigger.sql - Validation trigger
20250629120014_add_cancelled_approval_status.sql - Cancelled status
20250629120015_add_approval_update_policy.sql - Update policy
20250629120016_cancel_approval_function.sql - Cancel function
20250629120017_fix_approval_with_discrepancies.sql - Discrepancies
20250629120018_fix_approval_status_type.sql - Status type
20250629120019_shared_rate_cards_support.sql - Shared rate cards
20250629120020_import_sample_rate_cards_function.sql - Import function
20250629120021_fix_rate_cards_rls_policies.sql - RLS policies
20250629120022_add_rate_cards_permission_to_admin.sql - Admin permission
20250629120023_fix_user_accounts_view.sql - User accounts view
20250629120024_add_link_url_to_notifications.sql - Notification links
```

## Unified Platform Phase 1 (July 8-9)
Major platform unification:

```
20250708120001_unified_platform_phase1.sql - Main unification
20250708120002_update_team_account_workspace_function.sql - Workspace function
20250708120003_fix_team_account_workspace_super_admin.sql - Super admin fix
20250708120004_fix_team_account_workspace_type_mismatch.sql - Type mismatch
20250708120005_fix_all_type_mismatches.sql - All type mismatches
20250708120006_add_dashboard_view_column.sql - Dashboard view
20250708120007_seed_dashboard_widgets.sql - Dashboard widgets
20250708130001_link_rate_cards_to_vendors.sql - Link vendors
20250708160000_add_vendor_data_column.sql - Vendor data
20250708170000_fix_vendor_relationship_trigger.sql - Relationship trigger
20250708170001_fix_existing_vendor_invitations.sql - Vendor invitations
20250708180000_fix_vendor_account_type_check.sql - Account type check
20250708180001_cleanup_vendor_invitations.sql - Cleanup invitations
20250708180002_fix_vendor_invitation_acceptance.sql - Acceptance fix
20250708180003_fix_vendor_relationship_validation.sql - Validation fix
20250708190000_fix_vendor_rate_card_access.sql - Rate card access
20250708200000_seed_common_charge_codes.sql - Common charge codes
20250708210000_rate_card_update_approval_trigger.sql - Update trigger
20250708220000_add_member_management_permissions.sql - Member permissions
20250708230000_implement_planned_roles_system.sql - Planned roles
20250708231000_add_platform_permissions.sql - Platform permissions
20250708232000_assign_platform_permissions_to_roles.sql - Assign permissions
20250708232001_add_customer_role_permissions.sql - Customer permissions
```

## Admin Account Creation (July 9)
Admin functionality:

```
20250709000003_admin_create_account_function.sql - Create account
20250709000004_fix_admin_function_permissions.sql - Permissions
20250709000005_fix_admin_account_creation.sql - Creation fix
20250709000006_fix_random_bytes_function.sql - Random bytes
20250709000007_fix_invitation_role_constraint.sql - Role constraint
20250709000008_update_business_invitation_url.sql - Invitation URL
20250709000009_fix_business_account_email_conflict.sql - Email conflict
20250709000010_fix_business_claim_email_duplicate.sql - Email duplicate
```

## Email and Vendor Features (July 10-11)
Email ingestion and vendor features:

```
20250710000001_add_vendor_tracking_and_lane_validity.sql - Lane validity
20250710120000_create_email_ingestion_schema.sql - Email ingestion
20250710130000_create_vendor_charge_code_mapping_schema.sql - Charge mapping
20250711000002_simplify_vendor_rate_card_access.sql - Simplified access
20250711000005_add_vendor_insert_triggers.sql - Insert triggers
20250711000006_fix_custom_permission_grants.sql - Permission grants
```

## Rate Card Approval Notifications (July 11)
Notification system for rate card approvals:

```
20250711100000_rate_card_approval_notifications.sql - Main notifications
20250711110000_fix_rate_card_approval_notifications.sql - Notification fixes
20250711120000_fix_rate_card_csv_upload_notifications.sql - CSV upload
20250711130000_fix_vendor_manage_approvers_permission.sql - Approver permission
20250711140000_fix_email_queue_column_name.sql - Email queue
20250711150000_fix_notifications_table_columns.sql - Table columns
20250711160000_fix_user_specific_notifications.sql - User notifications
20250711170000_rate_card_approval_process.sql - Approval process
20250711180000_fix_rate_card_approval_constraints.sql - Constraints
20250711190000_rate_card_versioning_system.sql - Versioning system
20250711200000_fix_rate_card_version_permissions.sql - Version permissions
20250711210000_rate_card_archive_status.sql - Archive status
```

## LSP Profiles (July 12-14)
LSP account functionality:

```
20250712000000_lsp_profiles.sql - LSP profiles
20250712001000_add_lsp_profile_encryption.sql - Encryption
20250712002000_lsp_vendor_merge_support.sql - Vendor merge
20250712003000_enable_vendor_lsp_account_creation.sql - Account creation
20250712004000_add_get_vendor_profile_function.sql - Profile function
20250712005000_update_create_lsp_account_function.sql - Update function
20250713000001_fix_lsp_account_email_and_add_uom_to_charges.sql - Email and UOM
20250713000002_migrate_vendor_profile_to_lsp.sql - Profile migration
20250713120000_rate_card_transport_mode_phase1.sql - Transport mode
20250714000000_update_rate_card_id_format.sql - ID format
20250714000001_dismiss_rate_card_notifications_on_action.sql - Dismiss notifications
20250714100000_update_vendor_relationships_on_lsp_creation.sql - Update relationships
20250714110000_lsp_rate_card_multi_customer.sql - Multi-customer
20250714120000_fix_lsp_rate_card_creation.sql - Creation fix
20250714130000_fix_vendor_rate_card_delete.sql - Delete fix
20250714130001_fix_create_lsp_account_aggregate_error.sql - Aggregate error
20250714140000_fix_lsp_account_email_conflict.sql - Email conflict
20250714150000_fix_lsp_account_returning_clause.sql - Returning clause
20250714160000_fix_vendor_relationships_trigger_aggregate.sql - Trigger aggregate
20250714170000_fix_create_lsp_account_vendor_data.sql - Vendor data
20250714180000_fix_lsp_profile_required_fields.sql - Required fields
20250714190000_create_lsp_vendors_table.sql - Vendors table
20250714210000_fix_vendor_personal_account_rate_card_access.sql - Personal access
20250714220000_fix_rate_card_approval_activation.sql - Approval activation
20250714230000_fix_lsp_rate_card_visibility.sql - Visibility
20250714240000_auto_assign_vendor_rate_cards_to_customers.sql - Auto assign
20250714250000_fix_rate_card_vendor_account_sync.sql - Vendor sync
20250714260000_fix_lsp_rate_card_lane_pairs_query.sql - Lane pairs query
20250714270000_fix_vendor_relationships_returning_clause.sql - Returning clause
```

## Latest Fixes (July 15)
Most recent fixes for rate card submission and versioning:

```
20250715000000_fix_lsp_rate_card_submission.sql - LSP submission
20250715000001_add_vendor_name_to_rate_cards.sql - Vendor name
20250715000003_grant_version_function_permissions.sql - Version permissions
20250715000008_fix_rate_card_versioning_final.sql - Versioning fixes
20250715000009_fix_notifications_title_column.sql - Title column
20250715000010_fix_notifications_structure_complete.sql - Complete structure
20250715000011_fix_rate_card_submission_notifications.sql - Submission notifications
20250715000012_fix_notification_type_enum.sql - Type enum
20250715000013_fix_submit_rate_card_notification_type.sql - Submit type
20250715000015_fix_rate_card_permissions_safe.sql - Safe permissions
20250715000016_add_missing_rate_card_columns.sql - Missing columns
20250715000017_fix_approval_status_constraint.sql - Status constraint
20250715000018_fix_notification_type_issue.sql - Type issue
20250715000019_simple_submit_function.sql - Simple submit
20250715000020_fix_submit_with_correct_notifications.sql - Correct notifications
20250715000021_create_rate_card_approvers_table.sql - Approvers table
20250715000022_fix_submit_without_approvers_table.sql - Without approvers
20250715000023_fix_rate_card_approvals_final.sql - Final approvals fix
```

## Recommendations for Consolidation

### 1. Vendor Rate Card Submission Fixes (6 files → 1 file)
Combine all the January 11 fixes into a single migration:
- `20250111_consolidated_vendor_submission_fixes.sql`

### 2. Notification System Fixes (7 files → 1 file)
Combine all notification-related fixes from July 11:
- `20250711_consolidated_notification_system.sql`

### 3. LSP Account Fixes (10+ files → 2 files)
Split into:
- `20250714_lsp_account_creation_fixes.sql`
- `20250714_lsp_rate_card_management_fixes.sql`

### 4. Rate Card Approval Fixes (10+ files from July 15 → 2 files)
Split into:
- `20250715_rate_card_submission_fixes.sql`
- `20250715_rate_card_versioning_fixes.sql`

### 5. Invoice Approval System (15+ files → 3 files)
Split into:
- `20250629_invoice_approval_core.sql`
- `20250629_invoice_approval_notifications.sql`
- `20250629_invoice_approval_policies.sql`

## Migration Order Dependencies

1. **Core Schema** must run first
2. **Vendor Management** depends on Core Schema
3. **InAudit System** depends on Core Schema
4. **Global Services** depends on Core Schema
5. **Rate Card Redesign** depends on Global Services
6. **UOM and Validation** depends on Rate Card Redesign
7. **Invoice Approval** depends on Rate Card Redesign
8. **Unified Platform** depends on all above
9. **LSP Profiles** depends on Unified Platform
10. **Latest Fixes** depends on LSP Profiles

## Clean Migration Strategy

1. **Backup current database**
2. **Create consolidated migrations** as recommended above
3. **Test migrations** in a fresh database
4. **Remove old individual migrations** after successful consolidation
5. **Update migration timestamps** to maintain proper order

This consolidation would reduce the migration count from ~150 files to approximately 30-40 well-organized files.