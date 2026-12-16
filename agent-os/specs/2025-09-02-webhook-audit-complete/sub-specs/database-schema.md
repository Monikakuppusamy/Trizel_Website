# Database Schema

This is the database schema implementation for the spec detailed in @agent-os/specs/2025-09-02-webhook-audit-complete/spec.md

> Created: 2025-09-02
> Version: 1.0.0

## Missing Webhooks to Add

### 1. Partner Relationships Webhook

**Table**: `partner_relationships`
**Purpose**: Handle new partner relationship creation events

```sql
-- PARTNER RELATIONSHIPS WEBHOOK (LOCAL DEVELOPMENT ONLY)
-- webhook triggered after partner relationship insert
create trigger "partner_relationships_insert"
    after insert
    on "public"."partner_relationships"
    for each row
execute function "supabase_functions"."http_request"(
        'http://host.docker.internal:3000/api/db/webhook',
        'POST',
        '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"WEBHOOKSECRET"}',
        '{}',
        '5000'
                 );
```

### 2. Partner Rate Notifications Webhook

**Table**: `partner_rate_notifications`  
**Purpose**: Process partner notifications for rate card status changes

```sql
-- PARTNER RATE NOTIFICATIONS WEBHOOK (LOCAL DEVELOPMENT ONLY)
-- webhook triggered after partner rate notification insert
create trigger "partner_rate_notifications_insert"
    after insert
    on "public"."partner_rate_notifications"
    for each row
execute function "supabase_functions"."http_request"(
        'http://host.docker.internal:3000/api/db/webhook',
        'POST',
        '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"WEBHOOKSECRET"}',
        '{}',
        '5000'
                 );
```

### 3. Partner Charge Code Markups Webhook

**Table**: `partner_charge_code_markups`
**Purpose**: Handle partner markup configuration changes

```sql
-- PARTNER CHARGE CODE MARKUPS WEBHOOK (LOCAL DEVELOPMENT ONLY)
-- webhook triggered after partner charge code markup changes
create trigger "partner_charge_code_markups_changes"
    after insert or update or delete
    on "public"."partner_charge_code_markups"
    for each row
execute function "supabase_functions"."http_request"(
        'http://host.docker.internal:3000/api/db/webhook',
        'POST',
        '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"WEBHOOKSECRET"}',
        '{}',
        '5000'
                 );
```

### 4. Rate Cards Insert Webhook (Optional Enhancement)

**Table**: `rate_cards`
**Purpose**: Usage tracking and notification for new rate card creation

```sql
-- RATE CARDS INSERT WEBHOOK (LOCAL DEVELOPMENT ONLY)
-- webhook triggered after rate card insert
create trigger "rate_cards_insert"
    after insert
    on "public"."rate_cards"
    for each row
execute function "supabase_functions"."http_request"(
        'http://host.docker.internal:3000/api/db/webhook',
        'POST',
        '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"WEBHOOKSECRET"}',
        '{}',
        '5000'
                 );
```

## Implementation Notes

### Location
Add these webhooks to: `apps/web/supabase/seeds/seed.sql`

### Positioning
Insert after existing partner_invitations_insert webhook (around line 1400)

### Handler Dependencies
These webhooks require corresponding handler services:
- PartnerRelationshipsWebhookService
- PartnerNotificationsWebhookService  
- PartnerMarkupsWebhookService (optional)

### Database Router Updates
Update `packages/database-webhooks/src/server/services/database-webhook-router.service.ts` to add cases for:
- partner_relationships
- partner_rate_notifications
- partner_charge_code_markups

## Rationale

### Why These Webhooks Are Needed

1. **partner_relationships_insert**: Currently partner relationship creation has no automated follow-up (welcome emails, setup instructions, etc.)

2. **partner_rate_notifications_insert**: Partner notifications are inserted but not processed - no email delivery or external notifications

3. **partner_charge_code_markups_changes**: Markup changes should trigger business logic (rate card updates, customer notifications, etc.)

4. **rate_cards_insert**: Rate card creation should trigger usage tracking and potentially customer notifications

### Security Considerations
- All webhooks use same security pattern as existing webhooks
- Local development only (production requires manual Supabase Dashboard configuration)
- Standard timeout and error handling