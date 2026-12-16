import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

// Zod Schema for GET request query parameters
const GetMappingsQuerySchema = z.object({
  account_id: z.string().uuid(),
});

// Zod Schema for POST request body
const CreateMappingBodySchema = z.object({
  account_id: z.string().uuid(),
  vendor_charge_code: z.string().min(1),
  trizel_charge_code_id: z.string().uuid(),
});

// Zod Schema for PUT request body
const UpdateMappingBodySchema = z.object({
  trizel_charge_code_id: z.string().uuid(),
});

// Zod Schema for DELETE request query parameters
const DeleteMappingQuerySchema = z.object({
  mapping_id: z.string().uuid(),
});

/**
 * @name GET
 * @description Fetches all charge code mappings for a given vendor account.
 */
export async function GET(request: NextRequest) {
  const client = getSupabaseServerClient();

  // Check authentication
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const searchParams = request.nextUrl.searchParams;

  const params = {
    account_id: searchParams.get('account_id'),
  };

  const validation = GetMappingsQuerySchema.safeParse(params);

  if (!validation.success) {
    return NextResponse.json({ error: 'Invalid parameters' }, { status: 400 });
  }

  const { data, error } = await client
    .from('vendor_charge_code_mappings')
    .select(`
      id,
      vendor_charge_code,
      trizel_charge_code:charge_codes(id, charge_code, description)
    `)
    .eq('vendor_account_id', validation.data.account_id);

  if (error) {
    console.error('Error fetching charge code mappings:', error);
    return NextResponse.json({ error: 'Failed to fetch mappings' }, { status: 500 });
  }

  return NextResponse.json(data);
}

/**
 * @name POST
 * @description Creates a new charge code mapping for a vendor.
 */
export async function POST(request: NextRequest) {
  const client = getSupabaseServerClient();

  // Check authentication
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();

  const validation = CreateMappingBodySchema.safeParse(body);

  if (!validation.success) {
    return NextResponse.json({ error: 'Invalid request body', details: validation.error.flatten() }, { status: 400 });
  }

  const { account_id, vendor_charge_code, trizel_charge_code_id } = validation.data;

  const { data, error } = await client
    .from('vendor_charge_code_mappings')
    .insert({
      vendor_account_id: account_id,
      vendor_charge_code,
      trizel_charge_code_id,
    })
    .select('id')
    .single();

  if (error) {
    console.error('Error creating charge code mapping:', error);

    if (error.code === '23505') { // unique_violation
      return NextResponse.json({ error: 'This charge code is already mapped.' }, { status: 409 });
    }

    return NextResponse.json({ error: 'Failed to create mapping', details: error.message }, { status: 500 });
  }

  return NextResponse.json({ id: data.id }, { status: 201 });
}

/**
 * @name PUT
 * @description Updates an existing charge code mapping.
 */
export async function PUT(request: NextRequest) {
  const client = getSupabaseServerClient();

  // Check authentication
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const mapping_id = request.nextUrl.searchParams.get('mapping_id');
  const body = await request.json();

  const bodyValidation = UpdateMappingBodySchema.safeParse(body);
  if (!bodyValidation.success) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  if (!mapping_id) {
    return NextResponse.json({ error: 'Missing mapping_id parameter' }, { status: 400 });
  }

  const { error } = await client
    .from('vendor_charge_code_mappings')
    .update({
      trizel_charge_code_id: bodyValidation.data.trizel_charge_code_id,
    })
    .eq('id', mapping_id);

  if (error) {
    console.error('Error updating charge code mapping:', error);
    return NextResponse.json({ error: 'Failed to update mapping' }, { status: 500 });
  }

  return NextResponse.json({ success: true }, { status: 200 });
}

/**
 * @name DELETE
 * @description Deletes a charge code mapping.
 */
export async function DELETE(request: NextRequest) {
  const client = getSupabaseServerClient();

  // Check authentication
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const mapping_id = request.nextUrl.searchParams.get('mapping_id');

  const validation = DeleteMappingQuerySchema.safeParse({ mapping_id });

  if (!validation.success) {
    return NextResponse.json({ error: 'Invalid mapping_id parameter' }, { status: 400 });
  }

  const { error } = await client
    .from('vendor_charge_code_mappings')
    .delete()
    .eq('id', validation.data.mapping_id);

  if (error) {
    console.error('Error deleting charge code mapping:', error);
    return NextResponse.json({ error: 'Failed to delete mapping' }, { status: 500 });
  }

  return NextResponse.json({ success: true }, { status: 200 });
}