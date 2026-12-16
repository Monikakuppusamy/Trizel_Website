# Makerkit MCP Tools Usage Standards

This document defines the standard usage patterns for Makerkit MCP (Model Context Protocol) tools in this project. These tools provide comprehensive codebase intelligence and MUST be used before writing code to ensure consistency and prevent duplication.

## Why Use MCP Tools?

The Makerkit MCP provides:
- **Database Intelligence**: 200+ existing database functions, 23 enum types, 30+ schema files
- **UI Component Library**: 70+ pre-built @kit/ui components
- **Development Scripts**: Healthcheck scripts, build tools, testing utilities
- **PRD Management**: Product requirements document tools

Using these tools prevents:
- Duplicating existing database functions
- Creating redundant enum types
- Missing available UI components
- Inconsistent patterns and naming

---

## Tool Categories

### 1. Database Schema Tools

| Tool | Description | When to Use |
|------|-------------|-------------|
| `mcp__makerkit__get_database_summary` | Complete schema overview | Before ANY database work |
| `mcp__makerkit__get_schema_files` | List all schema files | Understanding schema organization |
| `mcp__makerkit__get_schema_content` | Read specific schema file | Detailed schema analysis |
| `mcp__makerkit__get_schemas_by_topic` | Find schemas by topic | Looking for related tables |
| `mcp__makerkit__get_schema_by_section` | Get schema section | Direct access to schema parts |
| `mcp__makerkit__get_database_tables` | List all tables | Quick table reference |
| `mcp__makerkit__get_table_info` | Detailed table structure | Before modifying tables |

### 2. Database Function Tools

| Tool | Description | When to Use |
|------|-------------|-------------|
| `mcp__makerkit__get_database_functions` | List all 200+ functions | Understanding available functions |
| `mcp__makerkit__get_function_details` | Function implementation details | Before using/modifying a function |
| `mcp__makerkit__search_database_functions` | Search functions by keyword | Finding existing functionality |

### 3. Enum Tools

| Tool | Description | When to Use |
|------|-------------|-------------|
| `mcp__makerkit__get_all_enums` | List all 23 enum types | Before creating new enums |
| `mcp__makerkit__get_enum_info` | Get specific enum values | Using enum in code |

### 4. Migration Tools

| Tool | Description | When to Use |
|------|-------------|-------------|
| `mcp__makerkit__get_migrations` | List migration files | Reviewing migration history |
| `mcp__makerkit__get_migration_content` | Read migration SQL | Understanding past changes |
| `mcp__makerkit__create_migration` | Create new migration | Adding schema changes |
| `mcp__makerkit__diff_migrations` | Compare schema vs migrations | Verifying consistency |

### 5. UI Component Tools

| Tool | Description | When to Use |
|------|-------------|-------------|
| `mcp__makerkit__get_components` | List all 70+ components | Before creating UI |
| `mcp__makerkit__get_component_content` | View component source | Understanding implementation |
| `mcp__makerkit__components_search` | Search by keyword | Finding relevant components |
| `mcp__makerkit__get_component_props` | Get component API | Using components correctly |

### 6. Development Scripts

| Tool | Description | When to Use |
|------|-------------|-------------|
| `mcp__makerkit__get_scripts` | List all pnpm scripts | Finding available commands |
| `mcp__makerkit__get_script_details` | Script usage details | Understanding script purpose |
| `mcp__makerkit__get_healthcheck_scripts` | Critical scripts list | After writing code |

### 7. Supabase Tools

| Tool | Description | When to Use |
|------|-------------|-------------|
| `mcp__supabase__list_tables` | List database tables | Quick table reference |
| `mcp__supabase__execute_sql` | Run SQL queries | Testing queries |
| `mcp__supabase__apply_migration` | Apply migration | Deploying changes |
| `mcp__supabase__get_advisors` | Security/performance checks | After database changes |
| `mcp__supabase__search_docs` | Search Supabase docs | Finding documentation |

---

## Standard Workflows

### Before Database Work

```
1. mcp__makerkit__get_database_summary
   → Understand full schema

2. mcp__makerkit__get_schemas_by_topic("your_topic")
   → Find related schemas

3. mcp__makerkit__search_database_functions("your_keyword")
   → Check if function already exists

4. mcp__makerkit__get_all_enums
   → Check available enum types

5. mcp__makerkit__get_table_info("table_name")
   → Get table details if modifying
```

### Before UI Development

```
1. mcp__makerkit__get_components
   → See all available components

2. mcp__makerkit__components_search("your_need")
   → Find relevant components

3. mcp__makerkit__get_component_props("component_name")
   → Understand component API

4. mcp__makerkit__get_component_content("component_name")
   → See implementation if needed
```

### After Writing Code

```
1. mcp__makerkit__get_healthcheck_scripts
   → Get list of scripts to run

2. Run: pnpm typecheck
   → Verify TypeScript types

3. Run: pnpm lint
   → Check code quality

4. Run: pnpm test
   → Run test suite

5. mcp__supabase__get_advisors(type: "security")
   → Check for security issues

6. mcp__supabase__get_advisors(type: "performance")
   → Check for performance issues
```

---

## Key Patterns to Follow

### 1. Always Check Before Creating

Before creating a new:
- **Database function**: Use `search_database_functions` to verify it doesn't exist
- **Enum type**: Use `get_all_enums` to check available types
- **UI component**: Use `components_search` to find existing solutions

### 2. Use Existing Functions

The database has 200+ functions. Common ones include:
- `has_permission` - Check user permissions
- `has_role_on_account` - Verify account access
- `is_account_owner` - Check ownership
- `is_super_admin` - Admin verification
- `has_active_subscription` - Subscription status

### 3. Use @kit/ui Components

Available components include:
- `Button`, `Card`, `Dialog`, `Form`, `Input`
- `DataTable`, `EnhancedDataTable`
- `If` (conditional rendering)
- `Trans` (internationalization)
- `FileUploader`, `ImageUploader`
- `Sidebar`, `Page`, `PageBody`

### 4. Run Healthchecks

After every code change:
```bash
pnpm typecheck
pnpm lint
pnpm test
```

---

## Integration with Agents

These MCP tools are integrated into the following agents:

| Agent | Primary MCP Tools Used |
|-------|----------------------|
| `postgres-expert` | Database, schema, function, enum, migration tools |
| `code-quality-reviewer` | Healthcheck, component, function, advisor tools |
| `implementer` | All database, component, and healthcheck tools |
| `fullstack-makerkit-expert` | Complete MCP toolkit access |

---

## Quick Reference Card

```
# Database
mcp__makerkit__get_database_summary          # Full overview
mcp__makerkit__search_database_functions     # Find functions
mcp__makerkit__get_all_enums                 # List enums
mcp__makerkit__get_table_info               # Table details

# UI
mcp__makerkit__get_components               # List components
mcp__makerkit__components_search            # Search components
mcp__makerkit__get_component_props          # Component API

# Quality
mcp__makerkit__get_healthcheck_scripts      # Scripts to run
mcp__supabase__get_advisors                 # Security/perf checks
```
