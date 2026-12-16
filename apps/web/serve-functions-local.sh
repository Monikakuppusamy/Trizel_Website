#!/bin/bash
# Serve Supabase Edge Functions locally with environment variables

cd "$(dirname "$0")"

echo "Serving Edge Functions with environment variables from supabase/.env.local..."
supabase functions serve --env-file ./supabase/.env.local

# Or serve a specific function:
# supabase functions serve process-invoice --env-file ./supabase/.env.local
