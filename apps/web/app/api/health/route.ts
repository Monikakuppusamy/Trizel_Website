import { NextResponse } from 'next/server';

/**
 * Health check endpoint
 * Also used to retrieve CSRF token from X-CSRF-Token response header
 */
export async function GET() {
  return NextResponse.json({ status: 'ok' });
}