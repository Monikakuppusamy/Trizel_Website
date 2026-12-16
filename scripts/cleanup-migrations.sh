#!/bin/bash

# Script to move consolidated migrations to backup directory

MIGRATIONS_DIR="/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/supabase/migrations"
BACKUP_DIR="/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/supabase/migrations_backup"

# Create backup directory if it doesn't exist
mkdir -p "$BACKUP_DIR"

# Function to move files
move_files() {
    local pattern=$1
    local description=$2
    
    echo "Moving $description files..."
    
    # Create subdirectory for this group
    mkdir -p "$BACKUP_DIR/$description"
    
    # Move files matching pattern
    for file in $MIGRATIONS_DIR/$pattern*.sql; do
        if [ -f "$file" ]; then
            filename=$(basename "$file")
            # Skip consolidated files
            if [[ ! "$filename" =~ consolidated ]]; then
                mv "$file" "$BACKUP_DIR/$description/"
                echo "  Moved: $filename"
            fi
        fi
    done
}

echo "Starting migration cleanup..."
echo "Backup directory: $BACKUP_DIR"
echo ""

# Move July 15 files (Rate Card Submission fixes)
move_files "20250715" "july15_rate_card_submission"

# Move July 11 files (Notification System)
move_files "20250711" "july11_notification_system"

# Move July 14 files (LSP Account Management)
move_files "20250714" "july14_lsp_account"

# Move June 29 files (Invoice Approval)
move_files "20250629" "june29_invoice_approval"

echo ""
echo "Cleanup complete!"
echo "Original files moved to: $BACKUP_DIR"
echo ""
echo "Remaining migrations:"
ls -la "$MIGRATIONS_DIR"/*.sql | wc -l
echo ""
echo "Consolidated migrations:"
ls -la "$MIGRATIONS_DIR"/*consolidated*.sql