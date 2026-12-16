import 'server-only';

import { cache } from 'react';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

export type DashboardWidget = {
  id: string;
  widget_code: string;
  widget_name: string;
  widget_description: string | null;
  widget_type: 'chart' | 'stat' | 'list' | 'calendar' | 'table' | 'map';
  default_size: 'small' | 'medium' | 'large' | 'full' | null;
  category: 'overview' | 'operations' | 'financial' | 'analytics' | 'tasks';
  allowed_account_types: string[] | null;
  allowed_roles: string[] | null;
  config_schema: any;
  is_active: boolean | null;
  is_default: boolean | null;
};

export type UserDashboardWidget = {
  id: string;
  widget_id: string;
  position: number;
  size: 'small' | 'medium' | 'large' | 'full';
  is_visible: boolean;
  config: any;
  widget: DashboardWidget;
};

export const loadDashboardWidgets = cache(dashboardWidgetsLoader);

async function dashboardWidgetsLoader() {
  const [user, client] = await Promise.all([
    requireUserInServerComponent(),
    Promise.resolve(getSupabaseServerClient()),
  ]);

  // Get all available widgets
  const { data: availableWidgets, error: widgetsError } = await client
    .from('dashboard_widgets')
    .select('*')
    .eq('is_active', true)
    .order('category')
    .order('sort_order');

  if (widgetsError) {
    throw widgetsError;
  }

  // Get user's current widget configuration
  const { data: userWidgets, error: userWidgetsError } = await client
    .from('user_dashboard_widgets')
    .select(`
      *,
      widget:dashboard_widgets(*)
    `)
    .eq('user_id', user.id)
    .order('position');

  if (userWidgetsError) {
    throw userWidgetsError;
  }

  return {
    availableWidgets: availableWidgets || [],
    userWidgets: userWidgets || [],
    userId: user.id,
  };
}