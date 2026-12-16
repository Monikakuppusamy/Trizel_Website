#!/bin/bash

# =====================================================
# COMPLETE RATE CARD SYSTEM SETUP - WITH FIXES
# Sets up charge codes, UN/LOCODE, sample rate cards, and fixes dashboard issues
# =====================================================

echo "🚀 Setting up Complete Rate Card System for Trizel (With Dashboard Fix)..."
echo ""

# Check if we're in the right directory
if [ ! -f "package.json" ]; then
    echo "❌ Error: Please run this script from the project root directory"
    exit 1
fi

echo "🧹 Step 0: Cleaning up duplicate migration files..."
# Remove old duplicate files to avoid conflicts
rm -f apps/web/supabase/migrations/20250617120000_charge_codes_schema.sql
rm -f apps/web/supabase/migrations/20250617120002_charge_codes_seed_data.sql
rm -f apps/web/supabase/migrations/20250617120003_enhanced_rate_card_schema.sql
echo "✅ Old duplicate files removed"

echo ""
echo "📋 Step 1: Applying charge codes schema..."
if npx supabase db push --file apps/web/supabase/migrations/20250617120006_charge_codes_schema.sql; then
    echo "✅ Charge codes schema applied successfully"
else
    echo "❌ Failed to apply charge codes schema"
    exit 1
fi

echo ""
echo "📍 Step 2: Applying UN/LOCODE schema..."
if npx supabase db push --file apps/web/supabase/migrations/20250617120007_unlocode_schema.sql; then
    echo "✅ UN/LOCODE schema applied successfully"
else
    echo "❌ Failed to apply UN/LOCODE schema"
    exit 1
fi

echo ""
echo "🔧 Step 3: Applying enhanced rate card schema..."
if npx supabase db push --file apps/web/supabase/migrations/20250617120008_enhanced_rate_card_schema.sql; then
    echo "✅ Enhanced rate card schema applied successfully"
else
    echo "❌ Failed to apply enhanced rate card schema"
    exit 1
fi

echo ""
echo "🌍 Step 4: Loading UN/LOCODE import functions..."
if npx supabase db push --file apps/web/supabase/migrations/20250617120009_unlocode_import_functions.sql; then
    echo "✅ UN/LOCODE import functions loaded successfully"
else
    echo "❌ Failed to load UN/LOCODE import functions"
    exit 1
fi

echo ""
echo "🌱 Step 5: Loading charge codes seed data..."
if npx supabase db push --file supabase/seed.sql; then
    echo "✅ Charge codes seed data loaded successfully"
else
    echo "❌ Failed to load charge codes seed data"
    exit 1
fi

echo ""
echo "📦 Step 6: Creating sample rate card..."
if npx supabase db push --file apps/web/supabase/migrations/20250617120010_sample_rate_card_data.sql; then
    echo "✅ Sample rate card created successfully"
else
    echo "❌ Failed to create sample rate card"
    exit 1
fi

echo ""
echo "🔧 Step 7: Fixing dashboard function (PERMANENT FIX)..."
if npx supabase db push --file apps/web/supabase/migrations/20250617120011_fix_dashboard_function_permanent.sql; then
    echo "✅ Dashboard function fixed permanently"
else
    echo "❌ Failed to fix dashboard function"
    exit 1
fi

echo ""
echo "📊 Step 8: Creating sample invoice data..."
if npx supabase db push --file apps/web/supabase/migrations/20250617120012_sample_invoice_data.sql; then
    echo "✅ Sample invoice data created successfully"
else
    echo "❌ Failed to create sample invoice data"
    exit 1
fi

echo ""
echo "🎉 SETUP COMPLETE!"
echo ""
echo "📊 What was created:"
echo "   ✅ 153 freight charge codes (ORG/PTP/DEST/MGMT segments)"
echo "   ✅ 45+ countries with UN/LOCODE"
echo "   ✅ 50+ major ports and cities worldwide"
echo "   ✅ Exchange rates system (multi-currency support)"
echo "   ✅ Enhanced rate card schema with door-to-door support"
echo "   ✅ Rate card rates table (missing table now created)"
echo "   ✅ Sample rate card: CNYTN → AUMEL with real charges"
echo "   ✅ Rate calculation and summary functions"
echo "   ✅ PERMANENT DASHBOARD FIX (app_permissions type issue resolved)"
echo "   ✅ Sample invoice data (4 invoices with line items and validations)"
echo ""
echo "🔍 Verify the setup:"
echo "   1. Open Supabase dashboard"
echo "   2. Check tables: charge_codes, rate_card_rates, unlocode_locations, invoices"
echo "   3. Run: SELECT COUNT(*) FROM charge_codes; (should return 153)"
echo "   4. Run: SELECT COUNT(*) FROM unlocode_locations; (should return 50+)"
echo "   5. Run: SELECT COUNT(*) FROM invoices; (should return 4+)"
echo "   6. Check rate_card_summaries table for calculated totals"
echo "   7. Visit invoice management page - should work without errors!"
echo ""
echo "📁 Migration files applied (in order):"
echo "   1. 20250617120006_charge_codes_schema.sql"
echo "   2. 20250617120007_unlocode_schema.sql"
echo "   3. 20250617120008_enhanced_rate_card_schema.sql"
echo "   4. 20250617120009_unlocode_import_functions.sql"
echo "   5. 20250617120010_sample_rate_card_data.sql"
echo "   6. 20250617120011_fix_dashboard_function_permanent.sql (🔧 DASHBOARD FIX)"
echo "   7. 20250617120012_sample_invoice_data.sql (📊 SAMPLE DATA)"
echo ""
echo "🎯 Next steps:"
echo "   1. 🖥️  Build Rate Card Management UI"
echo "   2. ⚙️  Implement Rate Validation Engine"
echo "   3. 📊 Create Rate Card Analysis Dashboard"
echo "   4. 🔄 Build Invoice-Rate Card Integration"
echo ""
echo "✅ Issues Fixed:"
echo "   • app_permissions type error - PERMANENTLY RESOLVED"
echo "   • Missing invoice data - 4 sample invoices created"
echo "   • Dashboard function crashes - Fixed with proper error handling"
echo "   • Invoice management page errors - Should work perfectly now"
echo ""
echo "🚀 Ready to start building the Rate Card Management interface!"
echo "💡 Try visiting the invoice management page - it should display sample data!"

# Make the script executable
chmod +x setup-trizel-complete.sh
