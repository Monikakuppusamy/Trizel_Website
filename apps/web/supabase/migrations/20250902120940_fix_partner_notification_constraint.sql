-- Add missing notification type to partner_rate_notifications constraint
  ALTER TABLE public.partner_rate_notifications
  DROP CONSTRAINT IF EXISTS partner_rate_notifications_notification_type_check;

  ALTER TABLE public.partner_rate_notifications
  ADD CONSTRAINT partner_rate_notifications_notification_type_check
  CHECK (notification_type = ANY (ARRAY[
    'rate_card_approved'::text,
    'rate_card_rejected'::text,
    'rate_card_expiring'::text,
    'new_rate_request'::text,
    'rate_card_submitted'::text  -- ✅ Add missing type
  ]));