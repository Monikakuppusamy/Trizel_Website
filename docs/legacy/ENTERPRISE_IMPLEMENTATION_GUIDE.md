# Enterprise Implementation Guide

This document provides a comprehensive checklist and guidance for deploying Trizel to enterprise clients. It covers security, infrastructure, compliance, and operational requirements.

---

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [Infrastructure Options](#infrastructure-options)
3. [Pre-Deployment Checklist](#pre-deployment-checklist)
4. [Security Hardening](#security-hardening)
5. [Infrastructure Setup](#infrastructure-setup)
6. [Compliance & Data Protection](#compliance--data-protection)
7. [Authentication & Authorization](#authentication--authorization)
8. [Multi-Tenant Isolation](#multi-tenant-isolation)
9. [Monitoring & Observability](#monitoring--observability)
10. [Disaster Recovery](#disaster-recovery)
11. [Client Onboarding](#client-onboarding)
12. [Operational Runbooks](#operational-runbooks)
13. [Support & SLA](#support--sla)

---

## Executive Summary

Trizel is an enterprise-grade logistics marketplace platform built with:
- **Next.js 15** with App Router and React 19
- **Supabase** (PostgreSQL 17) for database, auth, and storage
- **TypeScript** with strict configuration
- **Row-Level Security (RLS)** for data isolation

### Enterprise Readiness Status

| Capability | Status | Notes |
|------------|--------|-------|
| Multi-Tenancy | ✅ Complete | Personal + team accounts with full isolation |
| RBAC | ✅ Complete | System + custom roles with permission matrix |
| RLS Security | ✅ Complete | All tables and views protected |
| Audit Logging | ✅ Complete | 6 audit tables with comprehensive tracking |
| MFA Support | ✅ Complete | TOTP enrollment and verification (AAL2) |
| Billing/Metering | ✅ Complete | Stripe integration, usage tracking |
| Invoice Processing | ✅ 95% | AI extraction, validation, approval workflows |

---

## Infrastructure Options

Enterprise clients often have specific infrastructure requirements. This section covers three deployment scenarios with cost and migration considerations.

### Deployment Scenarios Overview

| Scenario | App Hosting | Database | Monthly Cost | Migration Effort |
|----------|-------------|----------|--------------|------------------|
| **Option 1** (Current) | Vercel | Supabase Cloud | $100-150 | N/A |
| **Option 2** | AWS (ECS/EKS) | Supabase Cloud | $200-500 | 2-3 weeks |
| **Option 3** | AWS (ECS/EKS) | Supabase on AWS Marketplace | $400-800 | 2-3 weeks |
| **Option 4** | AWS (Full) | AWS RDS | $350-800 | 3-6 months |

---

### Option 1: Vercel + Supabase Cloud (Current Setup)

**Best for:** Teams wanting minimal DevOps, rapid iteration, preview deployments.

| Component | Service | Monthly Cost |
|-----------|---------|--------------|
| App Hosting | Vercel Pro | $20/seat |
| Database | Supabase Pro | $25 |
| Bandwidth | Vercel (100GB included) | $0-40 |
| Functions | Vercel (included) | $0 |
| **Total (small team)** | | **~$100-150/mo** |

**Pros:**
- Zero DevOps overhead
- Automatic scaling
- Preview deployments for every PR
- Edge functions built-in
- Excellent DX (Developer Experience)

**Cons:**
- Function timeout: 10s (Pro), 60s (Enterprise)
- Cold starts on serverless functions
- Less control over infrastructure
- Some enterprises require AWS/GCP/Azure

---

### Option 2: AWS + Supabase Cloud

**Best for:** Enterprises requiring AWS for compliance, need longer function timeouts, or want to use AWS credits.

| Component | AWS Service | Monthly Cost |
|-----------|-------------|--------------|
| App Hosting | ECS Fargate or EKS | $100-300 |
| Load Balancer | ALB | $20-50 |
| CDN | CloudFront | $20-50 |
| SSL | ACM | Free |
| CI/CD | CodePipeline/GitHub Actions | $0-20 |
| Monitoring | CloudWatch | $10-30 |
| Database | Supabase Cloud | $25-599 |
| **Total** | | **~$200-500/mo** |

**Architecture:**

```
┌─────────────────────────────────────────────────────────────┐
│                        AWS Account                           │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐     │
│  │ CloudFront  │───▶│     ALB     │───▶│ ECS Fargate │     │
│  │    (CDN)    │    │             │    │  (Next.js)  │     │
│  └─────────────┘    └─────────────┘    └──────┬──────┘     │
│                                                │            │
│                                        HTTPS   │            │
└────────────────────────────────────────────────┼────────────┘
                                                 │
                                                 ▼
                                    ┌─────────────────────────┐
                                    │   Supabase Cloud        │
                                    │  ┌───────────────────┐  │
                                    │  │  PostgreSQL 17    │  │
                                    │  │  Auth (GoTrue)    │  │
                                    │  │  Storage (S3)     │  │
                                    │  │  Realtime         │  │
                                    │  └───────────────────┘  │
                                    └─────────────────────────┘
```

**Migration Effort: 2-3 weeks**

1. Dockerize Next.js app (1-2 days)
2. Set up ECS/EKS cluster (2-3 days)
3. Configure ALB + CloudFront (1-2 days)
4. Set up CI/CD pipeline (2-3 days)
5. Configure environment variables (1 day)
6. Testing and DNS cutover (3-5 days)

**No code changes required** - same Supabase client, just infrastructure.

**Pros:**
- No function timeout limits
- Full control over compute resources
- Can use reserved instances (40% savings)
- Satisfies "must be on AWS" requirements
- Can add VPC peering with other AWS services

**Cons:**
- DevOps overhead (patching, scaling, monitoring)
- More complex CI/CD setup
- No automatic preview deployments
- Need to manage SSL, caching, health checks

---

### Option 3: AWS + Supabase on AWS Marketplace

**Best for:** Enterprises requiring data to stay in their AWS account, maximum compliance.

| Component | Service | Monthly Cost |
|-----------|---------|--------------|
| App Hosting | ECS Fargate | $100-300 |
| Load Balancer | ALB | $20-50 |
| CDN | CloudFront | $20-50 |
| Supabase (AWS MP) | Small-Large instance | $150-600 |
| AWS Infrastructure | EC2, RDS, S3 for Supabase | $100-300 |
| **Total** | | **~$400-800/mo** |

**Supabase AWS Marketplace Pricing:**

| Instance | vCPU | RAM | Storage | ~Monthly Cost |
|----------|------|-----|---------|---------------|
| Micro | 2 | 1GB | 8GB | ~$50 |
| Small | 2 | 2GB | 50GB | ~$150 |
| Medium | 2 | 4GB | 100GB | ~$300 |
| Large | 4 | 8GB | 200GB | ~$600 |
| XL | 8 | 16GB | 500GB | ~$1,200 |
| 2XL | 16 | 32GB | 1TB | ~$2,400 |

**Benefits:**
- Data stays in client's AWS account
- Use AWS credits (startup credits, enterprise agreements)
- Full Supabase features (Auth, Storage, Realtime, Edge Functions)
- SOC 2, HIPAA eligible
- VPC integration with other AWS services

**Migration Effort: 2-3 weeks** (same as Option 2, plus Supabase setup)

---

### Option 4: Full AWS (No Supabase)

**Best for:** Enterprises with strict "no third-party database" policies, existing AWS infrastructure teams.

| Component | AWS Service | Monthly Cost |
|-----------|-------------|--------------|
| App Hosting | ECS Fargate | $100-300 |
| Database | RDS PostgreSQL | $70-200 |
| Auth | Cognito | $50-100 |
| Storage | S3 | $20-50 |
| Load Balancer | ALB | $20-50 |
| CDN | CloudFront | $20-50 |
| API Gateway | (if needed) | $30-50 |
| Realtime | AppSync/WebSocket | $20-50 |
| **Total** | | **~$350-800/mo** |

**What You'd Lose (and Need to Rebuild):**

| Supabase Feature | AWS Equivalent | Migration Effort |
|------------------|----------------|------------------|
| Auth (GoTrue) | Cognito or Auth0 | **HIGH** - rewrite auth flows |
| Realtime | AppSync or custom WebSocket | **HIGH** - rewrite subscriptions |
| Storage API | S3 + custom API | **MEDIUM** - update storage calls |
| Edge Functions | Lambda@Edge | **MEDIUM** - rewrite functions |
| Auto-generated API | API Gateway + Lambda | **HIGH** - build REST layer |
| RLS Policies | ✅ Works (PostgreSQL native) | **LOW** - direct transfer |
| Dashboard | Custom admin or pgAdmin | N/A |

**Migration Effort: 3-6 months**

| Phase | Duration | Tasks |
|-------|----------|-------|
| Database Migration | 1-2 weeks | Export schema, migrate RLS, set up RDS |
| Auth Rewrite | 4-6 weeks | Replace Supabase Auth with Cognito, update all flows |
| Storage Migration | 2-3 weeks | Move files to S3, update APIs |
| API Layer | 4-6 weeks | Build REST/GraphQL API, replace Supabase client |
| Realtime | 2-4 weeks | Set up WebSocket infrastructure |
| Testing & QA | 2-4 weeks | End-to-end testing, performance tuning |

**Only recommended if:**
- Client has strict "no third-party SaaS database" policy
- You have 3-6 months and dedicated DevOps resources
- Client has existing AWS infrastructure team

---

### Decision Matrix

| Client Requirement | Recommended Option |
|-------------------|-------------------|
| "We want simplicity" | **Option 1**: Vercel + Supabase Cloud |
| "We need AWS for compliance" | **Option 2**: AWS + Supabase Cloud |
| "Data must stay in our AWS account" | **Option 3**: Supabase on AWS Marketplace |
| "No external database allowed" | **Option 4**: Full AWS (warn about timeline) |
| "We have AWS credits to use" | **Option 2 or 3** |
| "We need >60s function timeouts" | **Option 2, 3, or 4** |
| "We need HIPAA compliance" | **Option 3**: Supabase AWS MP (sign BAA) |

---

### Cost Comparison Summary

| Setup | Monthly Cost | DevOps Effort | Migration Time | Code Changes |
|-------|--------------|---------------|----------------|--------------|
| Vercel + Supabase | $100-150 | Minimal | N/A | None |
| AWS + Supabase Cloud | $200-500 | Medium | 2-3 weeks | None |
| AWS + Supabase AWS MP | $400-800 | Medium | 2-3 weeks | None |
| Full AWS | $350-800 | High | 3-6 months | Significant |

**Note:** AWS costs can be reduced 30-40% with Reserved Instances or Savings Plans for predictable workloads.

---

## Pre-Deployment Checklist

### Phase 1: Security (Week 1-2)

- [ ] **Apply security migrations** (already created)
  ```bash
  # Apply to production
  pnpm --filter web supabase db push
  ```

- [ ] **Verify security advisor** shows no critical issues
  ```bash
  pnpm --filter web supabase inspect db lint
  ```

- [ ] **Enable MFA enforcement** for enterprise accounts
- [ ] **Configure secrets management** (Supabase Vault or external)
- [ ] **Set up IP allowlisting** for database access
- [ ] **Enable SSL enforcement** for all connections

### Phase 2: Infrastructure (Week 2-3)

- [ ] **Provision dedicated Supabase instance** (if required)
- [ ] **Configure Vercel Enterprise** with SLA guarantees
- [ ] **Set up CDN and edge caching**
- [ ] **Configure connection pooling** (PgBouncer)
- [ ] **Set up staging environment** matching production

### Phase 3: Monitoring (Week 3-4)

- [ ] **Deploy error tracking** (Sentry, Datadog)
- [ ] **Configure performance monitoring** (APM)
- [ ] **Set up alerting** (PagerDuty/OpsGenie)
- [ ] **Enable audit log review** dashboard

### Phase 4: Compliance (Week 4-5)

- [ ] **Document data flows** for compliance
- [ ] **Enable cookie consent** (GDPR)
- [ ] **Configure data retention policies**
- [ ] **Set up backup verification** schedule

### Phase 5: Client Onboarding (Week 5-6)

- [ ] **SSO integration** (if required)
- [ ] **Data migration** from legacy systems
- [ ] **Training sessions** for client admins
- [ ] **Go-live support** plan

---

## Security Hardening

### Database Security

#### Row-Level Security (RLS)

All tables have RLS enabled with appropriate policies:

```sql
-- Pattern: Account-scoped access
CREATE POLICY "table_read" ON public.table_name
  FOR SELECT TO authenticated
  USING (
    account_id = auth.uid() OR
    public.has_role_on_account(account_id)
  );

-- Pattern: Permission-based access
CREATE POLICY "table_manage" ON public.table_name
  FOR ALL TO authenticated
  USING (
    public.has_permission(auth.uid(), account_id, 'permission.name'::app_permissions)
  );
```

#### Security Helper Functions

Available helper functions (DO NOT recreate):

| Function | Purpose |
|----------|---------|
| `has_role_on_account(account_id, role?)` | Check team membership |
| `has_permission(user_id, account_id, permission)` | Check specific permission |
| `is_account_owner(account_id)` | Verify ownership |
| `is_super_admin()` | Super admin check (requires MFA) |
| `is_team_member(account_id, user_id)` | Direct membership check |

#### View Security

All views use `security_invoker = true` to respect RLS:

```sql
ALTER VIEW public.view_name SET (security_invoker = true);
```

### Secrets Management

#### Environment Variables

| Variable | Description | Storage |
|----------|-------------|---------|
| `SUPABASE_SERVICE_ROLE_KEY` | Admin access key | Secrets manager |
| `STRIPE_SECRET_KEY` | Billing provider | Secrets manager |
| `GOOGLE_API_KEY` | Gemini AI | Secrets manager |
| `ENCRYPTION_KEY` | Field-level encryption | Secrets manager |

#### Rotation Schedule

- **API keys**: Rotate quarterly
- **Database credentials**: Rotate monthly
- **Service account keys**: Rotate on personnel changes

### Network Security

```
┌─────────────────────────────────────────────────────────────────┐
│                    Enterprise Security Layer                     │
├─────────────────────────────────────────────────────────────────┤
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐  │
│  │   WAF/DDoS      │  │   SSL/TLS 1.3   │  │   IP Allowlist  │  │
│  │   (Vercel)      │  │   Enforcement   │  │   (Database)    │  │
│  └────────┬────────┘  └────────┬────────┘  └────────┬────────┘  │
│           │                    │                    │            │
│  ┌────────▼────────────────────▼────────────────────▼────────┐  │
│  │              Application Layer (Next.js)                   │  │
│  │  • Server Actions with auth validation                    │  │
│  │  • Route handlers with schema validation                  │  │
│  │  • CSP headers enforced                                   │  │
│  └────────────────────────────────────────────────────────────┘  │
│                              │                                   │
│  ┌───────────────────────────▼────────────────────────────────┐  │
│  │              Database Layer (Supabase)                      │  │
│  │  • RLS on all tables                                       │  │
│  │  • SSL required                                            │  │
│  │  • Connection pooling (PgBouncer)                          │  │
│  └────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

---

## Infrastructure Setup

### Supabase Configuration

#### Dedicated Instance (Enterprise)

For enterprise clients requiring isolation:

| Feature | Shared | Dedicated |
|---------|--------|-----------|
| Database | Shared | Isolated |
| Compute | Shared | Dedicated |
| SLA | 99.9% | 99.99% |
| Support | Standard | Priority |
| Backup | Daily | Continuous |

#### Connection Limits

```toml
# supabase/config.toml
[db]
major_version = 17

[api]
max_rows = 1000

[auth]
jwt_expiry = 3600  # 1 hour, adjust for enterprise
```

### Vercel Configuration

#### Enterprise Tier Benefits

- SLA guarantees (99.99%)
- Advanced DDoS protection
- Custom domains with SSL
- Priority support
- Extended function duration

#### Environment Configuration

```bash
# Production environment variables
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...  # Server-only
```

### Performance Optimization

#### Database Indexes

Critical indexes for enterprise workloads:

```sql
-- Invoice queries
CREATE INDEX CONCURRENTLY idx_invoices_account_status
  ON invoices(account_id, status) WHERE status != 'deleted';

-- Rate card lookups
CREATE INDEX CONCURRENTLY idx_rate_cards_account_active
  ON rate_cards(account_id, is_active) WHERE is_active = true;

-- Audit log queries
CREATE INDEX CONCURRENTLY idx_audit_logs_account_created
  ON audit_logs(account_id, created_at DESC);
```

#### Caching Strategy

| Layer | Technology | TTL |
|-------|------------|-----|
| Edge | Vercel Edge Cache | 60s (static), 0s (dynamic) |
| API | React Query | 5 min (stale-while-revalidate) |
| Database | PostgreSQL | Query plan cache |

---

## Compliance & Data Protection

### SOC 2 Type II Preparation

#### Required Controls

1. **Access Control**
   - [ ] MFA enforcement for all users
   - [ ] Role-based access control documented
   - [ ] Access review process (quarterly)
   - [ ] Privileged access monitoring

2. **Data Protection**
   - [ ] Encryption at rest (Supabase default)
   - [ ] Encryption in transit (TLS 1.3)
   - [ ] Field-level encryption for PII
   - [ ] Data classification policy

3. **Audit Logging**
   - [ ] All data access logged
   - [ ] Log retention (1 year minimum)
   - [ ] Tamper-proof audit trail
   - [ ] Regular log review

4. **Change Management**
   - [ ] Documented change process
   - [ ] Approval workflows
   - [ ] Rollback procedures
   - [ ] Post-deployment verification

### GDPR Compliance

#### Data Subject Rights

| Right | Implementation |
|-------|----------------|
| Access | Export API endpoint |
| Rectification | Self-service profile editing |
| Erasure | Account deletion workflow |
| Portability | JSON/CSV data export |
| Restriction | Account suspension feature |

#### Cookie Consent

Enable via feature flag:

```typescript
// config/feature-flags.config.ts
enableCookieConsent: true,  // Enable for EU deployment
enableClarity: true,        // Only after consent
```

### Data Residency

#### Supabase Regions

| Region | Location | Use Case |
|--------|----------|----------|
| us-east-1 | Virginia, USA | Americas |
| eu-west-1 | Ireland | EU/GDPR |
| ap-southeast-1 | Singapore | APAC |
| ap-southeast-2 | Sydney | Australia |

---

## Authentication & Authorization

### Authentication Methods

#### Email/Password (Default)

```typescript
// Supabase Auth configuration
[auth]
enable_signup = true  // Set false for invite-only
enable_confirmations = true
double_confirm_changes = true
```

#### SSO/SAML Integration (Enterprise)

For Azure AD, Okta, or other IdPs:

1. Configure SAML in Supabase Dashboard
2. Set up attribute mapping
3. Enable JIT provisioning (optional)
4. Configure SCIM for user sync (optional)

#### MFA Enforcement

```typescript
// Enforce MFA for enterprise accounts
[auth.mfa.totp]
verify_enabled = true
enroll_enabled = true
```

### Authorization Model

#### Role Hierarchy

```
Owner (hierarchy_level: 1)
  └── Admin (hierarchy_level: 2)
        └── Member (hierarchy_level: 3)
              └── Viewer (hierarchy_level: 4)
```

#### Permission Matrix

| Permission | Owner | Admin | Member | Viewer |
|------------|-------|-------|--------|--------|
| invoices.view | ✅ | ✅ | ✅ | ✅ |
| invoices.process | ✅ | ✅ | ✅ | ❌ |
| invoices.approve | ✅ | ✅ | ❌ | ❌ |
| invoices.admin | ✅ | ❌ | ❌ | ❌ |
| rate_cards.view | ✅ | ✅ | ✅ | ✅ |
| rate_cards.manage | ✅ | ✅ | ❌ | ❌ |
| members.manage | ✅ | ✅ | ❌ | ❌ |
| settings.manage | ✅ | ❌ | ❌ | ❌ |

---

## Multi-Tenant Isolation

### Data Isolation

All data tables include `account_id` for tenant isolation:

```sql
CREATE TABLE public.invoices (
  id uuid PRIMARY KEY,
  account_id uuid REFERENCES accounts(id) NOT NULL,
  -- ... other fields
);

-- RLS ensures users only see their account's data
CREATE POLICY "invoices_read" ON public.invoices
  FOR SELECT TO authenticated
  USING (public.has_role_on_account(account_id));
```

### Compute Isolation (Optional)

For enterprises requiring full isolation:

| Isolation Level | Description | Use Case |
|-----------------|-------------|----------|
| Shared | Same infrastructure | Standard |
| Dedicated Database | Separate Supabase project | Regulated industries |
| Dedicated Compute | Separate Vercel project | Maximum isolation |

### Storage Isolation

Files are isolated by account ID in the storage path:

```
storage/
  └── invoices/
      └── {account_id}/
          └── {invoice_id}/
              └── original.pdf
```

---

## Monitoring & Observability

### Application Monitoring

#### Error Tracking (Sentry)

```typescript
// Configure in next.config.js
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.VERCEL_ENV,
  tracesSampleRate: 0.1,  // 10% for production
});
```

#### Performance Monitoring

Key metrics to track:

| Metric | Target | Alert Threshold |
|--------|--------|-----------------|
| Page Load (P95) | < 2s | > 5s |
| API Response (P95) | < 500ms | > 2s |
| Error Rate | < 0.1% | > 1% |
| Database Connections | < 80% | > 90% |

### Infrastructure Monitoring

#### Database Metrics

| Metric | Description | Alert |
|--------|-------------|-------|
| Connection count | Active connections | > 80% of limit |
| Query duration (P95) | Slow queries | > 1s |
| Disk usage | Storage utilization | > 80% |
| Replication lag | Read replica delay | > 1s |

#### Alerting Configuration

```yaml
# Example PagerDuty configuration
alerts:
  - name: High Error Rate
    condition: error_rate > 1%
    severity: critical
    notify: on-call

  - name: Database Connection Pool
    condition: connections > 90%
    severity: warning
    notify: platform-team
```

### Audit Logging

#### Log Categories

| Category | Retention | Access |
|----------|-----------|--------|
| Authentication | 1 year | Super admin |
| Data access | 90 days | Super admin |
| Configuration changes | 1 year | Super admin |
| Invoice processing | 7 years | Account admin |

#### Log Query Examples

```sql
-- Recent authentication failures
SELECT * FROM audit_logs
WHERE event_type = 'auth.failed'
  AND created_at > now() - interval '24 hours';

-- Invoice approval history
SELECT * FROM invoice_approval_audit
WHERE invoice_id = 'uuid'
ORDER BY created_at DESC;
```

---

## Disaster Recovery

### Backup Strategy

| Backup Type | Frequency | Retention | RTO |
|-------------|-----------|-----------|-----|
| Full database | Daily | 30 days | 4 hours |
| Point-in-time | Continuous | 7 days | 1 hour |
| Configuration | On change | Indefinite | 15 min |

### Recovery Procedures

#### Database Recovery

```bash
# Point-in-time recovery (Supabase)
supabase db restore --target-time "2025-01-15 10:00:00"
```

#### Application Recovery

1. Identify issue scope
2. Activate incident response
3. Execute recovery procedure
4. Verify data integrity
5. Restore service
6. Post-incident review

### Business Continuity

| Scenario | RTO | RPO | Procedure |
|----------|-----|-----|-----------|
| Database failure | 1 hour | 5 min | Failover to replica |
| Application failure | 15 min | 0 | Redeploy from git |
| Region outage | 4 hours | 1 hour | Cross-region restore |
| Data corruption | 2 hours | Variable | Point-in-time recovery |

---

## Client Onboarding

### Onboarding Workflow

```
Week 1: Setup
├── Provision environment
├── Configure SSO (if required)
├── Set up admin accounts
└── Initial security review

Week 2: Data Migration
├── Export data from legacy system
├── Transform to Trizel format
├── Import and validate
└── Reconciliation report

Week 3: Training
├── Admin training session
├── User training sessions
├── Documentation handoff
└── Q&A sessions

Week 4: Go-Live
├── Parallel run period
├── Issue resolution
├── Final sign-off
└── Go-live support
```

### Configuration Checklist

- [ ] Account created with correct `account_type` (lsp/shipper)
- [ ] Admin users provisioned with MFA
- [ ] SSO configured (if applicable)
- [ ] Billing/subscription set up
- [ ] Email templates customized
- [ ] Notification preferences configured
- [ ] Rate card templates imported
- [ ] Vendor relationships established

### Data Migration

#### Invoice Import

```typescript
// CSV format for invoice import
interface InvoiceImport {
  vendor_name: string;
  invoice_number: string;
  invoice_date: string; // YYYY-MM-DD
  total_amount: number;
  currency: string;
  // ... additional fields
}
```

#### Rate Card Import

```typescript
// Rate card import format
interface RateCardImport {
  origin_code: string;      // UNLOCODE
  destination_code: string; // UNLOCODE
  service_type: string;
  container_type: string;
  effective_date: string;
  expiry_date: string;
  charges: ChargeItem[];
}
```

---

## Operational Runbooks

### Common Operations

#### Add New Team Member

```bash
# 1. Send invitation via UI or API
POST /api/team/invite
{
  "email": "user@company.com",
  "role": "member"
}

# 2. User accepts invitation
# 3. Verify MFA enrollment
# 4. Assign appropriate permissions
```

#### Rotate API Keys

```bash
# 1. Generate new key in Supabase Dashboard
# 2. Update environment variables
# 3. Redeploy application
# 4. Verify functionality
# 5. Revoke old key
```

#### Database Maintenance

```sql
-- Vacuum and analyze tables
VACUUM ANALYZE invoices;
VACUUM ANALYZE rate_cards;

-- Check index usage
SELECT schemaname, tablename, indexname, idx_scan
FROM pg_stat_user_indexes
WHERE idx_scan = 0 AND indexname NOT LIKE 'pg_%';
```

### Incident Response

#### Severity Levels

| Level | Description | Response Time | Example |
|-------|-------------|---------------|---------|
| P1 | Service down | 15 min | Database unavailable |
| P2 | Major feature broken | 1 hour | Invoice processing fails |
| P3 | Minor feature issue | 4 hours | UI glitch |
| P4 | Enhancement request | Next sprint | Feature request |

#### Incident Template

```markdown
## Incident: [Title]

**Severity:** P1/P2/P3/P4
**Status:** Investigating / Identified / Resolved
**Start Time:** YYYY-MM-DD HH:MM UTC
**Resolution Time:** YYYY-MM-DD HH:MM UTC

### Impact
[Description of user/business impact]

### Root Cause
[Technical root cause]

### Resolution
[Steps taken to resolve]

### Prevention
[Actions to prevent recurrence]
```

---

## Support & SLA

### Support Tiers

| Tier | Response Time | Availability | Channel |
|------|---------------|--------------|---------|
| Standard | 24 hours | Business hours | Email |
| Professional | 4 hours | Extended hours | Email, Chat |
| Enterprise | 1 hour | 24/7 | Email, Chat, Phone |

### SLA Targets

| Metric | Target | Measurement |
|--------|--------|-------------|
| Uptime | 99.9% | Monthly |
| API Response (P95) | < 500ms | Weekly |
| Issue Resolution (P1) | 4 hours | Per incident |
| Issue Resolution (P2) | 24 hours | Per incident |

### Escalation Path

```
Level 1: Support Team
    └── Level 2: Engineering Team
          └── Level 3: Engineering Lead
                └── Level 4: CTO
```

---

## Appendix

### A. Environment Variables Reference

```bash
# Required for production
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=

# Optional features
NEXT_PUBLIC_ENABLE_ENHANCED_INVOICE_EXTRACTION=true
NEXT_PUBLIC_ENABLE_COOKIE_CONSENT=true
NEXT_PUBLIC_ENABLE_CLARITY=true
SENTRY_DSN=
```

### B. Database Schema Overview

Key tables by domain:

| Domain | Tables | Description |
|--------|--------|-------------|
| Accounts | accounts, accounts_memberships, roles | Multi-tenant foundation |
| Invoices | invoices, invoice_line_items, invoice_validations | Invoice processing |
| Rate Cards | rate_cards, rate_card_lane_pairs, rate_card_charges | Pricing management |
| Billing | subscriptions, usage_tracking, billing_customers | Usage-based billing |
| Audit | audit_logs, invoice_audit_trail, validation_audit_log | Compliance |

### C. API Rate Limits

| Endpoint Category | Rate Limit | Burst |
|-------------------|------------|-------|
| Authentication | 10/min | 20 |
| Invoice Processing | 100/min | 200 |
| Rate Card Queries | 500/min | 1000 |
| File Upload | 20/min | 50 |

### D. Contact Information

| Role | Contact |
|------|---------|
| Technical Support | support@trizel.com |
| Security Issues | security@trizel.com |
| Account Management | enterprise@trizel.com |

---

*Document Version: 1.0*
*Last Updated: February 2026*
*Classification: Internal/Enterprise*
