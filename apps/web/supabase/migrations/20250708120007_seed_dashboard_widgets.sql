-- =====================================================
-- SEED DASHBOARD WIDGETS
-- =====================================================

-- Only insert if no widgets exist
INSERT INTO public.dashboard_widgets (
    widget_code,
    widget_name,
    widget_description,
    widget_type,
    default_size,
    category,
    allowed_account_types,
    allowed_roles,
    is_active,
    is_default,
    data_source,
    refresh_interval,
    sort_order
)
SELECT * FROM (VALUES
    -- Overview widgets
    ('revenue_summary', 'Revenue Summary', 'Overview of revenue metrics', 'stat', 'medium', 'overview', ARRAY['lsp', 'shipper'], NULL::text[], true, true, 'api/dashboard/revenue', 300, 1),
    ('invoice_status', 'Invoice Status', 'Current invoice processing status', 'chart', 'large', 'overview', ARRAY['shipper'], NULL::text[], true, true, 'api/dashboard/invoices', 300, 2),
    ('pending_approvals', 'Pending Approvals', 'Items awaiting your approval', 'list', 'medium', 'overview', ARRAY['lsp', 'shipper'], NULL::text[], true, true, 'api/dashboard/approvals', 60, 3),
    
    -- Operations widgets
    ('shipment_tracker', 'Active Shipments', 'Track current shipments', 'map', 'full', 'operations', ARRAY['lsp', 'shipper'], NULL::text[], true, false, 'api/dashboard/shipments', 120, 4),
    ('rate_card_usage', 'Rate Card Usage', 'Current rate card utilization', 'chart', 'medium', 'operations', ARRAY['lsp'], NULL::text[], true, false, 'api/dashboard/rate-usage', 600, 5),
    ('validation_summary', 'Validation Summary', 'Invoice validation statistics', 'stat', 'small', 'operations', ARRAY['shipper'], NULL::text[], true, true, 'api/dashboard/validations', 300, 6),
    
    -- Financial widgets
    ('spend_analysis', 'Spend Analysis', 'Analyze spending patterns', 'chart', 'large', 'financial', ARRAY['shipper'], NULL::text[], true, false, 'api/dashboard/spend', 900, 7),
    ('revenue_forecast', 'Revenue Forecast', 'Projected revenue trends', 'chart', 'large', 'financial', ARRAY['lsp'], NULL::text[], true, false, 'api/dashboard/forecast', 900, 8),
    ('cost_breakdown', 'Cost Breakdown', 'Detailed cost analysis', 'table', 'medium', 'financial', ARRAY['lsp', 'shipper'], NULL::text[], true, false, 'api/dashboard/costs', 600, 9),
    
    -- Analytics widgets
    ('performance_metrics', 'Performance Metrics', 'Key performance indicators', 'chart', 'large', 'analytics', ARRAY['lsp', 'shipper'], NULL::text[], true, false, 'api/dashboard/kpi', 600, 10),
    ('trend_analysis', 'Trend Analysis', 'Historical trends and patterns', 'chart', 'large', 'analytics', ARRAY['lsp', 'shipper'], NULL::text[], true, false, 'api/dashboard/trends', 1800, 11),
    
    -- Tasks widgets
    ('task_list', 'My Tasks', 'Your pending tasks and actions', 'list', 'medium', 'tasks', ARRAY['lsp', 'shipper'], NULL::text[], true, true, 'api/dashboard/tasks', 120, 12),
    ('calendar_view', 'Calendar', 'Upcoming events and deadlines', 'calendar', 'large', 'tasks', ARRAY['lsp', 'shipper'], NULL::text[], true, false, 'api/dashboard/calendar', 300, 13)
) AS widgets(widget_code, widget_name, widget_description, widget_type, default_size, category, allowed_account_types, allowed_roles, is_active, is_default, data_source, refresh_interval, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.dashboard_widgets LIMIT 1);