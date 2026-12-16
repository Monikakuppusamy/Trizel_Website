-- Drop the old version of the function (without container_size_id parameter)
-- to resolve the function overloading conflict
DROP FUNCTION IF EXISTS public.get_matching_charge_template(uuid, text, text, text, text, transport_mode, uuid);

-- Grant execute permission on the new function to authenticated and service_role
GRANT EXECUTE ON FUNCTION public.get_matching_charge_template(uuid, text, text, text, text, transport_mode, uuid, uuid) TO authenticated, service_role;
