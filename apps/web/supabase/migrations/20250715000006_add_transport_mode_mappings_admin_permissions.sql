-- Grant permissions for super admins to manage transport mode container mappings
-- Only super admins should be able to create, update, or delete these mappings

-- First, drop the existing read-only policy
DROP POLICY IF EXISTS "transport_mode_container_mappings_read" ON public.transport_mode_container_mappings;

-- Create read policy for all authenticated users
CREATE POLICY "transport_mode_container_mappings_select" 
ON public.transport_mode_container_mappings 
FOR SELECT 
TO authenticated 
USING (true);

-- Create insert policy for super admins only
CREATE POLICY "transport_mode_container_mappings_insert" 
ON public.transport_mode_container_mappings 
FOR INSERT 
TO authenticated 
WITH CHECK (public.is_super_admin());

-- Create update policy for super admins only
CREATE POLICY "transport_mode_container_mappings_update" 
ON public.transport_mode_container_mappings 
FOR UPDATE 
TO authenticated 
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

-- Create delete policy for super admins only
CREATE POLICY "transport_mode_container_mappings_delete" 
ON public.transport_mode_container_mappings 
FOR DELETE 
TO authenticated 
USING (public.is_super_admin());

-- Grant necessary permissions
GRANT INSERT, UPDATE, DELETE ON public.transport_mode_container_mappings TO authenticated;