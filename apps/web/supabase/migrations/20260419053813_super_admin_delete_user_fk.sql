-- Migration: super_admin_delete_user_fk
-- Phase 32 (TRZ-7). Per-column rationale: .planning/phases/32-super-admin-delete-user-fk-migration/32-DISCOVERY-FKS.md
-- Context: .planning/phases/32-super-admin-delete-user-fk-migration/32-CONTEXT.md
--
-- Eliminates the foreign_key_violation (SQLSTATE 23503) that prevents Super Admin
-- from hard-deleting auth.users rows. Gives every public.* FK to auth.users(id)
-- an explicit ON DELETE action (CASCADE for ownership; SET NULL for audit/metadata).
--
-- Policy (per D-02 heuristic):
--   - Audit / history / metadata columns -> ON DELETE SET NULL.
--   - Ownership / personal-association columns -> ON DELETE CASCADE (all already
--     correct in this codebase; verified, no edit).
--   - Ambiguous -> defaulted to ON DELETE SET NULL (data-preserving).
--
-- Safety: every DROP CONSTRAINT uses IF EXISTS for idempotency (Pitfall 1/6).
--         every NOT NULL -> nullable column gets DROP NOT NULL BEFORE the FK redefinition (Pitfall 2).
--         final DO $$ assertion (D-07) fails the migration if any FK to auth.users
--         in public.* still has NO ACTION / RESTRICT.
--
-- Source of truth: .planning/phases/32-super-admin-delete-user-fk-migration/32-DISCOVERY-FKS.md
-- (155 FK rows enumerated against live Dev DB on 2026-04-19; this migration
--  emits one ALTER block per row where current action != target action.)


-- ============================================================
-- Table: public.account_custom_roles
-- Columns: created_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.account_custom_roles
  DROP CONSTRAINT IF EXISTS account_custom_roles_created_by_fkey;

ALTER TABLE public.account_custom_roles
  ADD CONSTRAINT account_custom_roles_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.account_documents
-- Columns: reviewed_by (nullable, NO ACTION -> SET NULL), uploaded_by (nullable, NO ACTION -> SET NULL), verified_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.account_documents
  DROP CONSTRAINT IF EXISTS account_documents_reviewed_by_fkey;

ALTER TABLE public.account_documents
  ADD CONSTRAINT account_documents_reviewed_by_fkey
  FOREIGN KEY (reviewed_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.account_documents
  DROP CONSTRAINT IF EXISTS account_documents_uploaded_by_fkey;

ALTER TABLE public.account_documents
  ADD CONSTRAINT account_documents_uploaded_by_fkey
  FOREIGN KEY (uploaded_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.account_documents
  DROP CONSTRAINT IF EXISTS account_documents_verified_by_fkey;

ALTER TABLE public.account_documents
  ADD CONSTRAINT account_documents_verified_by_fkey
  FOREIGN KEY (verified_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.account_exchange_rates
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.account_exchange_rates
  DROP CONSTRAINT IF EXISTS account_exchange_rates_created_by_fkey;

ALTER TABLE public.account_exchange_rates
  ADD CONSTRAINT account_exchange_rates_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.account_exchange_rates
  DROP CONSTRAINT IF EXISTS account_exchange_rates_updated_by_fkey;

ALTER TABLE public.account_exchange_rates
  ADD CONSTRAINT account_exchange_rates_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.account_subscriptions
-- Columns: approved_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.account_subscriptions
  DROP CONSTRAINT IF EXISTS account_subscriptions_approved_by_fkey;

ALTER TABLE public.account_subscriptions
  ADD CONSTRAINT account_subscriptions_approved_by_fkey
  FOREIGN KEY (approved_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.account_tax_rates
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.account_tax_rates
  DROP CONSTRAINT IF EXISTS account_tax_rates_created_by_fkey;

ALTER TABLE public.account_tax_rates
  ADD CONSTRAINT account_tax_rates_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.account_tax_rates
  DROP CONSTRAINT IF EXISTS account_tax_rates_updated_by_fkey;

ALTER TABLE public.account_tax_rates
  ADD CONSTRAINT account_tax_rates_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.accounts
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- Note: primary_owner_user_id already has ON DELETE CASCADE (verified, no edit).
-- ============================================================

ALTER TABLE public.accounts
  DROP CONSTRAINT IF EXISTS accounts_created_by_fkey;

ALTER TABLE public.accounts
  ADD CONSTRAINT accounts_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.accounts
  DROP CONSTRAINT IF EXISTS accounts_updated_by_fkey;

ALTER TABLE public.accounts
  ADD CONSTRAINT accounts_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.accounts_memberships
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- Note: user_id already has ON DELETE CASCADE (verified, no edit).
-- ============================================================

ALTER TABLE public.accounts_memberships
  DROP CONSTRAINT IF EXISTS accounts_memberships_created_by_fkey;

ALTER TABLE public.accounts_memberships
  ADD CONSTRAINT accounts_memberships_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.accounts_memberships
  DROP CONSTRAINT IF EXISTS accounts_memberships_updated_by_fkey;

ALTER TABLE public.accounts_memberships
  ADD CONSTRAINT accounts_memberships_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.activities
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.activities
  DROP CONSTRAINT IF EXISTS activities_created_by_fkey;

ALTER TABLE public.activities
  ADD CONSTRAINT activities_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.activities
  DROP CONSTRAINT IF EXISTS activities_updated_by_fkey;

ALTER TABLE public.activities
  ADD CONSTRAINT activities_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.agreement_types
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.agreement_types
  DROP CONSTRAINT IF EXISTS agreement_types_created_by_fkey;

ALTER TABLE public.agreement_types
  ADD CONSTRAINT agreement_types_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.agreement_types
  DROP CONSTRAINT IF EXISTS agreement_types_updated_by_fkey;

ALTER TABLE public.agreement_types
  ADD CONSTRAINT agreement_types_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.ai_provider_api_keys
-- Columns: created_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.ai_provider_api_keys
  DROP CONSTRAINT IF EXISTS ai_provider_api_keys_created_by_fkey;

ALTER TABLE public.ai_provider_api_keys
  ADD CONSTRAINT ai_provider_api_keys_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.audit_logs
-- Columns: user_id (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.audit_logs
  DROP CONSTRAINT IF EXISTS audit_logs_user_id_fkey;

ALTER TABLE public.audit_logs
  ADD CONSTRAINT audit_logs_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.carrier_tariffs
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.carrier_tariffs
  DROP CONSTRAINT IF EXISTS carrier_tariffs_created_by_fkey;

ALTER TABLE public.carrier_tariffs
  ADD CONSTRAINT carrier_tariffs_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.carrier_tariffs
  DROP CONSTRAINT IF EXISTS carrier_tariffs_updated_by_fkey;

ALTER TABLE public.carrier_tariffs
  ADD CONSTRAINT carrier_tariffs_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.carriers
-- Columns: created_by (nullable, NO ACTION -> SET NULL), reviewed_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.carriers
  DROP CONSTRAINT IF EXISTS carriers_created_by_fkey;

ALTER TABLE public.carriers
  ADD CONSTRAINT carriers_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.carriers
  DROP CONSTRAINT IF EXISTS carriers_reviewed_by_fkey;

ALTER TABLE public.carriers
  ADD CONSTRAINT carriers_reviewed_by_fkey
  FOREIGN KEY (reviewed_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.carriers
  DROP CONSTRAINT IF EXISTS carriers_updated_by_fkey;

ALTER TABLE public.carriers
  ADD CONSTRAINT carriers_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.charge_codes
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.charge_codes
  DROP CONSTRAINT IF EXISTS charge_codes_created_by_fkey;

ALTER TABLE public.charge_codes
  ADD CONSTRAINT charge_codes_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.charge_codes
  DROP CONSTRAINT IF EXISTS charge_codes_updated_by_fkey;

ALTER TABLE public.charge_codes
  ADD CONSTRAINT charge_codes_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.charge_template_deviations
-- Columns: acknowledged_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.charge_template_deviations
  DROP CONSTRAINT IF EXISTS charge_template_deviations_acknowledged_by_fkey;

ALTER TABLE public.charge_template_deviations
  ADD CONSTRAINT charge_template_deviations_acknowledged_by_fkey
  FOREIGN KEY (acknowledged_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.charge_template_versions
-- Columns: created_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.charge_template_versions
  DROP CONSTRAINT IF EXISTS charge_template_versions_created_by_fkey;

ALTER TABLE public.charge_template_versions
  ADD CONSTRAINT charge_template_versions_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.charge_templates
-- Columns: created_by (nullable, NO ACTION -> SET NULL), published_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.charge_templates
  DROP CONSTRAINT IF EXISTS charge_templates_created_by_fkey;

ALTER TABLE public.charge_templates
  ADD CONSTRAINT charge_templates_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.charge_templates
  DROP CONSTRAINT IF EXISTS charge_templates_published_by_fkey;

ALTER TABLE public.charge_templates
  ADD CONSTRAINT charge_templates_published_by_fkey
  FOREIGN KEY (published_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.charge_templates
  DROP CONSTRAINT IF EXISTS charge_templates_updated_by_fkey;

ALTER TABLE public.charge_templates
  ADD CONSTRAINT charge_templates_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.container_sizes
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.container_sizes
  DROP CONSTRAINT IF EXISTS container_sizes_created_by_fkey;

ALTER TABLE public.container_sizes
  ADD CONSTRAINT container_sizes_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.container_sizes
  DROP CONSTRAINT IF EXISTS container_sizes_updated_by_fkey;

ALTER TABLE public.container_sizes
  ADD CONSTRAINT container_sizes_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.customer_activities
-- Columns: created_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.customer_activities
  DROP CONSTRAINT IF EXISTS customer_activities_created_by_fkey;

ALTER TABLE public.customer_activities
  ADD CONSTRAINT customer_activities_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.customer_invitations
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.customer_invitations
  DROP CONSTRAINT IF EXISTS customer_invitations_created_by_fkey;

ALTER TABLE public.customer_invitations
  ADD CONSTRAINT customer_invitations_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.customer_invitations
  DROP CONSTRAINT IF EXISTS customer_invitations_updated_by_fkey;

ALTER TABLE public.customer_invitations
  ADD CONSTRAINT customer_invitations_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.customer_relationships
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.customer_relationships
  DROP CONSTRAINT IF EXISTS customer_relationships_created_by_fkey;

ALTER TABLE public.customer_relationships
  ADD CONSTRAINT customer_relationships_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.customer_relationships
  DROP CONSTRAINT IF EXISTS customer_relationships_updated_by_fkey;

ALTER TABLE public.customer_relationships
  ADD CONSTRAINT customer_relationships_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.discrepancy_resolutions
-- Columns: created_by (NOT NULL, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.discrepancy_resolutions
  ALTER COLUMN created_by DROP NOT NULL;

ALTER TABLE public.discrepancy_resolutions
  DROP CONSTRAINT IF EXISTS discrepancy_resolutions_created_by_fkey;

ALTER TABLE public.discrepancy_resolutions
  ADD CONSTRAINT discrepancy_resolutions_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

COMMENT ON COLUMN public.discrepancy_resolutions.created_by IS
  'User reference. NULL after that user is deleted; NULL also for service-role / Edge Function operations.';

ALTER TABLE public.discrepancy_resolutions
  DROP CONSTRAINT IF EXISTS discrepancy_resolutions_updated_by_fkey;

ALTER TABLE public.discrepancy_resolutions
  ADD CONSTRAINT discrepancy_resolutions_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.email_settings
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.email_settings
  DROP CONSTRAINT IF EXISTS email_settings_created_by_fkey;

ALTER TABLE public.email_settings
  ADD CONSTRAINT email_settings_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.email_settings
  DROP CONSTRAINT IF EXISTS email_settings_updated_by_fkey;

ALTER TABLE public.email_settings
  ADD CONSTRAINT email_settings_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.event_trigger_types
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.event_trigger_types
  DROP CONSTRAINT IF EXISTS event_trigger_types_created_by_fkey;

ALTER TABLE public.event_trigger_types
  ADD CONSTRAINT event_trigger_types_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.event_trigger_types
  DROP CONSTRAINT IF EXISTS event_trigger_types_updated_by_fkey;

ALTER TABLE public.event_trigger_types
  ADD CONSTRAINT event_trigger_types_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.invoice_approval_audit
-- Columns: action_by (NOT NULL, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.invoice_approval_audit
  ALTER COLUMN action_by DROP NOT NULL;

ALTER TABLE public.invoice_approval_audit
  DROP CONSTRAINT IF EXISTS invoice_approval_audit_action_by_fkey;

ALTER TABLE public.invoice_approval_audit
  ADD CONSTRAINT invoice_approval_audit_action_by_fkey
  FOREIGN KEY (action_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

COMMENT ON COLUMN public.invoice_approval_audit.action_by IS
  'User reference. NULL after that user is deleted; NULL also for service-role / Edge Function operations.';


-- ============================================================
-- Table: public.invoice_approval_requests
-- Columns: approver_user_id (nullable, NO ACTION -> SET NULL), requested_by (NOT NULL, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.invoice_approval_requests
  DROP CONSTRAINT IF EXISTS invoice_approval_requests_approver_user_id_fkey;

ALTER TABLE public.invoice_approval_requests
  ADD CONSTRAINT invoice_approval_requests_approver_user_id_fkey
  FOREIGN KEY (approver_user_id) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.invoice_approval_requests
  ALTER COLUMN requested_by DROP NOT NULL;

ALTER TABLE public.invoice_approval_requests
  DROP CONSTRAINT IF EXISTS invoice_approval_requests_requested_by_fkey;

ALTER TABLE public.invoice_approval_requests
  ADD CONSTRAINT invoice_approval_requests_requested_by_fkey
  FOREIGN KEY (requested_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

COMMENT ON COLUMN public.invoice_approval_requests.requested_by IS
  'User reference. NULL after that user is deleted; NULL also for service-role / Edge Function operations.';


-- ============================================================
-- Table: public.invoice_approval_tokens
-- Columns: created_by (nullable, NO ACTION -> SET NULL), used_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.invoice_approval_tokens
  DROP CONSTRAINT IF EXISTS invoice_approval_tokens_created_by_fkey;

ALTER TABLE public.invoice_approval_tokens
  ADD CONSTRAINT invoice_approval_tokens_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.invoice_approval_tokens
  DROP CONSTRAINT IF EXISTS invoice_approval_tokens_used_by_fkey;

ALTER TABLE public.invoice_approval_tokens
  ADD CONSTRAINT invoice_approval_tokens_used_by_fkey
  FOREIGN KEY (used_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.invoice_audit_trail
-- Columns: user_id (nullable, NO ACTION -> SET NULL)
-- ============================================================

-- Already nullable per migration 20251129032259; this DROP NOT NULL
-- is a no-op preserved for migration self-containedness.
ALTER TABLE public.invoice_audit_trail
  ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE public.invoice_audit_trail
  DROP CONSTRAINT IF EXISTS invoice_audit_trail_user_id_fkey;

ALTER TABLE public.invoice_audit_trail
  ADD CONSTRAINT invoice_audit_trail_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.invoice_comments
-- Columns: assignee_user_id (nullable, NO ACTION -> SET NULL), created_by (NOT NULL, NO ACTION -> SET NULL), resolved_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.invoice_comments
  DROP CONSTRAINT IF EXISTS invoice_comments_assignee_user_id_fkey;

ALTER TABLE public.invoice_comments
  ADD CONSTRAINT invoice_comments_assignee_user_id_fkey
  FOREIGN KEY (assignee_user_id) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.invoice_comments
  ALTER COLUMN created_by DROP NOT NULL;

ALTER TABLE public.invoice_comments
  DROP CONSTRAINT IF EXISTS invoice_comments_created_by_fkey;

ALTER TABLE public.invoice_comments
  ADD CONSTRAINT invoice_comments_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

COMMENT ON COLUMN public.invoice_comments.created_by IS
  'User reference. NULL after that user is deleted; NULL also for service-role / Edge Function operations.';

ALTER TABLE public.invoice_comments
  DROP CONSTRAINT IF EXISTS invoice_comments_resolved_by_fkey;

ALTER TABLE public.invoice_comments
  ADD CONSTRAINT invoice_comments_resolved_by_fkey
  FOREIGN KEY (resolved_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.invoice_comments
  DROP CONSTRAINT IF EXISTS invoice_comments_updated_by_fkey;

ALTER TABLE public.invoice_comments
  ADD CONSTRAINT invoice_comments_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.invoice_validation_results
-- Columns: created_by (nullable, NO ACTION -> SET NULL), resolved_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.invoice_validation_results
  DROP CONSTRAINT IF EXISTS invoice_validation_results_created_by_fkey;

ALTER TABLE public.invoice_validation_results
  ADD CONSTRAINT invoice_validation_results_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.invoice_validation_results
  DROP CONSTRAINT IF EXISTS invoice_validation_results_resolved_by_fkey;

ALTER TABLE public.invoice_validation_results
  ADD CONSTRAINT invoice_validation_results_resolved_by_fkey
  FOREIGN KEY (resolved_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.invoice_validation_results
  DROP CONSTRAINT IF EXISTS invoice_validation_results_updated_by_fkey;

ALTER TABLE public.invoice_validation_results
  ADD CONSTRAINT invoice_validation_results_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.invoice_validations
-- Columns: reviewed_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.invoice_validations
  DROP CONSTRAINT IF EXISTS invoice_validations_reviewed_by_fkey;

ALTER TABLE public.invoice_validations
  ADD CONSTRAINT invoice_validations_reviewed_by_fkey
  FOREIGN KEY (reviewed_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.invoices
-- Columns: approved_by (nullable, NO ACTION -> SET NULL), created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.invoices
  DROP CONSTRAINT IF EXISTS invoices_approved_by_fkey;

ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_approved_by_fkey
  FOREIGN KEY (approved_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.invoices
  DROP CONSTRAINT IF EXISTS invoices_created_by_fkey;

ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.invoices
  DROP CONSTRAINT IF EXISTS invoices_updated_by_fkey;

ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.lane_pairs
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.lane_pairs
  DROP CONSTRAINT IF EXISTS lane_pairs_created_by_fkey;

ALTER TABLE public.lane_pairs
  ADD CONSTRAINT lane_pairs_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.lane_pairs
  DROP CONSTRAINT IF EXISTS lane_pairs_updated_by_fkey;

ALTER TABLE public.lane_pairs
  ADD CONSTRAINT lane_pairs_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.line_item_validations
-- Columns: resolved_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.line_item_validations
  DROP CONSTRAINT IF EXISTS line_item_validations_resolved_by_fkey;

ALTER TABLE public.line_item_validations
  ADD CONSTRAINT line_item_validations_resolved_by_fkey
  FOREIGN KEY (resolved_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.locations
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.locations
  DROP CONSTRAINT IF EXISTS locations_created_by_fkey;

ALTER TABLE public.locations
  ADD CONSTRAINT locations_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.locations
  DROP CONSTRAINT IF EXISTS locations_updated_by_fkey;

ALTER TABLE public.locations
  ADD CONSTRAINT locations_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.lsp_account_applications
-- Columns: applicant_user_id (NOT NULL, NO ACTION -> SET NULL), reviewed_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.lsp_account_applications
  ALTER COLUMN applicant_user_id DROP NOT NULL;

ALTER TABLE public.lsp_account_applications
  DROP CONSTRAINT IF EXISTS lsp_account_applications_applicant_user_id_fkey;

ALTER TABLE public.lsp_account_applications
  ADD CONSTRAINT lsp_account_applications_applicant_user_id_fkey
  FOREIGN KEY (applicant_user_id) REFERENCES auth.users(id)
  ON DELETE SET NULL;

COMMENT ON COLUMN public.lsp_account_applications.applicant_user_id IS
  'User reference. NULL after that user is deleted; NULL also for service-role / Edge Function operations.';

ALTER TABLE public.lsp_account_applications
  DROP CONSTRAINT IF EXISTS lsp_account_applications_reviewed_by_fkey;

ALTER TABLE public.lsp_account_applications
  ADD CONSTRAINT lsp_account_applications_reviewed_by_fkey
  FOREIGN KEY (reviewed_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.lsp_profiles
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL), verified_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.lsp_profiles
  DROP CONSTRAINT IF EXISTS lsp_profiles_created_by_fkey;

ALTER TABLE public.lsp_profiles
  ADD CONSTRAINT lsp_profiles_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.lsp_profiles
  DROP CONSTRAINT IF EXISTS lsp_profiles_updated_by_fkey;

ALTER TABLE public.lsp_profiles
  ADD CONSTRAINT lsp_profiles_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.lsp_profiles
  DROP CONSTRAINT IF EXISTS lsp_profiles_verified_by_fkey;

ALTER TABLE public.lsp_profiles
  ADD CONSTRAINT lsp_profiles_verified_by_fkey
  FOREIGN KEY (verified_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.lsp_vendors
-- Columns: created_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.lsp_vendors
  DROP CONSTRAINT IF EXISTS lsp_vendors_created_by_fkey;

ALTER TABLE public.lsp_vendors
  ADD CONSTRAINT lsp_vendors_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.master_bills
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.master_bills
  DROP CONSTRAINT IF EXISTS master_bills_created_by_fkey;

ALTER TABLE public.master_bills
  ADD CONSTRAINT master_bills_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.master_bills
  DROP CONSTRAINT IF EXISTS master_bills_updated_by_fkey;

ALTER TABLE public.master_bills
  ADD CONSTRAINT master_bills_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.notification_events  [Dev-only — guarded for cross-env tolerance]
-- Column: actor_id  (nullable; new action: SET NULL)
--
-- This table exists in the Dev environment but NOT in QA/Prod (operator-confirmed
-- 2026-04-19 schema diff). Wrap the FK redefinition in a runtime existence check
-- using EXECUTE so static-parse ALTER doesn't reject the migration on envs where
-- the table is absent. The D-07 final assertion below still walks pg_constraint
-- at runtime and correctly tolerates missing-table scenarios.
-- ============================================================

do $$
begin
  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'notification_events'
  ) then
    execute 'ALTER TABLE public.notification_events DROP CONSTRAINT IF EXISTS notification_events_actor_id_fkey';
    execute 'ALTER TABLE public.notification_events ADD CONSTRAINT notification_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL';
  else
    raise notice 'public.notification_events does not exist on this env — skipping FK alteration';
  end if;
end $$;


-- ============================================================
-- Table: public.vendor_tolerance_overrides  [Local+QA only, not in Dev — guarded]
-- Columns: created_by, updated_by  (both nullable; new action: SET NULL)
--
-- This table exists on local and QA but NOT on Dev (operator-confirmed
-- 2026-04-19 schema diff). Wrap the FK redefinitions in a runtime
-- existence check using EXECUTE so the migration loads cleanly on Dev
-- where the table is absent. The D-07 final assertion correctly treats
-- missing-table scenarios as "no FKs to check" for this table.
-- ============================================================

do $$
begin
  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'vendor_tolerance_overrides'
  ) then
    execute 'ALTER TABLE public.vendor_tolerance_overrides DROP CONSTRAINT IF EXISTS vendor_tolerance_overrides_created_by_fkey';
    execute 'ALTER TABLE public.vendor_tolerance_overrides ADD CONSTRAINT vendor_tolerance_overrides_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL';
    execute 'ALTER TABLE public.vendor_tolerance_overrides DROP CONSTRAINT IF EXISTS vendor_tolerance_overrides_updated_by_fkey';
    execute 'ALTER TABLE public.vendor_tolerance_overrides ADD CONSTRAINT vendor_tolerance_overrides_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL';
  else
    raise notice 'public.vendor_tolerance_overrides does not exist on this env — skipping FK alteration';
  end if;
end $$;


-- ============================================================
-- Table: public.organizations
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.organizations
  DROP CONSTRAINT IF EXISTS organizations_created_by_fkey;

ALTER TABLE public.organizations
  ADD CONSTRAINT organizations_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.organizations
  DROP CONSTRAINT IF EXISTS organizations_updated_by_fkey;

ALTER TABLE public.organizations
  ADD CONSTRAINT organizations_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.partner_charge_code_markups
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.partner_charge_code_markups
  DROP CONSTRAINT IF EXISTS partner_charge_code_markups_created_by_fkey;

ALTER TABLE public.partner_charge_code_markups
  ADD CONSTRAINT partner_charge_code_markups_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.partner_charge_code_markups
  DROP CONSTRAINT IF EXISTS partner_charge_code_markups_updated_by_fkey;

ALTER TABLE public.partner_charge_code_markups
  ADD CONSTRAINT partner_charge_code_markups_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.partner_invitations
-- Columns: created_by (NOT NULL, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.partner_invitations
  ALTER COLUMN created_by DROP NOT NULL;

ALTER TABLE public.partner_invitations
  DROP CONSTRAINT IF EXISTS partner_invitations_created_by_fkey;

ALTER TABLE public.partner_invitations
  ADD CONSTRAINT partner_invitations_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

COMMENT ON COLUMN public.partner_invitations.created_by IS
  'User reference. NULL after that user is deleted; NULL also for service-role / Edge Function operations.';

ALTER TABLE public.partner_invitations
  DROP CONSTRAINT IF EXISTS partner_invitations_updated_by_fkey;

ALTER TABLE public.partner_invitations
  ADD CONSTRAINT partner_invitations_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.partner_relationships
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- Note: partner_user_id already has ON DELETE CASCADE (verified, no edit).
-- ============================================================

ALTER TABLE public.partner_relationships
  DROP CONSTRAINT IF EXISTS partner_relationships_created_by_fkey;

ALTER TABLE public.partner_relationships
  ADD CONSTRAINT partner_relationships_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.partner_relationships
  DROP CONSTRAINT IF EXISTS partner_relationships_updated_by_fkey;

ALTER TABLE public.partner_relationships
  ADD CONSTRAINT partner_relationships_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.po_audit_log
-- Columns: changed_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.po_audit_log
  DROP CONSTRAINT IF EXISTS po_audit_log_changed_by_fkey;

ALTER TABLE public.po_audit_log
  ADD CONSTRAINT po_audit_log_changed_by_fkey
  FOREIGN KEY (changed_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.po_shipment_links
-- Columns: created_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.po_shipment_links
  DROP CONSTRAINT IF EXISTS po_shipment_links_created_by_fkey;

ALTER TABLE public.po_shipment_links
  ADD CONSTRAINT po_shipment_links_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.purchase_order_line_items
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.purchase_order_line_items
  DROP CONSTRAINT IF EXISTS purchase_order_line_items_created_by_fkey;

ALTER TABLE public.purchase_order_line_items
  ADD CONSTRAINT purchase_order_line_items_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.purchase_order_line_items
  DROP CONSTRAINT IF EXISTS purchase_order_line_items_updated_by_fkey;

ALTER TABLE public.purchase_order_line_items
  ADD CONSTRAINT purchase_order_line_items_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.purchase_orders
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.purchase_orders
  DROP CONSTRAINT IF EXISTS purchase_orders_created_by_fkey;

ALTER TABLE public.purchase_orders
  ADD CONSTRAINT purchase_orders_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.purchase_orders
  DROP CONSTRAINT IF EXISTS purchase_orders_updated_by_fkey;

ALTER TABLE public.purchase_orders
  ADD CONSTRAINT purchase_orders_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.rate_card_approvals
-- Columns: approver_user_id (nullable, NO ACTION -> SET NULL), created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.rate_card_approvals
  DROP CONSTRAINT IF EXISTS rate_card_approvals_approver_user_id_fkey;

ALTER TABLE public.rate_card_approvals
  ADD CONSTRAINT rate_card_approvals_approver_user_id_fkey
  FOREIGN KEY (approver_user_id) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.rate_card_approvals
  DROP CONSTRAINT IF EXISTS rate_card_approvals_created_by_fkey;

ALTER TABLE public.rate_card_approvals
  ADD CONSTRAINT rate_card_approvals_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.rate_card_approvals
  DROP CONSTRAINT IF EXISTS rate_card_approvals_updated_by_fkey;

ALTER TABLE public.rate_card_approvals
  ADD CONSTRAINT rate_card_approvals_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.rate_card_approvers
-- Columns: created_by (nullable, NO ACTION -> SET NULL)
-- Note: user_id already has ON DELETE CASCADE (verified, no edit).
-- ============================================================

ALTER TABLE public.rate_card_approvers
  DROP CONSTRAINT IF EXISTS rate_card_approvers_created_by_fkey;

ALTER TABLE public.rate_card_approvers
  ADD CONSTRAINT rate_card_approvers_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.rate_card_charges
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.rate_card_charges
  DROP CONSTRAINT IF EXISTS rate_card_charges_created_by_fkey;

ALTER TABLE public.rate_card_charges
  ADD CONSTRAINT rate_card_charges_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.rate_card_charges
  DROP CONSTRAINT IF EXISTS rate_card_charges_updated_by_fkey;

ALTER TABLE public.rate_card_charges
  ADD CONSTRAINT rate_card_charges_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.rate_card_comments
-- Columns: user_id (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.rate_card_comments
  DROP CONSTRAINT IF EXISTS rate_card_comments_user_id_fkey;

ALTER TABLE public.rate_card_comments
  ADD CONSTRAINT rate_card_comments_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.rate_card_customer_assignments
-- Columns: assigned_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.rate_card_customer_assignments
  DROP CONSTRAINT IF EXISTS rate_card_customer_assignments_assigned_by_fkey;

ALTER TABLE public.rate_card_customer_assignments
  ADD CONSTRAINT rate_card_customer_assignments_assigned_by_fkey
  FOREIGN KEY (assigned_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.rate_card_lane_pairs
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.rate_card_lane_pairs
  DROP CONSTRAINT IF EXISTS rate_card_lane_pairs_created_by_fkey;

ALTER TABLE public.rate_card_lane_pairs
  ADD CONSTRAINT rate_card_lane_pairs_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.rate_card_lane_pairs
  DROP CONSTRAINT IF EXISTS rate_card_lane_pairs_updated_by_fkey;

ALTER TABLE public.rate_card_lane_pairs
  ADD CONSTRAINT rate_card_lane_pairs_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.rate_card_rates
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.rate_card_rates
  DROP CONSTRAINT IF EXISTS rate_card_rates_created_by_fkey;

ALTER TABLE public.rate_card_rates
  ADD CONSTRAINT rate_card_rates_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.rate_card_rates
  DROP CONSTRAINT IF EXISTS rate_card_rates_updated_by_fkey;

ALTER TABLE public.rate_card_rates
  ADD CONSTRAINT rate_card_rates_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.rate_card_weight_brackets
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.rate_card_weight_brackets
  DROP CONSTRAINT IF EXISTS rate_card_weight_brackets_created_by_fkey;

ALTER TABLE public.rate_card_weight_brackets
  ADD CONSTRAINT rate_card_weight_brackets_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.rate_card_weight_brackets
  DROP CONSTRAINT IF EXISTS rate_card_weight_brackets_updated_by_fkey;

ALTER TABLE public.rate_card_weight_brackets
  ADD CONSTRAINT rate_card_weight_brackets_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.rate_cards
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.rate_cards
  DROP CONSTRAINT IF EXISTS rate_cards_created_by_fkey;

ALTER TABLE public.rate_cards
  ADD CONSTRAINT rate_cards_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.rate_cards
  DROP CONSTRAINT IF EXISTS rate_cards_updated_by_fkey;

ALTER TABLE public.rate_cards
  ADD CONSTRAINT rate_cards_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.rate_matching_rules
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.rate_matching_rules
  DROP CONSTRAINT IF EXISTS rate_matching_rules_created_by_fkey;

ALTER TABLE public.rate_matching_rules
  ADD CONSTRAINT rate_matching_rules_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.rate_matching_rules
  DROP CONSTRAINT IF EXISTS rate_matching_rules_updated_by_fkey;

ALTER TABLE public.rate_matching_rules
  ADD CONSTRAINT rate_matching_rules_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.service_types
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.service_types
  DROP CONSTRAINT IF EXISTS service_types_created_by_fkey;

ALTER TABLE public.service_types
  ADD CONSTRAINT service_types_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.service_types
  DROP CONSTRAINT IF EXISTS service_types_updated_by_fkey;

ALTER TABLE public.service_types
  ADD CONSTRAINT service_types_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.shipment_audit_log
-- Columns: changed_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.shipment_audit_log
  DROP CONSTRAINT IF EXISTS shipment_audit_log_changed_by_fkey;

ALTER TABLE public.shipment_audit_log
  ADD CONSTRAINT shipment_audit_log_changed_by_fkey
  FOREIGN KEY (changed_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.shipment_documents
-- Columns: deleted_by (nullable, NO ACTION -> SET NULL), uploaded_by (NOT NULL, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.shipment_documents
  DROP CONSTRAINT IF EXISTS shipment_documents_deleted_by_fkey;

ALTER TABLE public.shipment_documents
  ADD CONSTRAINT shipment_documents_deleted_by_fkey
  FOREIGN KEY (deleted_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.shipment_documents
  ALTER COLUMN uploaded_by DROP NOT NULL;

ALTER TABLE public.shipment_documents
  DROP CONSTRAINT IF EXISTS shipment_documents_uploaded_by_fkey;

ALTER TABLE public.shipment_documents
  ADD CONSTRAINT shipment_documents_uploaded_by_fkey
  FOREIGN KEY (uploaded_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

COMMENT ON COLUMN public.shipment_documents.uploaded_by IS
  'User reference. NULL after that user is deleted; NULL also for service-role / Edge Function operations.';


-- ============================================================
-- Table: public.shipment_eta_history
-- Columns: changed_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.shipment_eta_history
  DROP CONSTRAINT IF EXISTS shipment_eta_history_changed_by_fkey;

ALTER TABLE public.shipment_eta_history
  ADD CONSTRAINT shipment_eta_history_changed_by_fkey
  FOREIGN KEY (changed_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.shipments
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.shipments
  DROP CONSTRAINT IF EXISTS shipments_created_by_fkey;

ALTER TABLE public.shipments
  ADD CONSTRAINT shipments_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.shipments
  DROP CONSTRAINT IF EXISTS shipments_updated_by_fkey;

ALTER TABLE public.shipments
  ADD CONSTRAINT shipments_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.shipper_account_applications
-- Columns: reviewed_by (nullable, NO ACTION -> SET NULL), user_id (NOT NULL, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.shipper_account_applications
  DROP CONSTRAINT IF EXISTS shipper_account_applications_reviewed_by_fkey;

ALTER TABLE public.shipper_account_applications
  ADD CONSTRAINT shipper_account_applications_reviewed_by_fkey
  FOREIGN KEY (reviewed_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.shipper_account_applications
  ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE public.shipper_account_applications
  DROP CONSTRAINT IF EXISTS shipper_account_applications_applicant_user_id_fkey;

ALTER TABLE public.shipper_account_applications
  ADD CONSTRAINT shipper_account_applications_applicant_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id)
  ON DELETE SET NULL;

COMMENT ON COLUMN public.shipper_account_applications.user_id IS
  'User reference. NULL after that user is deleted; NULL also for service-role / Edge Function operations.';


-- ============================================================
-- Table: public.shipper_profiles
-- Columns: created_by (nullable, NO ACTION -> SET NULL), kyc_verified_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.shipper_profiles
  DROP CONSTRAINT IF EXISTS shipper_profiles_created_by_fkey;

ALTER TABLE public.shipper_profiles
  ADD CONSTRAINT shipper_profiles_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.shipper_profiles
  DROP CONSTRAINT IF EXISTS shipper_profiles_kyc_verified_by_fkey;

ALTER TABLE public.shipper_profiles
  ADD CONSTRAINT shipper_profiles_kyc_verified_by_fkey
  FOREIGN KEY (kyc_verified_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.shipper_profiles
  DROP CONSTRAINT IF EXISTS shipper_profiles_updated_by_fkey;

ALTER TABLE public.shipper_profiles
  ADD CONSTRAINT shipper_profiles_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.subcontractor_charge_code_markups
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.subcontractor_charge_code_markups
  DROP CONSTRAINT IF EXISTS subcontractor_charge_code_markups_created_by_fkey;

ALTER TABLE public.subcontractor_charge_code_markups
  ADD CONSTRAINT subcontractor_charge_code_markups_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.subcontractor_charge_code_markups
  DROP CONSTRAINT IF EXISTS subcontractor_charge_code_markups_updated_by_fkey;

ALTER TABLE public.subcontractor_charge_code_markups
  ADD CONSTRAINT subcontractor_charge_code_markups_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.subcontractor_invitations
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.subcontractor_invitations
  DROP CONSTRAINT IF EXISTS subcontractor_invitations_created_by_fkey;

ALTER TABLE public.subcontractor_invitations
  ADD CONSTRAINT subcontractor_invitations_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.subcontractor_invitations
  DROP CONSTRAINT IF EXISTS subcontractor_invitations_updated_by_fkey;

ALTER TABLE public.subcontractor_invitations
  ADD CONSTRAINT subcontractor_invitations_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.subcontractor_relationships
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.subcontractor_relationships
  DROP CONSTRAINT IF EXISTS subcontractor_relationships_created_by_fkey;

ALTER TABLE public.subcontractor_relationships
  ADD CONSTRAINT subcontractor_relationships_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.subcontractor_relationships
  DROP CONSTRAINT IF EXISTS subcontractor_relationships_updated_by_fkey;

ALTER TABLE public.subcontractor_relationships
  ADD CONSTRAINT subcontractor_relationships_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.subscription_requests
-- Columns: activated_by (nullable, NO ACTION -> SET NULL), requested_by (NOT NULL, NO ACTION -> SET NULL), reviewed_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.subscription_requests
  DROP CONSTRAINT IF EXISTS subscription_requests_activated_by_fkey;

ALTER TABLE public.subscription_requests
  ADD CONSTRAINT subscription_requests_activated_by_fkey
  FOREIGN KEY (activated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.subscription_requests
  ALTER COLUMN requested_by DROP NOT NULL;

ALTER TABLE public.subscription_requests
  DROP CONSTRAINT IF EXISTS subscription_requests_requested_by_fkey;

ALTER TABLE public.subscription_requests
  ADD CONSTRAINT subscription_requests_requested_by_fkey
  FOREIGN KEY (requested_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

COMMENT ON COLUMN public.subscription_requests.requested_by IS
  'User reference. NULL after that user is deleted; NULL also for service-role / Edge Function operations.';

ALTER TABLE public.subscription_requests
  DROP CONSTRAINT IF EXISTS subscription_requests_reviewed_by_fkey;

ALTER TABLE public.subscription_requests
  ADD CONSTRAINT subscription_requests_reviewed_by_fkey
  FOREIGN KEY (reviewed_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.task_categories
-- Columns: created_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.task_categories
  DROP CONSTRAINT IF EXISTS task_categories_created_by_fkey;

ALTER TABLE public.task_categories
  ADD CONSTRAINT task_categories_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.template_update_batches
-- Columns: created_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.template_update_batches
  DROP CONSTRAINT IF EXISTS template_update_batches_created_by_fkey;

ALTER TABLE public.template_update_batches
  ADD CONSTRAINT template_update_batches_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.units_of_measurement
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.units_of_measurement
  DROP CONSTRAINT IF EXISTS units_of_measurement_created_by_fkey;

ALTER TABLE public.units_of_measurement
  ADD CONSTRAINT units_of_measurement_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.units_of_measurement
  DROP CONSTRAINT IF EXISTS units_of_measurement_updated_by_fkey;

ALTER TABLE public.units_of_measurement
  ADD CONSTRAINT units_of_measurement_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.usage_events
-- Columns: user_id (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.usage_events
  DROP CONSTRAINT IF EXISTS usage_events_user_id_fkey;

ALTER TABLE public.usage_events
  ADD CONSTRAINT usage_events_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.usage_realtime_events
-- Columns: user_id (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.usage_realtime_events
  DROP CONSTRAINT IF EXISTS usage_realtime_events_user_id_fkey;

ALTER TABLE public.usage_realtime_events
  ADD CONSTRAINT usage_realtime_events_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.validation_audit_log
-- Columns: performed_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.validation_audit_log
  DROP CONSTRAINT IF EXISTS validation_audit_log_performed_by_fkey;

ALTER TABLE public.validation_audit_log
  ADD CONSTRAINT validation_audit_log_performed_by_fkey
  FOREIGN KEY (performed_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.validation_exceptions
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.validation_exceptions
  DROP CONSTRAINT IF EXISTS validation_exceptions_created_by_fkey;

ALTER TABLE public.validation_exceptions
  ADD CONSTRAINT validation_exceptions_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.validation_exceptions
  DROP CONSTRAINT IF EXISTS validation_exceptions_updated_by_fkey;

ALTER TABLE public.validation_exceptions
  ADD CONSTRAINT validation_exceptions_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.vendor_invitations
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.vendor_invitations
  DROP CONSTRAINT IF EXISTS vendor_invitations_created_by_fkey;

ALTER TABLE public.vendor_invitations
  ADD CONSTRAINT vendor_invitations_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.vendor_invitations
  DROP CONSTRAINT IF EXISTS vendor_invitations_updated_by_fkey;

ALTER TABLE public.vendor_invitations
  ADD CONSTRAINT vendor_invitations_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- Table: public.vendor_relationships
-- Columns: created_by (nullable, NO ACTION -> SET NULL), updated_by (nullable, NO ACTION -> SET NULL)
-- ============================================================

ALTER TABLE public.vendor_relationships
  DROP CONSTRAINT IF EXISTS vendor_relationships_created_by_fkey;

ALTER TABLE public.vendor_relationships
  ADD CONSTRAINT vendor_relationships_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.vendor_relationships
  DROP CONSTRAINT IF EXISTS vendor_relationships_updated_by_fkey;

ALTER TABLE public.vendor_relationships
  ADD CONSTRAINT vendor_relationships_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;


-- ============================================================
-- FINAL ASSERTION (D-07 verbatim from CONTEXT.md)
-- Fails the migration if any public.* FK to auth.users still has NO ACTION / RESTRICT.
-- Safety net against any column the per-column enumeration missed.
-- ============================================================

do $$
declare
  bad_count int;
begin
  select count(*) into bad_count
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where c.contype = 'f'
    and c.confrelid = 'auth.users'::regclass
    and n.nspname = 'public'
    and c.confdeltype in ('a', 'r');  -- 'a' = NO ACTION, 'r' = RESTRICT
  if bad_count > 0 then
    raise exception 'Migration incomplete: % public.* FK(s) to auth.users still have NO ACTION/RESTRICT', bad_count;
  end if;
end $$;
