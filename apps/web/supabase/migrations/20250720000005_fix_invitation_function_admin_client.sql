-- Create an overloaded version of add_invitations_to_account that accepts invited_by user_id
-- This is needed when using admin client where auth.uid() is not available
CREATE OR REPLACE FUNCTION public.add_invitations_to_account(
  account_slug text,
  invitations public.invitation[],
  invited_by_user_id uuid
) RETURNS public.invitations[]
SET search_path = ''
AS $$
DECLARE
    new_invitation public.invitations;
    all_invitations public.invitations[] := array[]::public.invitations[];
    invite_token text;
    email text;
    role varchar(50);
BEGIN
    FOREACH email, role IN ARRAY invitations LOOP
        invite_token := extensions.uuid_generate_v4();

        INSERT INTO public.invitations(
            email,
            account_id,
            invited_by,
            role,
            invite_token)
        VALUES (
            email,
            (SELECT id FROM public.accounts WHERE slug = account_slug),
            invited_by_user_id,
            role,
            invite_token)
        RETURNING * INTO new_invitation;

        all_invitations := array_append(all_invitations, new_invitation);
    END LOOP;

    RETURN all_invitations;
END;
$$ LANGUAGE plpgsql;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.add_invitations_to_account(text, public.invitation[], uuid) TO authenticated, service_role;