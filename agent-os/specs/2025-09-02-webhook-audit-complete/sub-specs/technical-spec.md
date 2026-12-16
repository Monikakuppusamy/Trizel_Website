# Technical Specification

This is the technical specification for the spec detailed in @agent-os/specs/2025-09-02-webhook-audit-complete/spec.md

> Created: 2025-09-02
> Version: 1.0.0

## Technical Requirements

### Database Webhook Audit Results

**✅ EXISTING Webhooks in seeds.sql**

*Core System Webhooks:*
- `accounts_teardown` (DELETE on accounts) - ✅ Has handler
- `invitations_insert` (INSERT on invitations) - ✅ Has handler  
- `subscriptions_delete` (DELETE on subscriptions) - ✅ Has handler

*Invoice & Validation Webhooks:*
- `invoice_validation_insert` (INSERT on invoices) - ⚠️ Handler status unknown
- `invoice_validation_update` (UPDATE on invoices) - ⚠️ Handler status unknown
- `line_item_validation_changes` (INSERT/UPDATE/DELETE on invoice_line_items) - ⚠️ Handler status unknown

*Partner & Subcontractor Webhooks:*
- `subcontractor_invitations_insert` (INSERT on subcontractor_invitations) - ✅ Has handler (legacy)
- `partner_invitations_insert` (INSERT on partner_invitations) - ✅ Has handler

*Billing & Usage Webhooks:*
- `subscription_request_status_update` (UPDATE on subscription_requests) - ✅ Has handler
- `billing_usage_events_insert` (INSERT on billing_usage_events) - ✅ Has handler  
- `usage_realtime_events_insert` (INSERT on usage_realtime_events) - ⚠️ Handler status unknown
- `metered_charges_insert` (INSERT on metered_charges) - ⚠️ Handler status unknown
- `billing_cycles_update` (UPDATE on billing_cycles) - ⚠️ Handler status unknown

*Rate Card Webhooks:*
- `rate_card_approvals_insert` (INSERT on rate_card_approvals) - ⚠️ Handler status unknown

**❌ MISSING Critical Webhooks**

1. **`partner_relationships_insert`** - INSERT on partner_relationships table
   - Purpose: Handle new partner relationship creation and initialization
   - Handler: Create PartnerRelationshipsWebhookService
   - Priority: HIGH (Partner workflow critical)

2. **`partner_rate_notifications_insert`** - INSERT on partner_rate_notifications table  
   - Purpose: Send partner notifications for rate card status changes
   - Handler: Create PartnerNotificationsWebhookService
   - Priority: HIGH (Partner workflow critical)

3. **`partner_charge_code_markups_insert`** - INSERT on partner_charge_code_markups table
   - Purpose: Handle partner markup configuration changes
   - Handler: Internal processing service
   - Priority: MEDIUM

4. **`rate_cards_insert`** - INSERT on rate_cards table
   - Purpose: Usage tracking and analytics when new rate cards created
   - Handler: Integrate with existing usage tracking
   - Priority: MEDIUM

5. **`vendor_relationships_insert`** - INSERT on vendor_relationships table
   - Purpose: Handle vendor onboarding notifications
   - Handler: Reuse invitation service patterns
   - Priority: LOW

## Approach

### 1. Database Trigger Creation

All missing webhooks require standard Supabase trigger format:

```sql
create trigger "webhook_name"
    after insert on "public"."table_name"
    for each row
execute function "supabase_functions"."http_request"(
    'http://host.docker.internal:3000/api/db/webhook',
    'POST',
    '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"WEBHOOKSECRET"}',
    '{}',
    '5000'
);
```

### 2. Handler Router Updates

Update `@packages/database-webhooks/src/server/services/database-webhook-router.service.ts`:

```typescript
// Add new webhook cases
case 'partner_relationships':
  return this.partnerRelationshipsWebhookService.handleInsert(payload);
case 'partner_rate_notifications':
  return this.partnerNotificationsWebhookService.handleInsert(payload);
case 'partner_charge_code_markups':
  return this.partnerMarkupsWebhookService.handleInsert(payload);
```

### 3. Handler Service Creation

**New Service Files Required:**
- `partner-relationships-webhook.service.ts`
- `partner-notifications-webhook.service.ts`
- `partner-markups-webhook.service.ts` (if needed)

**Service Pattern:**
```typescript
export class PartnerRelationshipsWebhookService {
  async handleInsert(payload: WebhookPayload) {
    // Partner relationship initialization logic
    // Send welcome notifications
    // Setup initial permissions
  }
}
```

### 4. Handler Status Investigation

**Investigate Unknown Handlers:**
- Invoice validation webhooks
- Usage realtime events
- Metered charges
- Billing cycles
- Rate card approvals

**Action:** Audit existing handler implementations to determine if these webhooks have active handlers or need new ones.

## External Dependencies

1. **Email Service** - Partner notification emails
2. **Database Functions** - Partner relationship setup
3. **Analytics Service** - Usage tracking integration
4. **Notification System** - Real-time partner updates

## Implementation Order

**Phase 1: Critical Partner Webhooks**
1. partner_relationships_insert
2. partner_rate_notifications_insert

**Phase 2: System Completeness**
3. Handler status investigation for unknown webhooks
4. partner_charge_code_markups_insert

**Phase 3: Enhancement**
5. rate_cards_insert (usage tracking)
6. vendor_relationships_insert

## Testing Requirements

- Unit tests for each webhook handler service
- Integration tests for database trigger execution
- End-to-end tests for partner workflow webhook chains
- Performance testing for high-volume webhook scenarios