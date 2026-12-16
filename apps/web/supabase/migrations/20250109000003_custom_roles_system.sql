-- Custom roles system for accounts
-- Allows accounts to create their own roles with custom permissions

-- Table for account-specific custom roles
CREATE TABLE IF NOT EXISTS public.account_custom_roles (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE NOT NULL,
  role_name text NOT NULL,
  display_name text NOT NULL,
  description text,
  hierarchy_level integer NOT NULL DEFAULT 100,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  
  -- Ensure role names are unique within an account
  UNIQUE(account_id, role_name),
  
  -- Ensure hierarchy levels don't conflict with system roles
  CONSTRAINT custom_role_hierarchy_range CHECK (hierarchy_level >= 50 AND hierarchy_level <= 999)
);

-- Table for custom role permissions
CREATE TABLE IF NOT EXISTS public.account_role_permissions (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE NOT NULL,
  role_name text NOT NULL,
  permission public.app_permissions NOT NULL,
  created_at timestamptz DEFAULT now(),
  
  -- Foreign key to custom roles
  FOREIGN KEY (account_id, role_name) REFERENCES public.account_custom_roles(account_id, role_name) ON DELETE CASCADE,
  
  -- Ensure unique permissions per role
  UNIQUE(account_id, role_name, permission)
);

-- Enable RLS
ALTER TABLE public.account_custom_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_role_permissions ENABLE ROW LEVEL SECURITY;

-- RLS Policies for account_custom_roles
CREATE POLICY "Users can view custom roles in their account" 
  ON public.account_custom_roles 
  FOR SELECT 
  TO authenticated 
  USING (
    public.has_role_on_account(account_id)
  );

CREATE POLICY "Users with roles.manage permission can create custom roles" 
  ON public.account_custom_roles 
  FOR INSERT 
  TO authenticated 
  WITH CHECK (
    public.has_permission(auth.uid(), account_id, 'roles.manage'::public.app_permissions)
  );

CREATE POLICY "Users with roles.manage permission can update custom roles" 
  ON public.account_custom_roles 
  FOR UPDATE 
  TO authenticated 
  USING (
    public.has_permission(auth.uid(), account_id, 'roles.manage'::public.app_permissions)
  )
  WITH CHECK (
    public.has_permission(auth.uid(), account_id, 'roles.manage'::public.app_permissions)
  );

CREATE POLICY "Users with roles.manage permission can delete custom roles" 
  ON public.account_custom_roles 
  FOR DELETE 
  TO authenticated 
  USING (
    public.has_permission(auth.uid(), account_id, 'roles.manage'::public.app_permissions)
  );

-- RLS Policies for account_role_permissions
CREATE POLICY "Users can view custom role permissions in their account" 
  ON public.account_role_permissions 
  FOR SELECT 
  TO authenticated 
  USING (
    public.has_role_on_account(account_id)
  );

CREATE POLICY "Users with roles.manage permission can manage custom role permissions" 
  ON public.account_role_permissions 
  FOR ALL 
  TO authenticated 
  USING (
    public.has_permission(auth.uid(), account_id, 'roles.manage'::public.app_permissions)
  )
  WITH CHECK (
    public.has_permission(auth.uid(), account_id, 'roles.manage'::public.app_permissions)
  );

-- Function to check if a user has a custom role
CREATE OR REPLACE FUNCTION public.has_custom_role(
  p_user_id uuid,
  p_account_id uuid,
  p_role_name text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Check if user has this custom role
  RETURN EXISTS (
    SELECT 1
    FROM public.accounts_memberships
    WHERE user_id = p_user_id
      AND account_id = p_account_id
      AND account_role = p_role_name
  );
END;
$$;

-- Function to check custom role permissions
CREATE OR REPLACE FUNCTION public.has_custom_permission(
  p_user_id uuid,
  p_account_id uuid,
  p_permission public.app_permissions
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_role text;
BEGIN
  -- Get user's role in the account
  SELECT account_role INTO v_user_role
  FROM public.accounts_memberships
  WHERE user_id = p_user_id
    AND account_id = p_account_id;
    
  IF v_user_role IS NULL THEN
    RETURN false;
  END IF;
  
  -- Check if it's a custom role with this permission
  RETURN EXISTS (
    SELECT 1
    FROM public.account_role_permissions
    WHERE account_id = p_account_id
      AND role_name = v_user_role
      AND permission = p_permission
  );
END;
$$;

-- Update the has_permission function to check custom roles too
CREATE OR REPLACE FUNCTION public.has_permission (
  user_id uuid,
  account_id uuid,
  permission_name public.app_permissions
) RETURNS boolean
SET search_path = ''
AS $$
BEGIN
    -- First check system role permissions
    IF EXISTS(
        SELECT 1
        FROM public.accounts_memberships
        JOIN public.role_permissions ON
            accounts_memberships.account_role = role_permissions.role
        WHERE
            accounts_memberships.user_id = has_permission.user_id
            AND accounts_memberships.account_id = has_permission.account_id
            AND role_permissions.permission = has_permission.permission_name
    ) THEN
        RETURN true;
    END IF;
    
    -- Then check custom role permissions
    RETURN public.has_custom_permission(user_id, account_id, permission_name);
END;
$$ LANGUAGE plpgsql;

-- Function to get all available enum values (for permission selector)
CREATE OR REPLACE FUNCTION public.get_enum_values(enum_name text)
RETURNS text[]
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT array_agg(enumlabel::text ORDER BY enumsortorder)
  FROM pg_enum
  WHERE enumtypid = (
    SELECT oid 
    FROM pg_type 
    WHERE typname = enum_name 
    AND typnamespace = (
      SELECT oid 
      FROM pg_namespace 
      WHERE nspname = 'public'
    )
  );
$$;

GRANT EXECUTE ON FUNCTION public.get_enum_values(text) TO authenticated;

-- Indexes for performance
CREATE INDEX idx_account_custom_roles_account_id ON public.account_custom_roles(account_id);
CREATE INDEX idx_account_role_permissions_account_id ON public.account_role_permissions(account_id);
CREATE INDEX idx_account_role_permissions_role_name ON public.account_role_permissions(account_id, role_name);