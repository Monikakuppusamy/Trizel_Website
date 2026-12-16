#!/bin/bash

# =====================================================
# SETUP CHARGE CODES AND UN/LOCODE SCHEMA
# Run this script to apply the new migrations and seed data
# =====================================================

echo "🚀 Setting up Charge Codes and UN/LOCODE schema for Trizel..."

# Apply the new migrations
echo "📋 Applying charge codes schema migration..."
npx supabase db push --file apps/web/supabase/migrations/20250617120000_charge_codes_schema.sql

echo "📍 Applying UN/LOCODE schema migration..."
npx supabase db push --file apps/web/supabase/migrations/20250617120001_unlocode_schema.sql

echo "🌱 Loading seed data..."
npx supabase db push --file supabase/seed.sql

echo "✅ Setup complete!"
echo ""
echo "📊 What was created:"
echo "   • charge_codes table with 153 freight charge codes"
echo "   • unlocode_countries table with 20 major countries"
echo "   • unlocode_locations table with 30+ major ports/cities"
echo "   • Updated rate_cards schema to reference charge codes"
echo "   • Helper functions for UN/LOCODE parsing"
echo ""
echo "🔍 Verify the setup:"
echo "   1. Check Supabase dashboard for new tables"
echo "   2. Run verification queries in SQL editor"
echo "   3. Test charge code lookups in the application"
echo ""
echo "🎯 Next steps:"
echo "   1. Build Rate Card Management UI"
echo "   2. Implement rate validation engine"
echo "   3. Create UN/LOCODE import functionality"
