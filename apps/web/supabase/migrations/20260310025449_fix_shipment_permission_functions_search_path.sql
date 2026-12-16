/*
 * Fix: can_view_shipments and can_manage_shipments fail at runtime on remote
 * because SECURITY DEFINER + SET search_path TO '' means bare ::app_permissions
 * casts cannot resolve the type. Fix: qualify with ::public.app_permissions.
 */

CREATE OR REPLACE FUNCTION public.can_view_shipments(target_account_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  begin
    return (
      public.has_permission(auth.uid(), target_account_id, 'shipments.view'::public.app_permissions) or
      public.has_permission(auth.uid(), target_account_id, 'shipments.manage'::public.app_permissions) or
      public.has_permission(auth.uid(), target_account_id, 'shipments.admin'::public.app_permissions) or
      public.is_account_owner(target_account_id)
    );
  end;
$function$;

CREATE OR REPLACE FUNCTION public.can_manage_shipments(target_account_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  begin
    return (
      public.has_permission(auth.uid(), target_account_id, 'shipments.manage'::public.app_permissions) or
      public.has_permission(auth.uid(), target_account_id, 'shipments.admin'::public.app_permissions) or
      public.is_account_owner(target_account_id)
    );
  end;
$function$;

-- Fix remaining RLS policy functions with bare ::app_permissions casts

CREATE OR REPLACE FUNCTION public.can_approve_invoices(target_account_id uuid)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
    return (
        public.has_permission(auth.uid(), target_account_id, 'invoices.approve'::public.app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.admin'::public.app_permissions) or
        public.is_account_owner(target_account_id)
    );
end;
$function$;

CREATE OR REPLACE FUNCTION public.can_manage_rate_cards(target_account_id uuid)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
    return (
        public.has_permission(auth.uid(), target_account_id, 'rate_cards.manage'::public.app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.admin'::public.app_permissions) or
        public.is_account_owner(target_account_id)
    );
end;
$function$;

CREATE OR REPLACE FUNCTION public.can_export_reports(target_account_id uuid)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
    return (
        public.has_permission(auth.uid(), target_account_id, 'reports.export'::public.app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.approve'::public.app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.admin'::public.app_permissions) or
        public.is_account_owner(target_account_id)
    );
end;
$function$;

CREATE OR REPLACE FUNCTION public.can_manage_invoices(target_account_id uuid)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
    return (
        public.has_permission(auth.uid(), target_account_id, 'invoices.process'::public.app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.approve'::public.app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.admin'::public.app_permissions) or
        public.is_account_owner(target_account_id)
    );
end;
$function$;