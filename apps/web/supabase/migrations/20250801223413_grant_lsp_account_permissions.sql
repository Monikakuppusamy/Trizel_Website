-- Grant execute permission on create_lsp_account function to authenticated users
-- This fixes the "permission denied for function create_lsp_account" error
-- that vendors get when trying to create LSP accounts

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.create_lsp_account(text) TO authenticated;

-- Also ensure the function has proper permissions for service role
GRANT EXECUTE ON FUNCTION public.create_lsp_account(text) TO service_role;

-- Add a comment to document the permissions
COMMENT ON FUNCTION public.create_lsp_account(text) IS 'Creates an LSP account for the authenticated user. Email is not required as it is stored in auth.users. Prevents duplicate LSP accounts per user and duplicate LSP names. Accessible by authenticated users.';
