-- Create webhook function for subscription request status changes
CREATE OR REPLACE FUNCTION public.handle_subscription_request_webhook()
RETURNS TRIGGER AS $$
BEGIN
  -- Only trigger webhook when status changes
  IF (TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status) THEN
    -- Webhook will be created via seed.sql for local development
    -- In production, create via Supabase dashboard
    RETURN NEW;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger for subscription request updates
CREATE TRIGGER subscription_request_webhook_trigger
  AFTER UPDATE ON public.subscription_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_subscription_request_webhook();

-- Add comment
COMMENT ON FUNCTION public.handle_subscription_request_webhook() IS 'Trigger function for subscription request webhooks';