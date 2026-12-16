#!/bin/bash

# =====================================================
# FIX CHARGE CODES DROPDOWN ISSUE
# Run this script to diagnose and fix the charge codes dropdown
# =====================================================

echo "🔧 Fixing charge codes dropdown issue..."

# Check if we're in the right directory
if [ ! -f "package.json" ]; then
    echo "❌ Please run this script from the project root directory"
    exit 1
fi

echo "📋 Step 1: Checking charge codes table..."

# Create the charge codes loading SQL file
cat > temp_charge_codes.sql << 'EOF'
-- Check if charge_codes table exists
SELECT COUNT(*) as table_exists 
FROM information_schema.tables 
WHERE table_schema = 'public' 
AND table_name = 'charge_codes';

-- Check how many charge codes exist
SELECT COUNT(*) as charge_code_count 
FROM public.charge_codes;

-- Show sample data
SELECT charge_code, charge_name, segment 
FROM public.charge_codes 
ORDER BY charge_code 
LIMIT 10;
EOF

echo "📊 Running database check..."
npx supabase db query --file temp_charge_codes.sql

echo ""
echo "🌱 Step 2: Loading essential charge codes..."

# Create charge codes insertion SQL
cat > load_charge_codes.sql << 'EOF'
-- Create charge_codes table if it doesn't exist
CREATE TABLE IF NOT EXISTS public.charge_codes (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    charge_code INTEGER NOT NULL UNIQUE,
    charge_name VARCHAR(255) NOT NULL,
    charge_display_name VARCHAR(300),
    description TEXT,
    unit_of_measurement VARCHAR(10),
    segment VARCHAR(10),
    category VARCHAR(100),
    sub_category VARCHAR(200),
    is_active BOOLEAN DEFAULT true,
    sort_order INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Insert essential charge codes (avoid conflicts)
INSERT INTO public.charge_codes (
    charge_code, charge_name, charge_display_name, segment, category, is_active
) VALUES
(1001, 'Cargo Rehandling', '1001 - Cargo Rehandling', 'ORG', 'Handling and Storage', true),
(1027, 'Documentation Fee', '1027 - Documentation Fee', 'ORG', 'Documentation', true),
(2001, 'Basic Ocean Freight', '2001 - Basic Ocean Freight', 'PTP', 'Ocean Freight', true),
(2008, 'Bunker Adjustment Factor', '2008 - Bunker Adjustment Factor', 'PTP', 'Ocean Freight', true),
(2024, 'Origin Terminal Handling Charge', '2024 - Origin Terminal Handling Charge', 'PTP', 'Terminal', true),
(3001, 'Inland FTL - Import', '3001 - Inland FTL - Import', 'DEST', 'Inland Transport', true),
(3015, 'Destination CFS Handling Fee', '3015 - Destination CFS Handling Fee', 'DEST', 'Handling and Storage', true),
(4001, 'Management Fee', '4001 - Management Fee', 'MGMT', 'Management', true)
ON CONFLICT (charge_code) DO NOTHING;

-- Verify insertion
SELECT 
    segment,
    COUNT(*) as count
FROM public.charge_codes 
GROUP BY segment 
ORDER BY segment;
EOF

echo "💾 Loading charge codes into database..."
npx supabase db query --file load_charge_codes.sql

echo ""
echo "🧪 Step 3: Testing the API endpoint..."

# Test the charge codes API
if command -v curl &> /dev/null; then
    echo "Testing charge codes API..."
    curl -s "http://localhost:3000/api/rate-cards/charge-codes" || echo "API test failed - make sure server is running"
fi

echo ""
echo "📱 Step 4: Restarting development server..."

# Kill any existing next dev processes
pkill -f "next dev" 2>/dev/null || true

echo "Please restart your development server with: npm run dev"

echo ""
echo "✅ Charge codes fix complete!"
echo ""
echo "🔍 Verification steps:"
echo "   1. Restart your dev server: npm run dev"
echo "   2. Go to rate cards form"
echo "   3. Check charge codes dropdown in step 3"
echo "   4. You should see charge codes like:"
echo "      - 1001 - Cargo Rehandling (ORG)"
echo "      - 2001 - Basic Ocean Freight (PTP)"
echo "      - 3001 - Inland FTL - Import (DEST)"
echo "      - 4001 - Management Fee (MGMT)"
echo ""

# Cleanup
rm -f temp_charge_codes.sql load_charge_codes.sql

echo "🎯 If the dropdown is still not working:"
echo "   1. Check browser console for errors"
echo "   2. Verify Supabase connection"
echo "   3. Check RLS policies on charge_codes table"
echo "   4. Run: npx supabase db reset (if needed)"
