#!/bin/bash

# InAudit Database Setup Script
# Run this script to set up the InAudit database schema

echo "🚀 Setting up InAudit database schema..."

# Check if we're in the correct directory
if [ ! -f "package.json" ]; then
    echo "❌ Error: Please run this script from the root directory of your project"
    exit 1
fi

# Stop Supabase if running
echo "📋 Stopping Supabase..."
pnpm supabase:web:stop

# Reset the database with all migrations (including new InAudit ones)
echo "📋 Applying all migrations including InAudit schema..."
pnpm supabase:web:reset

# Generate TypeScript types
echo "📋 Generating TypeScript types..."
pnpm supabase:web:typegen

# Start Supabase
echo "📋 Starting Supabase..."
pnpm supabase:web:start

echo "✅ InAudit database setup complete!"
echo ""
echo "🔗 Your InAudit database includes:"
echo "  • Multi-tenant team account architecture"
echo "  • Invoice processing tables with RLS security" 
echo "  • Rate card management"
echo "  • RBAC with 5 roles: owner, invoice_admin, invoice_approver, invoice_processor, invoice_viewer"
echo "  • Email ingestion settings"
echo "  • Audit trail functionality"
echo "  • Helper functions for invoice workflows"
echo ""
echo "📧 Email ingestion addresses will be in format:"
echo "  invoices+{team-slug}@trizel.ai"
echo ""
echo "🎯 Next steps:"
echo "  1. Visit http://localhost:3000 to see your app"
echo "  2. Create a team account for freight management"
echo "  3. Start building your invoice dashboard"
echo ""
echo "🔥 Ready to build your InAudit dashboard!"
