-- Add rate_cards.approve permission to the customer role
-- Allows customers to approve/reject rate cards assigned to them by LSPs

-- Fix identity sequence if out of sync (seed data may use explicit IDs)
SELECT setval(
  pg_get_serial_sequence('public.role_permissions', 'id'),
  (SELECT MAX(id) FROM public.role_permissions)
);

INSERT INTO public.role_permissions (role, permission)
VALUES ('customer', 'rate_cards.approve')
ON CONFLICT (role, permission) DO NOTHING;
