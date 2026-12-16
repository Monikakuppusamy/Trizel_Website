# Exposure and admin access

What each Trizel environment exposes to the internet, how admin access to the providers behind it is limited, and the
exceptions where a provider cannot do what the rule asks (TRZ-341). The rule: only the web app and the API are public
services; admin access to the database, storage and hosting dashboards needs a second factor, is limited to named
people and is logged, and is restricted by network where the provider allows it.

**Last reviewed:** 2026-12-02 (TRZ-341 review of #795: the check needs IPv6 and a DNS or routing error is not a result, the anon key read, the callers the app's allow-list must except, Shareable Links for UAT, the Dev backup under E4; before that the first version. The settings, the check and the exceptions are written; the
check has not been run against any environment yet, and the named-people table is empty: section 6)

Read with [environments.md](./environments.md), which lists the environments, their project refs and who owns each
provider account. Every setting below is in a provider's console, not in this repository, and is changed by its
account owner (Sai, environments.md section 2.1). No key, password or IP address of a person is written here.

---

## 1. What may be public

| Service | Public? | Why | What protects it |
|---|---|---|---|
| The web app (Vercel) | **Yes**, production. Dev and staging: see section 3.2 | It is the product | Sign-in, the app's own checks, row level security |
| The API: the project's HTTPS endpoint `https://<ref>.supabase.co` (REST, Auth, Storage, Realtime, Edge Functions) | **Yes** | The browser app calls it directly with the public (anon) key | Row level security on every table, Auth, each edge function's own caller check |
| The database: direct Postgres and the pooler | **No** | Only the deploy push, the snapshots and an operator's investigation need it | Network restrictions (section 3.1) |
| Supabase Studio, the Vercel and GitHub dashboards, Sentry/Grafana, Resend, Azure | Reachable on the provider's own site, not part of the environment | Admin work | A second factor and named members (section 4); no network restriction on these plans (section 5) |
| The domestic backend API and the operations desk | Not hosted yet (`docs/infra/01-devops.md` section 5) | | When one is hosted, it is added to this table before it goes live |

Anything an exposure check finds that is not in this table is closed, or written into section 5 with its reason.

## 2. The check (run per environment, record the result)

Run from a machine that is **not** on any allow-list (section 3.1), so it sees what a stranger sees, and that can
reach IPv6: `db.<ref>.supabase.co` has an IPv6 address only, unless the project has the IPv4 add-on (check 3). These
are single requests to the environment's own addresses, not a port scan of the providers' shared servers.

```
REF=<the environment's project ref>        # environments.md section 1
APP=<the environment's app address>        # production domain, or the preview / alias address

# 1. The app answers.
curl -s -o /dev/null -w 'app %{http_code}\n' "https://$APP/"

# 2. The API answers, and refuses a request with no key. Then with the public anon key, which ships in the app's
#    bundle (NEXT_PUBLIC_SUPABASE_ANON_KEY), so every stranger has it: a read with no session returns no rows.
ANON=<the environment's anon key, from the app's settings>
curl -s -o /dev/null -w 'api-no-key %{http_code}\n' "https://$REF.supabase.co/rest/v1/"
curl -s -w '\napi-anon %{http_code}\n' "https://$REF.supabase.co/rest/v1/accounts?select=id&limit=1" \
  -H "apikey: $ANON" -H "Authorization: Bearer $ANON"

# 3. The database refuses a stranger, before any password.
psql "postgresql://postgres@db.$REF.supabase.co:5432/postgres?sslmode=require&connect_timeout=10" -c 'select 1'
psql "postgresql://postgres.$REF@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require&connect_timeout=10" -c 'select 1'
```

| Check | Expected | Notes |
|---|---|---|
| 1. app | `200` for production. For Dev and staging, whatever section 3.2 decides: `401` or a redirect to sign in if they are protected | |
| 2. api-no-key | `401` | A `200` with rows would mean data is readable without a key: stop and report to Sai |
| 2. api-anon | `200` with `[]`, or a `401` or `403` | Any row in the answer means a table is readable with the public key and no session: stop and report to Sai |
| 3. database, direct and pooler | Refused, or the connection closed, **before** a password is asked for | A password prompt means the restriction is not on for this address. **A DNS or routing error is not a result**: "could not translate host name" or "Network is unreachable" on the direct host means this machine has no IPv6, and says nothing about the restriction. Run it from a machine with IPv6, or on a project with the IPv4 add-on. Record the exact message: what Supabase answers to a restricted address has not been seen yet, and the first run sets the expected text here. Check the pooler host in the project's Connect dialog; the one above is the Mumbai pooler's usual name |

Also check, in each project's dashboard: Database Settings, **Network Restrictions** lists only the allow-list of
section 3.1, and **SSL Configuration** shows "Enforce SSL on incoming connections" on.

Record each run in section 6: the date, who ran it, the environment, the four results.

## 3. The settings

### 3.1 Supabase (each project: Dev, staging, production)

| Setting | Where | What it does | Required value |
|---|---|---|---|
| **Network Restrictions** | Project, Database Settings, Network Restrictions (Owner or Admin). The CLI has `supabase network-restrictions` too (flags on the Supabase page) | Limits which addresses can connect to Postgres **and the pooler**, direct or pooled. It does **not** apply to the HTTPS API, Auth or Storage, which stay public (section 1) | The allow-list below. Add the IPv6 range as well as the IPv4 one where direct connections resolve to IPv6 |
| **SSL enforcement** | Project, Database Settings, SSL Configuration | Refuses database connections that do not use SSL, on Postgres and both poolers. The HTTPS APIs enforce SSL already | On. It closes existing non-SSL connections when turned on |
| **Require MFA to access organization** | Organisation, Security (owners only; the owner turns on their own MFA first) | Members cannot use the organisation or its projects without an MFA-backed session. Personal access tokens are not affected | On. **Plan: Pro, Team or Enterprise only** |
| **Roles** | Organisation, Team | Owner, Administrator, Developer; Read-Only and No-access, and per-project roles, are Team and Enterprise only | Owner: Sai. Everyone else the lowest role their work needs, listed in section 6 |
| **Platform audit logs** | Organisation, Audit logs (and audit log drains) | Records dashboard and API actions by members: projects, members, settings | Read monthly. **Plan: Team or Enterprise only**; otherwise section 5, E5 |

**The database allow-list.** Only what needs the database directly:

| Who or what | Why | Address |
|---|---|---|
| Sai's machine | Snapshots (environments.md 3.1), hand pushes with `--include-all`, restores into scratch projects | The address Sai works from: a fixed one, or added for the work and removed after. Kept in the console only |
| The **Supabase deploy** workflow | `supabase db push --remote` from GitHub Actions | GitHub-hosted runners have no fixed address: section 5, E4 |
| The Dev backup job (`db-backup-dev.yml`), if it is turned back on | `pg_dump` of Dev from GitHub Actions | The same problem as E4, for Dev; it is disabled today |
| Anyone else, for an investigation | | Added for the investigation, by Sai, and removed after; each addition recorded on the task |

The app and the edge functions reach the database through the HTTPS API and Supabase's own network, not through
this list. After the restriction is on, open the app and run one sign-in and one page read in that environment, to
see that nothing the product uses is cut off, and record it.

### 3.2 Vercel (the team, and each project)

| Setting | Where | What it does | Required value |
|---|---|---|---|
| **Two-Factor Authentication Enforcement** | Team Settings, Security & Privacy | Members without 2FA lose access to the team (they keep their seat). The owner turns on their own 2FA first. A personal access token follows its owner's 2FA, so the owner of `VERCEL_TOKEN` needs 2FA or deploys fail | On. Vercel also requires an authenticator app for every user from 20 Jan 2027 |
| **Deployment Protection** | Project Settings, Deployment Protection | *Standard Protection* (all plans) protects every domain except production. *All Deployments* protects production too | Standard Protection on. Production stays public: it is the product |
| **Trusted IPs** | Deployment Protection | Limits a deployment to listed addresses | **Enterprise only**: section 5, E2 |
| **Firewall custom rules** | Project, Firewall | Rules that deny requests, after deployment protection has let them through. All plans | The app's allow-list, when Sai asks for one (below) |

**Dev and staging are preview deployments** (environments.md section 1), so Standard Protection covers them: a
visitor must be signed in to Vercel with access to the project. That keeps them off the internet, but it also stops a
Broekman UAT tester who has no Vercel account. **Decision for Sai**, one of:
- add the testers to the Vercel team (a seat each);
- give them a *Shareable Link* to the staging deployment: it opens a protected deployment for someone with no Vercel
  account (all plans, as the review of this page found; included on Pro, one link on Hobby: check the plan);
- protect staging with a password instead (*Password Protection*: Pro plan, paid per project; not on Hobby);
- open staging to everyone and rely on sign-in (it holds demo data only, TRZ-084).

Record the choice in section 5 or here.

**An allow-list for the app** (on Sai's instruction, for example to limit production to Broekman's office addresses
during UAT): a Firewall custom rule that denies any request whose source address is not in the list. Trusted IPs would
do it inside deployment protection, but that is Enterprise. The rule must except, by path, everything that calls the app
from the providers' own addresses. Each of these authenticates with its own secret, so excepting its path opens it
to nobody else:

| Caller | Paths |
|---|---|
| Vercel's cron jobs (`apps/web/vercel.json`, on production) | `/api/cron/process-emails`, `/api/cron/process-shipment-emails`, `/api/cron/validate-invoices`, `/api/cron/auto-reject-expired-rate-cards`, `/api/cron/rate-card-expiry-notifications` |
| The database webhooks (`docs/infra/01-devops.md`) | `/api/db/webhook`, `/api/invoices/trigger-validation` |
| Resend's inbound mail | `/api/email/ingest` |
| Billing and the Vercel log drain, if they are set up (the proxy lets these through as webhooks too) | `/api/billing/webhook`, `/api/log-drain` |

Before relying on the rule, check from an address outside the list that the app answers with the rule's denial, and
that each caller above still reaches the app: one cron run, one database webhook and one inbound mail, at least.

### 3.3 GitHub (organisation `svaanglobaltech`)

| Setting | Where | What it does | Required value |
|---|---|---|---|
| **Require two-factor authentication for everyone** | Organisation Settings, Authentication security | Members without 2FA lose access to the organisation's resources (they keep their seat); outside collaborators without 2FA are removed | On, with "Only allow secure two-factor methods" |
| Members and roles | Organisation, People | Who can push, and so who can dispatch the Dev and staging deploys (environments.md section 3) | Named in section 6 |
| IP allow list | | A GitHub Enterprise Cloud feature; the organisation is on the Free plan | Section 5, E3 |

### 3.4 The other accounts

Sentry and Grafana (monitoring), Resend (email), Azure storage (the disabled dev backup), and any account that holds a
key the environments use (environments.md section 2.1): each member has a second factor on, the member list is named
in section 6, and the account owner checks both when this runbook is reviewed.

## 4. Named people

Admin access means: a role that can change a project's settings, read its data through the dashboard, or deploy. Each
account lists its members by name and role in section 6, and anyone not on the list is removed. A change to a list is
recorded on the task with the date and who made it. Leavers are removed the same day (TRZ-274 is the wider process).

## 5. Exceptions

Where a provider cannot restrict by network, or a setting depends on a plan the account is not on. Each one stays
until its "until" happens, and is read again when this runbook is reviewed.

| | Exception | Why | What stands in for it | Until |
|---|---|---|---|---|
| E1 | The HTTPS API (REST, Auth, Storage, Realtime, Edge Functions) is open to every address | It is the API the browser app calls; Supabase's network restrictions do not cover it | Row level security on every table, the census tests, each edge function's caller check | Permanent: it is one of the two public services |
| E2 | The app cannot be limited to listed addresses inside deployment protection | Trusted IPs is Enterprise only | A Firewall custom rule (section 3.2), when Sai asks for an allow-list | The team moves to Enterprise |
| E3 | The GitHub organisation cannot be limited by address | IP allow lists are Enterprise Cloud | Required 2FA, named members | The organisation's plan changes |
| E4 | The deploy workflow pushes from GitHub-hosted runners, which have no fixed address (and so would the Dev backup job, if it is turned back on) | The database allow-list needs fixed addresses | **Decision for Sai**, one of: Sai runs every database push by hand from the allowed machine (Sai already runs the `--include-all` pushes that way, environments.md section 3); or a self-hosted runner with a fixed address; or the restriction is opened for the push and closed after, recorded each time. GitHub publishes its runners' ranges, but they are too wide to count as a restriction | Sai decides |
| E5 | Organisation MFA enforcement (Pro and above) and platform audit logs (Team and above) need the Supabase plan | Plan | Until then: each member turns MFA on themselves and Sai checks the member list monthly; dashboard actions are not logged | The organisation is on Team or above. **Which plan it is on is not recorded here yet** (section 6) |
| E6 | The provider dashboards (Supabase, Vercel, GitHub, Sentry, Resend, Azure) are reachable from any address | They are the providers' own sites | A second factor and named members on each | Permanent |

## 6. Record

**Plans** (from each account's billing page, by Sai):

| Account | Plan | Checked |
|---|---|---|
| Supabase organisation | | |
| Vercel team | | |
| GitHub organisation | Free (pull request template) | |

**Named people** (by Sai; names and roles only):

| Account | Member | Role | Second factor on | Checked |
|---|---|---|---|---|
| | | | | |

**Settings and checks per environment:**

| Environment | Network restrictions on | SSL enforced | App check | API check | Database checks | Product still works | Date, by |
|---|---|---|---|---|---|---|---|
| Dev | | | | | | | |
| Staging | | | | | | | |
| Production | | | | | | | |

The provider facts in section 3 come from the providers' documentation as read on 2 Dec 2026 (Supabase: network
restrictions, SSL enforcement, organisation MFA enforcement, access control, audit logs; Vercel: deployment
protection, two-factor enforcement; GitHub: requiring two-factor authentication). Where a console shows something
different, the console wins and this page is corrected.
