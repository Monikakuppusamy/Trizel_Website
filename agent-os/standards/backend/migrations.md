## Database migration best practices

### Critical Migration Rules for Supabase

**⚠️ NEVER run these commands:**
- `pnpm supabase:web:reset` - Destroys all data
- `pnpm --filter web supabase db reset` - Destroys all data
- These commands should ONLY be used during initial project setup

**✅ Correct Migration Workflow:**

1. **Create Migration File**
   - Ask user to run: `pnpm --filter web supabase migration new <descriptive_name>`
   - Example: `pnpm --filter web supabase migration new invoice_validation_schema`
   - User creates the timestamped migration file manually
   - File appears in `/apps/web/supabase/migrations/[timestamp]_<descriptive_name>.sql`

2. **Write Migration SQL**
   - Write the SQL content into the newly created migration file
   - Include both schema changes and necessary data migrations
   - Use schema files in `/apps/web/supabase/schemas/` as reference only

3. **Apply Migration**
   - Ask user to run: `pnpm --filter web supabase db push`
   - This applies pending migrations to the local database
   - Never run migrations directly from the terminal

4. **Generate TypeScript Types**
   - Ask user to run: `pnpm supabase:web:typegen`
   - This updates `/apps/web/supabase/database.types.ts`
   - Always regenerate types after schema changes

### General Best Practices

- **Reversible Migrations**: Always implement rollback/down methods to enable safe migration reversals
- **Small, Focused Changes**: Keep each migration focused on a single logical change for clarity and easier troubleshooting
- **Zero-Downtime Deployments**: Consider deployment order and backwards compatibility for high-availability systems
- **Separate Schema and Data**: Keep schema changes separate from data migrations for better rollback safety
- **Index Management**: Create indexes on large tables carefully, using concurrent options when available to avoid locks
- **Naming Conventions**: Use clear, descriptive names that indicate what the migration does
- **Version Control**: Always commit migrations to version control and never modify existing migrations after deployment
- **Test Data**: Never add test data in migration files - use seed files instead (`/apps/web/supabase/seed.sql`)
