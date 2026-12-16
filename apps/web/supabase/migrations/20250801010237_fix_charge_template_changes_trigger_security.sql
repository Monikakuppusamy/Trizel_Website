-- Fix the charge template changes trigger function to run with elevated privileges
-- This allows the trigger to insert into charge_template_changes table despite RLS

-- Drop the existing trigger first
DROP TRIGGER IF EXISTS log_charge_template_changes_trigger ON public.charge_templates;

-- Recreate the function with SECURITY DEFINER
CREATE OR REPLACE FUNCTION public.log_charge_template_changes()
RETURNS TRIGGER 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.charge_template_changes (
      template_id,
      changed_by,
      previous_values,
      new_values,
      change_type,
      effective_date
    ) VALUES (
      NEW.id,
      NEW.created_by,
      '{}'::jsonb,
      row_to_json(NEW)::jsonb,
      'create',
      NEW.effective_from
    );
  ELSIF TG_OP = 'UPDATE' THEN
    -- Only log if significant fields changed
    IF OLD.name != NEW.name OR 
       OLD.charge_code != NEW.charge_code OR
       OLD.currency != NEW.currency OR
       OLD.amount != NEW.amount OR
       OLD.description IS DISTINCT FROM NEW.description OR
       OLD.effective_from != NEW.effective_from OR
       OLD.effective_to IS DISTINCT FROM NEW.effective_to OR
       OLD.is_active != NEW.is_active THEN
      
      INSERT INTO public.charge_template_changes (
        template_id,
        changed_by,
        previous_values,
        new_values,
        change_type,
        effective_date
      ) VALUES (
        NEW.id,
        NEW.updated_by,
        row_to_json(OLD)::jsonb,
        row_to_json(NEW)::jsonb,
        'update',
        COALESCE(NEW.effective_from, CURRENT_DATE)
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Recreate the trigger
CREATE TRIGGER log_charge_template_changes_trigger
  AFTER INSERT OR UPDATE ON public.charge_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.log_charge_template_changes();

-- Grant execute permission on the function
GRANT EXECUTE ON FUNCTION public.log_charge_template_changes() TO authenticated;
