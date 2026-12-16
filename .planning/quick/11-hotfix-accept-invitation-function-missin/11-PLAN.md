---
phase: 11-hotfix-accept-invitation-function-missin
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/supabase/schemas/07-invitations.sql
  - apps/web/supabase/migrations/20221215192558_schema.sql
  - apps/web/supabase/migrations/TIMESTAMP_fix_accept_invitation_security_definer.sql
autonomous: true
requirements: [HOTFIX-01]

must_haves:
  truths:
    - "accept_invitation function runs with SECURITY DEFINER so it can insert into accounts_memberships regardless of RLS"
    - "Schema file, initial migration, and new migration all consistently define the function with SECURITY DEFINER"
  artifacts:
    - path: "apps/web/supabase/schemas/07-invitations.sql"
      provides: "Fixed accept_invitation function definition"
      contains: "security definer"
    - path: "apps/web/supabase/migrations/20221215192558_schema.sql"
      provides: "Fixed accept_invitation in initial migration"
      contains: "security definer"
    - path: "apps/web/supabase/migrations/TIMESTAMP_fix_accept_invitation_security_definer.sql"
      provides: "New migration applying the fix"
      contains: "security definer"
  key_links:
    - from: "accept_invitation function"
      to: "accounts_memberships table"
      via: "INSERT with SECURITY DEFINER bypassing RLS"
      pattern: "security definer"
---

<objective>
Fix the accept_invitation Postgres function to include SECURITY DEFINER so membership inserts
succeed when invitations are accepted. The fix has already been applied manually to all remote
environments; this locks it into the codebase via schema file updates and a new migration.

Purpose: Without SECURITY DEFINER, the function runs as the calling user (SECURITY INVOKER),
whose RLS policies on accounts_memberships block the INSERT. The invite gets consumed but no
membership is created, leaving invited users unable to access the team.

Output: Updated schema file, updated initial migration, and a new migration file.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@apps/web/supabase/schemas/07-invitations.sql
@apps/web/supabase/migrations/20221215192558_schema.sql
</context>

<tasks>

<task type="auto">
  <name>Task 1: Add SECURITY DEFINER to accept_invitation in schema and initial migration</name>
  <files>apps/web/supabase/schemas/07-invitations.sql, apps/web/supabase/migrations/20221215192558_schema.sql</files>
  <action>
In apps/web/supabase/schemas/07-invitations.sql, modify the accept_invitation function definition
(around lines 162-165). Change:

```sql
or replace function accept_invitation (token text, user_id uuid) returns uuid
set
  search_path = '' as $
```

To:

```sql
or replace function accept_invitation (token text, user_id uuid) returns uuid
security definer
set
  search_path = '' as $
```

Apply the identical change in apps/web/supabase/migrations/20221215192558_schema.sql at line 1327-1329.
Change:

```sql
or replace function accept_invitation (token text, user_id uuid) returns uuid
set
  search_path = '' as $$
```

To:

```sql
or replace function accept_invitation (token text, user_id uuid) returns uuid
security definer
set
  search_path = '' as $$
```

No other changes to these files.
  </action>
  <verify>
    <automated>grep -A2 "function accept_invitation" apps/web/supabase/schemas/07-invitations.sql | grep -q "security definer" && grep -A2 "function accept_invitation" apps/web/supabase/migrations/20221215192558_schema.sql | grep -q "security definer" && echo "PASS" || echo "FAIL"</automated>
  </verify>
  <done>Both files contain "security definer" in the accept_invitation function definition</done>
</task>

<task type="auto">
  <name>Task 2: Create new migration file with the fixed function</name>
  <files>apps/web/supabase/migrations/TIMESTAMP_fix_accept_invitation_security_definer.sql</files>
  <action>
Ask the user to run: `pnpm --filter web supabase migration new fix_accept_invitation_security_definer`

If the user prefers Claude to create the file directly, create a new migration file in
apps/web/supabase/migrations/ with a timestamp prefix matching the pattern of existing migrations
(YYYYMMDDHHMMSS format, using the current timestamp). Name it:
`{timestamp}_fix_accept_invitation_security_definer.sql`

Populate the migration file with the full CREATE OR REPLACE of the fixed function:

```sql
-- Fix: Add SECURITY DEFINER to accept_invitation function.
-- Without it, the function runs as SECURITY INVOKER and the INSERT into
-- accounts_memberships is blocked by RLS, causing invitations to be consumed
-- without creating a membership row.
create or replace function accept_invitation (token text, user_id uuid) returns uuid
security definer
set
  search_path = '' as $$
declare
    target_account_id uuid;
    target_role varchar(50);
begin
    select
        account_id,
        role into target_account_id,
        target_role
    from
        public.invitations
    where
        invite_token = token
        and expires_at > now();

    if not found then
        raise exception 'Invalid or expired invitation token';
    end if;

    insert into public.accounts_memberships(
        user_id,
        account_id,
        account_role)
    values (
        accept_invitation.user_id,
        target_account_id,
        target_role);

    delete from public.invitations
    where invite_token = token;

    return target_account_id;
end;
$$ language plpgsql;

grant execute on function accept_invitation (text, uuid) to service_role;
```

NOTE: Do NOT run `pnpm supabase:web:reset` or any destructive database commands. The fix is
already applied on all remote environments. This migration just ensures the codebase matches.
  </action>
  <verify>
    <automated>ls apps/web/supabase/migrations/*fix_accept_invitation_security_definer.sql 2>/dev/null | head -1 | xargs grep -q "security definer" && echo "PASS" || echo "FAIL"</automated>
  </verify>
  <done>New migration file exists with the complete fixed function including SECURITY DEFINER</done>
</task>

</tasks>

<verification>
1. `grep -c "security definer" apps/web/supabase/schemas/07-invitations.sql` returns at least 1
2. `grep -c "security definer" apps/web/supabase/migrations/20221215192558_schema.sql` returns at least 1
3. A migration file matching `*fix_accept_invitation_security_definer.sql` exists and contains `security definer`
4. No TypeScript type changes needed (function signature unchanged)
</verification>

<success_criteria>
- accept_invitation function in 07-invitations.sql includes SECURITY DEFINER
- accept_invitation function in initial migration includes SECURITY DEFINER
- New migration file created with the complete fixed function
- No other files modified
</success_criteria>

<output>
After completion, create `.planning/quick/11-hotfix-accept-invitation-function-missin/11-01-SUMMARY.md`
</output>
