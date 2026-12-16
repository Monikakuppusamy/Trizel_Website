-- Grant execute permission on create_rate_card_version function to authenticated users
GRANT EXECUTE ON FUNCTION public.create_rate_card_version(UUID, TEXT) TO authenticated;