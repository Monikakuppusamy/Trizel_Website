# Phase 32 — Discovery: public.* FKs to auth.users (live Dev)

**Query run:** 2026-04-19 (operator-local time)
**Source:** Live Dev Supabase project `fdzlhlgcytfcmgyelgme` via Supabase Studio SQL editor
**Source query:** see plan Task 1 — `pg_constraint` join against `pg_class` / `pg_namespace` / `pg_attribute` filtered by `c.confrelid = 'auth.users'::regclass` and `n.nspname = 'public'`
**Total rows returned:** 155
**Non-public schema sanity query (n.nspname not in ('public', 'auth', 'storage', 'kit')):** 0 rows — confirmed scope is bounded to `public.*` only.

---

## Summary

| Bucket                                    | Count | Action |
|-------------------------------------------|-------|--------|
| Already `CASCADE`                          | 11    | Verify, leave alone |
| Already `SET NULL`                         | 2     | Verify, leave alone |
| `NO ACTION` + nullable                     | 133   | Migration: `SET NULL` |
| `NO ACTION` + `NOT NULL` (need DROP NOT NULL) | 9     | Migration: `DROP NOT NULL` then `SET NULL` |
| `RESTRICT`                                 | 0     | — |
| **Total**                                 | **155** | |

**NOT NULL columns requiring `DROP NOT NULL` in the migration (9):**

1. `public.discrepancy_resolutions.created_by`
2. `public.invoice_approval_audit.action_by`
3. `public.invoice_approval_requests.requested_by`
4. `public.invoice_comments.created_by`
5. `public.lsp_account_applications.applicant_user_id`
6. `public.partner_invitations.created_by`
7. `public.shipment_documents.uploaded_by`
8. `public.shipper_account_applications.user_id` (constraint name: `shipper_account_applications_applicant_user_id_fkey`)
9. `public.subscription_requests.requested_by`

Plus an **idempotent no-op** `DROP NOT NULL` on `public.invoice_audit_trail.user_id` per RESEARCH Open Question #1 — the column is already nullable per migration `20251129032259`, but the statement is preserved for migration self-containedness.

**Phantom column flagged in CONTEXT.md (NOT in result set, do NOT alter):** `public.invoice_discrepancies.user_id` — confirmed absent. Per RESEARCH Conflict #1, this was a misnamed reference to `invoice_audit_trail.user_id`.

---

## Raw Query Output

| column_full_name | constraint_name | on_delete_action | is_nullable |
|------------------|-----------------|------------------|-------------|
| public.account_custom_roles.created_by | account_custom_roles_created_by_fkey | NO ACTION | true |
| public.account_documents.reviewed_by | account_documents_reviewed_by_fkey | NO ACTION | true |
| public.account_documents.uploaded_by | account_documents_uploaded_by_fkey | NO ACTION | true |
| public.account_documents.verified_by | account_documents_verified_by_fkey | NO ACTION | true |
| public.account_exchange_rates.created_by | account_exchange_rates_created_by_fkey | NO ACTION | true |
| public.account_exchange_rates.updated_by | account_exchange_rates_updated_by_fkey | NO ACTION | true |
| public.account_subscriptions.approved_by | account_subscriptions_approved_by_fkey | NO ACTION | true |
| public.account_tax_rates.created_by | account_tax_rates_created_by_fkey | NO ACTION | true |
| public.account_tax_rates.updated_by | account_tax_rates_updated_by_fkey | NO ACTION | true |
| public.accounts.created_by | accounts_created_by_fkey | NO ACTION | true |
| public.accounts.primary_owner_user_id | accounts_primary_owner_user_id_fkey | CASCADE | false |
| public.accounts.updated_by | accounts_updated_by_fkey | NO ACTION | true |
| public.accounts_memberships.created_by | accounts_memberships_created_by_fkey | NO ACTION | true |
| public.accounts_memberships.updated_by | accounts_memberships_updated_by_fkey | NO ACTION | true |
| public.accounts_memberships.user_id | accounts_memberships_user_id_fkey | CASCADE | false |
| public.activities.created_by | activities_created_by_fkey | NO ACTION | true |
| public.activities.updated_by | activities_updated_by_fkey | NO ACTION | true |
| public.agreement_types.created_by | agreement_types_created_by_fkey | NO ACTION | true |
| public.agreement_types.updated_by | agreement_types_updated_by_fkey | NO ACTION | true |
| public.ai_provider_api_keys.created_by | ai_provider_api_keys_created_by_fkey | NO ACTION | true |
| public.audit_logs.user_id | audit_logs_user_id_fkey | NO ACTION | true |
| public.bulk_validation_batches.created_by | bulk_validation_batches_created_by_fkey | SET NULL | true |
| public.carrier_tariffs.created_by | carrier_tariffs_created_by_fkey | NO ACTION | true |
| public.carrier_tariffs.updated_by | carrier_tariffs_updated_by_fkey | NO ACTION | true |
| public.carriers.created_by | carriers_created_by_fkey | NO ACTION | true |
| public.carriers.reviewed_by | carriers_reviewed_by_fkey | NO ACTION | true |
| public.carriers.updated_by | carriers_updated_by_fkey | NO ACTION | true |
| public.charge_codes.created_by | charge_codes_created_by_fkey | NO ACTION | true |
| public.charge_codes.updated_by | charge_codes_updated_by_fkey | NO ACTION | true |
| public.charge_template_deviations.acknowledged_by | charge_template_deviations_acknowledged_by_fkey | NO ACTION | true |
| public.charge_template_versions.created_by | charge_template_versions_created_by_fkey | NO ACTION | true |
| public.charge_templates.created_by | charge_templates_created_by_fkey | NO ACTION | true |
| public.charge_templates.published_by | charge_templates_published_by_fkey | NO ACTION | true |
| public.charge_templates.updated_by | charge_templates_updated_by_fkey | NO ACTION | true |
| public.container_sizes.created_by | container_sizes_created_by_fkey | NO ACTION | true |
| public.container_sizes.updated_by | container_sizes_updated_by_fkey | NO ACTION | true |
| public.customer_activities.created_by | customer_activities_created_by_fkey | NO ACTION | true |
| public.customer_invitations.created_by | customer_invitations_created_by_fkey | NO ACTION | true |
| public.customer_invitations.updated_by | customer_invitations_updated_by_fkey | NO ACTION | true |
| public.customer_relationships.created_by | customer_relationships_created_by_fkey | NO ACTION | true |
| public.customer_relationships.updated_by | customer_relationships_updated_by_fkey | NO ACTION | true |
| public.discrepancy_resolutions.created_by | discrepancy_resolutions_created_by_fkey | NO ACTION | false |
| public.discrepancy_resolutions.updated_by | discrepancy_resolutions_updated_by_fkey | NO ACTION | true |
| public.email_settings.created_by | email_settings_created_by_fkey | NO ACTION | true |
| public.email_settings.updated_by | email_settings_updated_by_fkey | NO ACTION | true |
| public.event_trigger_types.created_by | event_trigger_types_created_by_fkey | NO ACTION | true |
| public.event_trigger_types.updated_by | event_trigger_types_updated_by_fkey | NO ACTION | true |
| public.invitations.invited_by | invitations_invited_by_fkey | CASCADE | false |
| public.invoice_approval_audit.action_by | invoice_approval_audit_action_by_fkey | NO ACTION | false |
| public.invoice_approval_requests.approver_user_id | invoice_approval_requests_approver_user_id_fkey | NO ACTION | true |
| public.invoice_approval_requests.requested_by | invoice_approval_requests_requested_by_fkey | NO ACTION | false |
| public.invoice_approval_tokens.created_by | invoice_approval_tokens_created_by_fkey | NO ACTION | true |
| public.invoice_approval_tokens.used_by | invoice_approval_tokens_used_by_fkey | NO ACTION | true |
| public.invoice_audit_trail.user_id | invoice_audit_trail_user_id_fkey | NO ACTION | true |
| public.invoice_comments.assignee_user_id | invoice_comments_assignee_user_id_fkey | NO ACTION | true |
| public.invoice_comments.created_by | invoice_comments_created_by_fkey | NO ACTION | false |
| public.invoice_comments.resolved_by | invoice_comments_resolved_by_fkey | NO ACTION | true |
| public.invoice_comments.updated_by | invoice_comments_updated_by_fkey | NO ACTION | true |
| public.invoice_validation_results.created_by | invoice_validation_results_created_by_fkey | NO ACTION | true |
| public.invoice_validation_results.resolved_by | invoice_validation_results_resolved_by_fkey | NO ACTION | true |
| public.invoice_validation_results.updated_by | invoice_validation_results_updated_by_fkey | NO ACTION | true |
| public.invoice_validations.reviewed_by | invoice_validations_reviewed_by_fkey | NO ACTION | true |
| public.invoices.approved_by | invoices_approved_by_fkey | NO ACTION | true |
| public.invoices.created_by | invoices_created_by_fkey | NO ACTION | true |
| public.invoices.updated_by | invoices_updated_by_fkey | NO ACTION | true |
| public.lane_pairs.created_by | lane_pairs_created_by_fkey | NO ACTION | true |
| public.lane_pairs.updated_by | lane_pairs_updated_by_fkey | NO ACTION | true |
| public.line_item_validations.resolved_by | line_item_validations_resolved_by_fkey | NO ACTION | true |
| public.locations.created_by | locations_created_by_fkey | NO ACTION | true |
| public.locations.updated_by | locations_updated_by_fkey | NO ACTION | true |
| public.lsp_account_applications.applicant_user_id | lsp_account_applications_applicant_user_id_fkey | NO ACTION | false |
| public.lsp_account_applications.reviewed_by | lsp_account_applications_reviewed_by_fkey | NO ACTION | true |
| public.lsp_profiles.created_by | lsp_profiles_created_by_fkey | NO ACTION | true |
| public.lsp_profiles.updated_by | lsp_profiles_updated_by_fkey | NO ACTION | true |
| public.lsp_profiles.verified_by | lsp_profiles_verified_by_fkey | NO ACTION | true |
| public.lsp_vendors.created_by | lsp_vendors_created_by_fkey | NO ACTION | true |
| public.master_bills.created_by | master_bills_created_by_fkey | NO ACTION | true |
| public.master_bills.updated_by | master_bills_updated_by_fkey | NO ACTION | true |
| public.nonces.user_id | nonces_user_id_fkey | CASCADE | true |
| public.notification_events.actor_id | notification_events_actor_id_fkey | NO ACTION | true |
| public.notification_preferences.user_id | notification_preferences_user_id_fkey | CASCADE | false |
| public.notifications.user_id | notifications_user_id_fkey | CASCADE | true |
| public.organizations.created_by | organizations_created_by_fkey | NO ACTION | true |
| public.organizations.updated_by | organizations_updated_by_fkey | NO ACTION | true |
| public.partner_charge_code_markups.created_by | partner_charge_code_markups_created_by_fkey | NO ACTION | true |
| public.partner_charge_code_markups.updated_by | partner_charge_code_markups_updated_by_fkey | NO ACTION | true |
| public.partner_invitations.created_by | partner_invitations_created_by_fkey | NO ACTION | false |
| public.partner_invitations.updated_by | partner_invitations_updated_by_fkey | NO ACTION | true |
| public.partner_rate_notifications.partner_user_id | partner_rate_notifications_partner_user_id_fkey | CASCADE | false |
| public.partner_relationships.created_by | partner_relationships_created_by_fkey | NO ACTION | true |
| public.partner_relationships.partner_user_id | partner_relationships_partner_user_id_fkey | CASCADE | false |
| public.partner_relationships.updated_by | partner_relationships_updated_by_fkey | NO ACTION | true |
| public.po_audit_log.changed_by | po_audit_log_changed_by_fkey | NO ACTION | true |
| public.po_shipment_links.created_by | po_shipment_links_created_by_fkey | NO ACTION | true |
| public.purchase_order_line_items.created_by | purchase_order_line_items_created_by_fkey | NO ACTION | true |
| public.purchase_order_line_items.updated_by | purchase_order_line_items_updated_by_fkey | NO ACTION | true |
| public.purchase_orders.created_by | purchase_orders_created_by_fkey | NO ACTION | true |
| public.purchase_orders.updated_by | purchase_orders_updated_by_fkey | NO ACTION | true |
| public.rate_card_approvals.approver_user_id | rate_card_approvals_approver_user_id_fkey | NO ACTION | true |
| public.rate_card_approvals.created_by | rate_card_approvals_created_by_fkey | NO ACTION | true |
| public.rate_card_approvals.updated_by | rate_card_approvals_updated_by_fkey | NO ACTION | true |
| public.rate_card_approvers.created_by | rate_card_approvers_created_by_fkey | NO ACTION | true |
| public.rate_card_approvers.user_id | rate_card_approvers_user_id_fkey | CASCADE | false |
| public.rate_card_charges.created_by | rate_card_charges_created_by_fkey | NO ACTION | true |
| public.rate_card_charges.updated_by | rate_card_charges_updated_by_fkey | NO ACTION | true |
| public.rate_card_comments.user_id | rate_card_comments_user_id_fkey | NO ACTION | true |
| public.rate_card_customer_assignments.assigned_by | rate_card_customer_assignments_assigned_by_fkey | NO ACTION | true |
| public.rate_card_lane_pairs.created_by | rate_card_lane_pairs_created_by_fkey | NO ACTION | true |
| public.rate_card_lane_pairs.updated_by | rate_card_lane_pairs_updated_by_fkey | NO ACTION | true |
| public.rate_card_rates.created_by | rate_card_rates_created_by_fkey | NO ACTION | true |
| public.rate_card_rates.updated_by | rate_card_rates_updated_by_fkey | NO ACTION | true |
| public.rate_card_weight_brackets.created_by | rate_card_weight_brackets_created_by_fkey | NO ACTION | true |
| public.rate_card_weight_brackets.updated_by | rate_card_weight_brackets_updated_by_fkey | NO ACTION | true |
| public.rate_cards.created_by | rate_cards_created_by_fkey | NO ACTION | true |
| public.rate_cards.updated_by | rate_cards_updated_by_fkey | NO ACTION | true |
| public.rate_matching_rules.created_by | rate_matching_rules_created_by_fkey | NO ACTION | true |
| public.rate_matching_rules.updated_by | rate_matching_rules_updated_by_fkey | NO ACTION | true |
| public.service_types.created_by | service_types_created_by_fkey | NO ACTION | true |
| public.service_types.updated_by | service_types_updated_by_fkey | NO ACTION | true |
| public.shipment_audit_log.changed_by | shipment_audit_log_changed_by_fkey | NO ACTION | true |
| public.shipment_documents.deleted_by | shipment_documents_deleted_by_fkey | NO ACTION | true |
| public.shipment_documents.uploaded_by | shipment_documents_uploaded_by_fkey | NO ACTION | false |
| public.shipment_eta_history.changed_by | shipment_eta_history_changed_by_fkey | NO ACTION | true |
| public.shipments.created_by | shipments_created_by_fkey | NO ACTION | true |
| public.shipments.updated_by | shipments_updated_by_fkey | NO ACTION | true |
| public.shipper_account_applications.reviewed_by | shipper_account_applications_reviewed_by_fkey | NO ACTION | true |
| public.shipper_account_applications.user_id | shipper_account_applications_applicant_user_id_fkey | NO ACTION | false |
| public.shipper_profiles.created_by | shipper_profiles_created_by_fkey | NO ACTION | true |
| public.shipper_profiles.kyc_verified_by | shipper_profiles_kyc_verified_by_fkey | NO ACTION | true |
| public.shipper_profiles.updated_by | shipper_profiles_updated_by_fkey | NO ACTION | true |
| public.subcontractor_charge_code_markups.created_by | subcontractor_charge_code_markups_created_by_fkey | NO ACTION | true |
| public.subcontractor_charge_code_markups.updated_by | subcontractor_charge_code_markups_updated_by_fkey | NO ACTION | true |
| public.subcontractor_invitations.created_by | subcontractor_invitations_created_by_fkey | NO ACTION | true |
| public.subcontractor_invitations.updated_by | subcontractor_invitations_updated_by_fkey | NO ACTION | true |
| public.subcontractor_relationships.created_by | subcontractor_relationships_created_by_fkey | NO ACTION | true |
| public.subcontractor_relationships.updated_by | subcontractor_relationships_updated_by_fkey | NO ACTION | true |
| public.subscription_requests.activated_by | subscription_requests_activated_by_fkey | NO ACTION | true |
| public.subscription_requests.requested_by | subscription_requests_requested_by_fkey | NO ACTION | false |
| public.subscription_requests.reviewed_by | subscription_requests_reviewed_by_fkey | NO ACTION | true |
| public.system_audit_log.performed_by | system_audit_log_performed_by_fkey | SET NULL | true |
| public.task_categories.created_by | task_categories_created_by_fkey | NO ACTION | true |
| public.template_update_batches.created_by | template_update_batches_created_by_fkey | NO ACTION | true |
| public.units_of_measurement.created_by | units_of_measurement_created_by_fkey | NO ACTION | true |
| public.units_of_measurement.updated_by | units_of_measurement_updated_by_fkey | NO ACTION | true |
| public.usage_events.user_id | usage_events_user_id_fkey | NO ACTION | true |
| public.usage_realtime_events.user_id | usage_realtime_events_user_id_fkey | NO ACTION | true |
| public.user_dashboard_widgets.user_id | user_dashboard_widgets_user_id_fkey | CASCADE | true |
| public.user_preferences.user_id | user_preferences_user_id_fkey | CASCADE | false |
| public.validation_audit_log.performed_by | validation_audit_log_performed_by_fkey | NO ACTION | true |
| public.validation_exceptions.created_by | validation_exceptions_created_by_fkey | NO ACTION | true |
| public.validation_exceptions.updated_by | validation_exceptions_updated_by_fkey | NO ACTION | true |
| public.vendor_invitations.created_by | vendor_invitations_created_by_fkey | NO ACTION | true |
| public.vendor_invitations.updated_by | vendor_invitations_updated_by_fkey | NO ACTION | true |
| public.vendor_relationships.created_by | vendor_relationships_created_by_fkey | NO ACTION | true |
| public.vendor_relationships.updated_by | vendor_relationships_updated_by_fkey | NO ACTION | true |

---

## D-03 Per-Column Rationale Table

Generated by applying the D-02 heuristic to every row above.

**Heuristic:**
1. **Audit/metadata columns** (`*_by`, `user_id`, `actor_id`, `requested_by`, etc., on application tables): `SET NULL`. If currently `NOT NULL`, also DROP NOT NULL.
2. **Ownership/personal-association columns** (`primary_owner_user_id`, dedicated `*_user_id` on user-specific tables like `notifications`, `user_preferences`, etc.): `CASCADE`. All such columns in this codebase already have `CASCADE` — verify, leave alone.
3. **Ambiguous**: default to `SET NULL` (data-preserving).

| schema.table.column | constraint_name | current action | new action | NOT NULL change | rationale |
|---------------------|-----------------|----------------|------------|-----------------|-----------|
| public.account_custom_roles.created_by | account_custom_roles_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.account_documents.reviewed_by | account_documents_reviewed_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.account_documents.uploaded_by | account_documents_uploaded_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.account_documents.verified_by | account_documents_verified_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.account_exchange_rates.created_by | account_exchange_rates_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.account_exchange_rates.updated_by | account_exchange_rates_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.account_subscriptions.approved_by | account_subscriptions_approved_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.account_tax_rates.created_by | account_tax_rates_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.account_tax_rates.updated_by | account_tax_rates_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.accounts.created_by | accounts_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.accounts.primary_owner_user_id | accounts_primary_owner_user_id_fkey | CASCADE | CASCADE (no change) | (unchanged) | ownership — already correct per D-02 case 2 |
| public.accounts.updated_by | accounts_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.accounts_memberships.created_by | accounts_memberships_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.accounts_memberships.updated_by | accounts_memberships_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.accounts_memberships.user_id | accounts_memberships_user_id_fkey | CASCADE | CASCADE (no change) | (unchanged) | ownership — already correct per D-02 case 2 |
| public.activities.created_by | activities_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.activities.updated_by | activities_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.agreement_types.created_by | agreement_types_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.agreement_types.updated_by | agreement_types_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.ai_provider_api_keys.created_by | ai_provider_api_keys_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.audit_logs.user_id | audit_logs_user_id_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.bulk_validation_batches.created_by | bulk_validation_batches_created_by_fkey | SET NULL | SET NULL (no change) | (already nullable) | already SET NULL per prior migration |
| public.carrier_tariffs.created_by | carrier_tariffs_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.carrier_tariffs.updated_by | carrier_tariffs_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.carriers.created_by | carriers_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.carriers.reviewed_by | carriers_reviewed_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.carriers.updated_by | carriers_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.charge_codes.created_by | charge_codes_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.charge_codes.updated_by | charge_codes_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.charge_template_deviations.acknowledged_by | charge_template_deviations_acknowledged_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.charge_template_versions.created_by | charge_template_versions_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.charge_templates.created_by | charge_templates_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.charge_templates.published_by | charge_templates_published_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.charge_templates.updated_by | charge_templates_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.container_sizes.created_by | container_sizes_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.container_sizes.updated_by | container_sizes_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.customer_activities.created_by | customer_activities_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.customer_invitations.created_by | customer_invitations_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.customer_invitations.updated_by | customer_invitations_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.customer_relationships.created_by | customer_relationships_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.customer_relationships.updated_by | customer_relationships_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.discrepancy_resolutions.created_by | discrepancy_resolutions_created_by_fkey | NO ACTION | SET NULL | DROP NOT NULL | audit/metadata — D-02 case 1 |
| public.discrepancy_resolutions.updated_by | discrepancy_resolutions_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.email_settings.created_by | email_settings_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.email_settings.updated_by | email_settings_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.event_trigger_types.created_by | event_trigger_types_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.event_trigger_types.updated_by | event_trigger_types_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.invitations.invited_by | invitations_invited_by_fkey | CASCADE | CASCADE (no change) | (unchanged) | ownership — already correct per D-02 case 2 |
| public.invoice_approval_audit.action_by | invoice_approval_audit_action_by_fkey | NO ACTION | SET NULL | DROP NOT NULL | audit/metadata — D-02 case 1 |
| public.invoice_approval_requests.approver_user_id | invoice_approval_requests_approver_user_id_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.invoice_approval_requests.requested_by | invoice_approval_requests_requested_by_fkey | NO ACTION | SET NULL | DROP NOT NULL | audit/metadata — D-02 case 1 |
| public.invoice_approval_tokens.created_by | invoice_approval_tokens_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.invoice_approval_tokens.used_by | invoice_approval_tokens_used_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.invoice_audit_trail.user_id | invoice_audit_trail_user_id_fkey | NO ACTION | SET NULL | (already nullable per 20251129032259 — no-op) | audit/metadata — D-02 case 1 |
| public.invoice_comments.assignee_user_id | invoice_comments_assignee_user_id_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.invoice_comments.created_by | invoice_comments_created_by_fkey | NO ACTION | SET NULL | DROP NOT NULL | audit/metadata — D-02 case 1 |
| public.invoice_comments.resolved_by | invoice_comments_resolved_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.invoice_comments.updated_by | invoice_comments_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.invoice_validation_results.created_by | invoice_validation_results_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.invoice_validation_results.resolved_by | invoice_validation_results_resolved_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.invoice_validation_results.updated_by | invoice_validation_results_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.invoice_validations.reviewed_by | invoice_validations_reviewed_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.invoices.approved_by | invoices_approved_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.invoices.created_by | invoices_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.invoices.updated_by | invoices_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.lane_pairs.created_by | lane_pairs_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.lane_pairs.updated_by | lane_pairs_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.line_item_validations.resolved_by | line_item_validations_resolved_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.locations.created_by | locations_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.locations.updated_by | locations_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.lsp_account_applications.applicant_user_id | lsp_account_applications_applicant_user_id_fkey | NO ACTION | SET NULL | DROP NOT NULL | audit/metadata — D-02 case 1 |
| public.lsp_account_applications.reviewed_by | lsp_account_applications_reviewed_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.lsp_profiles.created_by | lsp_profiles_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.lsp_profiles.updated_by | lsp_profiles_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.lsp_profiles.verified_by | lsp_profiles_verified_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.lsp_vendors.created_by | lsp_vendors_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.master_bills.created_by | master_bills_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.master_bills.updated_by | master_bills_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.nonces.user_id | nonces_user_id_fkey | CASCADE | CASCADE (no change) | (unchanged) | ownership — already correct per D-02 case 2 |
| public.notification_events.actor_id | notification_events_actor_id_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.notification_preferences.user_id | notification_preferences_user_id_fkey | CASCADE | CASCADE (no change) | (unchanged) | ownership — already correct per D-02 case 2 |
| public.notifications.user_id | notifications_user_id_fkey | CASCADE | CASCADE (no change) | (unchanged) | ownership — already correct per D-02 case 2 |
| public.organizations.created_by | organizations_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.organizations.updated_by | organizations_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.partner_charge_code_markups.created_by | partner_charge_code_markups_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.partner_charge_code_markups.updated_by | partner_charge_code_markups_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.partner_invitations.created_by | partner_invitations_created_by_fkey | NO ACTION | SET NULL | DROP NOT NULL | audit/metadata — D-02 case 1 |
| public.partner_invitations.updated_by | partner_invitations_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.partner_rate_notifications.partner_user_id | partner_rate_notifications_partner_user_id_fkey | CASCADE | CASCADE (no change) | (unchanged) | ownership — already correct per D-02 case 2 |
| public.partner_relationships.created_by | partner_relationships_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.partner_relationships.partner_user_id | partner_relationships_partner_user_id_fkey | CASCADE | CASCADE (no change) | (unchanged) | ownership — already correct per D-02 case 2 |
| public.partner_relationships.updated_by | partner_relationships_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.po_audit_log.changed_by | po_audit_log_changed_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.po_shipment_links.created_by | po_shipment_links_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.purchase_order_line_items.created_by | purchase_order_line_items_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.purchase_order_line_items.updated_by | purchase_order_line_items_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.purchase_orders.created_by | purchase_orders_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.purchase_orders.updated_by | purchase_orders_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_card_approvals.approver_user_id | rate_card_approvals_approver_user_id_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_card_approvals.created_by | rate_card_approvals_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_card_approvals.updated_by | rate_card_approvals_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_card_approvers.created_by | rate_card_approvers_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_card_approvers.user_id | rate_card_approvers_user_id_fkey | CASCADE | CASCADE (no change) | (unchanged) | ownership — already correct per D-02 case 2 |
| public.rate_card_charges.created_by | rate_card_charges_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_card_charges.updated_by | rate_card_charges_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_card_comments.user_id | rate_card_comments_user_id_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_card_customer_assignments.assigned_by | rate_card_customer_assignments_assigned_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_card_lane_pairs.created_by | rate_card_lane_pairs_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_card_lane_pairs.updated_by | rate_card_lane_pairs_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_card_rates.created_by | rate_card_rates_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_card_rates.updated_by | rate_card_rates_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_card_weight_brackets.created_by | rate_card_weight_brackets_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_card_weight_brackets.updated_by | rate_card_weight_brackets_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_cards.created_by | rate_cards_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_cards.updated_by | rate_cards_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_matching_rules.created_by | rate_matching_rules_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.rate_matching_rules.updated_by | rate_matching_rules_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.service_types.created_by | service_types_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.service_types.updated_by | service_types_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.shipment_audit_log.changed_by | shipment_audit_log_changed_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.shipment_documents.deleted_by | shipment_documents_deleted_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.shipment_documents.uploaded_by | shipment_documents_uploaded_by_fkey | NO ACTION | SET NULL | DROP NOT NULL | audit/metadata — D-02 case 1 |
| public.shipment_eta_history.changed_by | shipment_eta_history_changed_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.shipments.created_by | shipments_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.shipments.updated_by | shipments_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.shipper_account_applications.reviewed_by | shipper_account_applications_reviewed_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.shipper_account_applications.user_id | shipper_account_applications_applicant_user_id_fkey | NO ACTION | SET NULL | DROP NOT NULL | audit/metadata — D-02 case 1 |
| public.shipper_profiles.created_by | shipper_profiles_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.shipper_profiles.kyc_verified_by | shipper_profiles_kyc_verified_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.shipper_profiles.updated_by | shipper_profiles_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.subcontractor_charge_code_markups.created_by | subcontractor_charge_code_markups_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.subcontractor_charge_code_markups.updated_by | subcontractor_charge_code_markups_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.subcontractor_invitations.created_by | subcontractor_invitations_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.subcontractor_invitations.updated_by | subcontractor_invitations_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.subcontractor_relationships.created_by | subcontractor_relationships_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.subcontractor_relationships.updated_by | subcontractor_relationships_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.subscription_requests.activated_by | subscription_requests_activated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.subscription_requests.requested_by | subscription_requests_requested_by_fkey | NO ACTION | SET NULL | DROP NOT NULL | audit/metadata — D-02 case 1 |
| public.subscription_requests.reviewed_by | subscription_requests_reviewed_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.system_audit_log.performed_by | system_audit_log_performed_by_fkey | SET NULL | SET NULL (no change) | (already nullable) | already SET NULL per prior migration |
| public.task_categories.created_by | task_categories_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.template_update_batches.created_by | template_update_batches_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.units_of_measurement.created_by | units_of_measurement_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.units_of_measurement.updated_by | units_of_measurement_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.usage_events.user_id | usage_events_user_id_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.usage_realtime_events.user_id | usage_realtime_events_user_id_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.user_dashboard_widgets.user_id | user_dashboard_widgets_user_id_fkey | CASCADE | CASCADE (no change) | (unchanged) | ownership — already correct per D-02 case 2 |
| public.user_preferences.user_id | user_preferences_user_id_fkey | CASCADE | CASCADE (no change) | (unchanged) | ownership — already correct per D-02 case 2 |
| public.validation_audit_log.performed_by | validation_audit_log_performed_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.validation_exceptions.created_by | validation_exceptions_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.validation_exceptions.updated_by | validation_exceptions_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.vendor_invitations.created_by | vendor_invitations_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.vendor_invitations.updated_by | vendor_invitations_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.vendor_relationships.created_by | vendor_relationships_created_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |
| public.vendor_relationships.updated_by | vendor_relationships_updated_by_fkey | NO ACTION | SET NULL | (already nullable) | audit/metadata — D-02 case 1 |

---

## Migration Scope Summary

The migration (Task 3) emits one ALTER block per row in this table where `current action != new action`. That is:

- **142 columns** (133 nullable + 9 NOT NULL): emit `DROP CONSTRAINT IF EXISTS` + `ADD CONSTRAINT ... ON DELETE SET NULL`. The 9 NOT NULL columns also get `ALTER COLUMN ... DROP NOT NULL` BEFORE the FK redefinition.
- **+1 idempotent no-op** for `invoice_audit_trail.user_id` (DROP NOT NULL + DROP CONSTRAINT + ADD CONSTRAINT) per RESEARCH Open Question #1.
- **13 columns left untouched**: 11 already-CASCADE + 2 already-SET-NULL.

That matches the plan's Task 3 acceptance criteria of "at least 20 occurrences of `on delete set null`" with significant headroom.

## Schema-File Coverage Note (D-12 + RESEARCH Conflict #5)

Per RESEARCH Conflict #5 and CONTEXT.md D-12, the **schema snapshot files in `apps/web/supabase/schemas/` are systematically stale** — many tables in the discovery output have no schema-file home (e.g., `charge_codes`, `customer_relationships`, `account_tax_rates`, `vendor_relationships`, `partner_*`, `lsp_*`, `shipper_*`, `subscription_requests`, `invoice_approval_*`, `subcontractor_*`, etc.).

D-12 limits schema-file edits to the 12 enumerated files only:

- `03-accounts.sql`, `05-memberships.sql`
- `50-inaudit-core.sql`, `52-inaudit-core-fixed.sql`, `55-inaudit-seed-data.sql`
- `61-rate-card-approval-workflow.sql`, `62-ai-token-tracking.sql`
- `63-shipment-tracking-core.sql`, `66-master-bills.sql`, `67-shipment-documents-core.sql`
- `70-purchase-orders-core.sql`, `74-po-shipment-links.sql`

For all other tables in the discovery output, the migration is the sole source of truth — accepted tech debt per RESEARCH Pitfall 3. Future `supabase db diff` will continue to show drift on those tables (pre-existing condition; not a regression introduced by this phase).
