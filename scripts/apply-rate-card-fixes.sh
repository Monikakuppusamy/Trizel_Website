#!/bin/bash

# =====================================================
# RATE CARD FORM FIXES SCRIPT
# Fixes charge code auto-population and database errors
# =====================================================

echo "🔧 Applying Rate Card Form Fixes..."

# Backup the original file
FORM_FILE="apps/web/app/home/[account]/rate-cards/_components/rate-card-creation-form.tsx"
ACTIONS_FILE="apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts"

if [ -f "$FORM_FILE" ]; then
    cp "$FORM_FILE" "$FORM_FILE.backup.$(date +%Y%m%d_%H%M%S)"
    echo "✅ Backed up form file"
else
    echo "❌ Form file not found: $FORM_FILE"
    exit 1
fi

if [ -f "$ACTIONS_FILE" ]; then
    cp "$ACTIONS_FILE" "$ACTIONS_FILE.backup.$(date +%Y%m%d_%H%M%S)"
    echo "✅ Backed up actions file"
else
    echo "❌ Actions file not found: $ACTIONS_FILE"
    exit 1
fi

echo ""
echo "📝 Manual fixes required:"
echo ""
echo "1. Fix the charge code dropdown selection (around line 685 in form file):"
echo "   Replace the onValueChange handler with auto-population logic"
echo ""
echo "2. Fix the updateRateCard function (around line 340 in actions file):"
echo "   Replace the .in() query to properly handle lane pair IDs"
echo ""
echo "3. Add read-only state to charge name when auto-populated"
echo ""
echo "4. Add clear button for charge code selection"
echo ""

# Check for the specific error pattern
echo "🔍 Checking for the database error pattern..."
if grep -n "\.in('lane_pair_id'," "$ACTIONS_FILE"; then
    echo "❌ Found problematic .in() query that needs fixing"
else
    echo "✅ No obvious database query issues found"
fi

echo ""
echo "📋 Summary of fixes needed:"
echo "1. Charge name auto-population: Update onValueChange in charge code dropdown"
echo "2. Database error: Fix the .in() query in updateRateCard function"
echo "3. UX improvements: Add read-only states and clear button"
echo ""
echo "Refer to the artifacts above for the exact code changes needed."
