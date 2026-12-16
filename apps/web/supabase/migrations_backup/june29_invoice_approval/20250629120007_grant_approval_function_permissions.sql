-- Grant execute permissions on approval functions to authenticated users
GRANT EXECUTE ON FUNCTION public.create_approval_request(uuid, uuid, text[], text, jsonb, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_approval_response(uuid, boolean, text, uuid) TO authenticated;

-- Also ensure the invoice validation summary function has proper permissions
GRANT EXECUTE ON FUNCTION public.get_invoice_validation_summary(uuid) TO authenticated;