import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

const ApprovalSchema = z.object({
  token: z.string().uuid(),
  approved: z.boolean(),
  responseNotes: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { token, approved, responseNotes } = ApprovalSchema.parse(body);
    
    // Use admin client to bypass RLS for this specific operation
    const adminClient = getSupabaseServerAdminClient();
    
    // First, verify the token is valid
    const { data: approvalRequest, error: fetchError } = await adminClient
      .from('invoice_approval_requests')
      .select('id, status, token_expires_at')
      .eq('magic_token', token)
      .single();
    
    if (fetchError || !approvalRequest) {
      return NextResponse.json(
        { error: 'Invalid approval link' },
        { status: 404 }
      );
    }
    
    // Check if already responded
    if (approvalRequest.status !== 'pending') {
      return NextResponse.json(
        { error: 'This approval request has already been processed' },
        { status: 400 }
      );
    }
    
    // Check if expired
    if (approvalRequest.token_expires_at && new Date(approvalRequest.token_expires_at) < new Date()) {
      return NextResponse.json(
        { error: 'This approval link has expired' },
        { status: 400 }
      );
    }
    
    // Process the approval using the admin client
    const { data, error } = await adminClient.rpc('process_approval_response', {
      p_approval_id: approvalRequest.id,
      p_approved: approved,
      p_response_notes: responseNotes || undefined,
      p_magic_token: token,
    });
    
    if (error) {
      console.error('Error processing approval:', error);
      return NextResponse.json(
        { error: 'Failed to process approval' },
        { status: 500 }
      );
    }
    
    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('Approval API error:', error);
    
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request data' },
        { status: 400 }
      );
    }
    
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}