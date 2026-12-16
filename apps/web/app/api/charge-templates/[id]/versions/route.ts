import { NextResponse } from 'next/server';

import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { Database } from '~/lib/database.types';

// GET handler to fetch version history for a charge template
export const GET = enhanceRouteHandler(
  async ({ request }) => {
    const client = getSupabaseServerClient<Database>();
    const url = new URL(request.url);
    const pathParts = url.pathname.split('/');
    // URL format: /api/charge-templates/[id]/versions
    const templateId = pathParts[pathParts.length - 2];

    if (!templateId) {
      return NextResponse.json(
        { error: 'Template ID is required' },
        { status: 400 }
      );
    }

    // First verify the template exists and user has access
    const { data: template, error: templateError } = await client
      .from('charge_templates')
      .select('id, lsp_account_id')
      .eq('id', templateId)
      .single();

    if (templateError || !template) {
      return NextResponse.json(
        { error: 'Charge template not found' },
        { status: 404 }
      );
    }

    // Fetch version history
    const { data: versions, error } = await client
      .from('charge_template_versions')
      .select(`
        id,
        template_id,
        version_number,
        snapshot,
        change_summary,
        created_at,
        created_by
      `)
      .eq('template_id', templateId)
      .order('version_number', { ascending: false });

    if (error) {
      console.error('Error fetching template versions:', error);
      return NextResponse.json(
        { error: 'Failed to fetch template versions' },
        { status: 500 }
      );
    }

    return NextResponse.json({ data: versions || [] });
  },
  {
    auth: true,
  }
);
