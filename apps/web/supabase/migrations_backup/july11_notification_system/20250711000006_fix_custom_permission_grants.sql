-- Fix missing grants for custom permission functions

-- Grant execute permissions on has_custom_permission function
GRANT EXECUTE ON FUNCTION public.has_custom_permission(uuid, uuid, public.app_permissions) TO authenticated, service_role;

-- Grant execute permissions on has_custom_role function
GRANT EXECUTE ON FUNCTION public.has_custom_role(uuid, uuid, text) TO authenticated, service_role;

-- Also ensure has_permission has proper grants (it's being replaced but needs grants)
GRANT EXECUTE ON FUNCTION public.has_permission(uuid, uuid, public.app_permissions) TO authenticated, service_role;