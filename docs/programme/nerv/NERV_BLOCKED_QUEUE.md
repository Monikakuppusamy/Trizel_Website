# NERV BLOCKED QUEUE

**Generated 2026-08-31.** Nothing here disappears silently — every blocker has a gate and an owner.

## Gates ranked by how much they hold back

| Gate | Blocks | What it is |
|---|---|---|
| `EXTERNAL` | 11 atomic | Third-party lead time (Apple/Google/D-U-N-S) |
| `D-HOST` | 4 atomic | No git remote and no Supabase project yet. Gates staging, CI, merge-blocking RLS checks and real auth. NOTE: supabase-deploy.yml runs `supabase db push` on any push to main/qa/develop touching the migrations path, so the FIRST remote applies 44 migrations to a real database (FOUNDER) |
| `unspecified` | 2 atomic |  |
| `DEC-17` | 1 atomic | Store distribution path (follows DEC-14) |
| `DEC-14` | 1 atomic | Broekman device/MDM model (one email to Broekman IT) |
| `EXTERNAL — requires BLIS sample numbers/convention from the client; no source we hold documents the format` | 1 atomic |  |

## Blocked coarse NERV tasks

| ID | Title | Gate/Reason | Owner |
|---|---|---|---|
| `T-0110` | Close the signed scope baseline | CLIENT-GATED · countersignature from Suresh + Nagi; docs/08 §1 BLK-08  | Program Director |
| `T-0111` | Identify which Suresh holds signing authority | FOUNDER-GATED · Q-15, which of at least three Suresh candidates holds  | Founder |
| `T-0113` | Fill the investment table | FOUNDER-GATED · commercial; its dependency T-0112 is now DONE and docs | Founder |
| `T-0121` | Run a domain workshop with Broekman operations | CLIENT-GATED · Broekman operations in a room, and Broekman is unsigned | Product Owner |
| `T-0122` | Define what an LR is in BLIS terminology | CLIENT-GATED · Broekman Operations answers Q-04; ASM-01 (one LR per co | Broekman Operations |
| `T-0123` | Confirm whether an LR can span multiple master shipments | CLIENT-GATED · Broekman Operations answers Q-05; ASM-02 (one LR rides  | Broekman Operations |
| `T-0124` | Establish the authoritative billing weight | CLIENT-GATED · Broekman Operations answers Q-06; ASM-03 (airline > air | Broekman Operations |
| `T-0125` | Define the offline conflict outcome in operator language | CLIENT-GATED · Broekman Operations answers Q-12; ASM-09 (critical-fiel | Broekman Operations |
| `T-0126` | Run a finance workshop with Broekman accounts | CLIENT-GATED · Broekman accounts in a room; the five finance questions | Product Owner |
| `T-0127` | Define when revenue becomes final and how late costs are handled | CLIENT-GATED · Broekman Finance answers Q-07; ASM-04 (revenue final at | Broekman Finance |
| `T-0128` | Define what consumes a Finance PO | CLIENT-GATED · Broekman Finance answers Q-08; ASM-05 (invoice ISSUED c | Broekman Finance |
| `T-0129` | Define the invoice trigger and who may pull it | CLIENT-GATED · Broekman Finance answers Q-09; ASM-06 (POD received mak | Broekman Finance |
| `T-0130` | Define PO exhaustion behaviour for operations | CLIENT-GATED · Broekman Finance answers Q-10; ASM-07 (operations conti | Broekman Finance |
| `T-0131` | Choose the GSP for IRN, or confirm payload-only for 1A | CLIENT-GATED · Broekman Finance answers Q-11 and a GSP is procured; AS | Broekman Finance |
| `T-0141` | Surface the group CargoWise stakeholder position | FOUNDER-GATED · relationship task, group CargoWise stakeholder positio | Founder |
| `T-0142` | Resolve the public SOC 2 Type II claim | FOUNDER-GATED · Q-14, whether the SOC 2 Type II claim on trizel.ai can | Founder |
| `T-0143` | Confirm Broekman AEO status and notification obligation | CLIENT-GATED · Broekman business owner confirms AEO status and the not | Broekman Business Owner |
| `T-0213` | Obtain data migration source samples | CLIENT-GATED · Broekman must supply their own customer, rate, vendor a | Database Engineer |
| `T-0221` | Revoke the exposed key at Google | FOUNDER-GATED · revoking at Google needs the founder's account · MIS-L | Security |
| `T-2100` | Provision push notification service | FOUNDER-GATED · Expo, FCM and Apple accounts; AT-DEV-002 is BACKLOG an | DevOps |
| `T-2103` | Decide and provision the GSP / IRN integration | CLIENT-GATED · Q-11, Broekman Finance chooses the GSP and procures it; | Broekman Finance |
| `T-2104` | Confirm monitoring and error tracking coverage for new surfaces | FOUNDER-GATED · Sentry and Grafana accounts; AT-DEV-004 BLOCKED EXTERN | DevOps |
| `T-2105` | Register the IndiGo IDG manual process as an SOP, not an integration | CLIENT-GATED · owner is Broekman Operations and the acceptance is an a | Broekman Operations |
| `T-2400` | Provision the production environment | FOUNDER-GATED · Gate A, a Supabase project; verified live 23-Aug that  | DevOps |
| `T-2401` | Establish CI/CD for the domestic module and mobile | FOUNDER-GATED · Gate B and Gate C together. Gate B: actions/permission | DevOps |
| `T-2404` | Configure production monitoring and alerting | FOUNDER-GATED · Sentry and Grafana accounts, and a named on-call perso | DevOps |

## Blocked atomic tasks

| ID | Action | Gate |
|---|---|---|
| `AT-CRIT-011` | Data inventory → privacy policy at a public URL (counsel review) for store submi | EXTERNAL |
| `AT-DEV-003` | Confirm Resend email dispatch capacity and domain authentication for the product | EXTERNAL |
| `AT-DEV-004` | Provision monitoring and error-tracking coverage for the new surfaces: create Se | EXTERNAL |
| `AT-DEV-005` | Provision the production Supabase environment for the domestic module: project s | EXTERNAL |
| `AT-DEV-006` | Stand up the staging environment for Broekman UAT: staging Supabase project plus | D-HOST |
| `AT-DEV-007` | Establish the CI/CD pipeline for the domestic module and mobile: on push it buil | D-HOST |
| `AT-DEV-008` | Make RLS tests a merge-blocking CI check: wire the pgTAP/RLS test suite (account | D-HOST |
| `AT-DEV-011` | Obtain a D-U-N-S number for the SVaaN entity (entity already decided): prepare t | EXTERNAL |
| `AT-DEV-012` | Enroll the SVaaN entity in the Apple Developer Program (organization): prepare t | EXTERNAL |
| `AT-DEV-013` | Establish the Google Play Console organization account for SVaaN: prepare the pa | EXTERNAL |
| `AT-DEV-015` | Create and secure the signing assets: generate the Android upload keystore, back | EXTERNAL |
| `AT-DEV-016` | Execute the chosen distribution release: publish both apps through the DEC-17 ch | DEC-17 |
| `AT-MOBF-014` | Implement remote device revocation: server rejects commands and sync from a revo | DEC-14 |
| `AT-MOBF-016` | Run the Definition-of-Done certification for all three field modules on a physic | unspecified |
| `AT-OPS-016` | Research and document the BLIS LR-numbering convention: obtain real BLIS-issued  | EXTERNAL — requires BLIS sample numbers/convention from the client; no source we hold documents the format |
| `AT-PLT-002` | Replace the mobile spike's mock auth with real Supabase auth: supabase-js sessio | EXTERNAL |
| `AT-PLT-008` | Verify the existing Makerkit invite flow end-to-end on a local from-scratch inst | EXTERNAL |
| `AT-SVC-008` | Build the email dispatch adapter: consume email-channel dispatch jobs, render a  | unspecified |
| `AT-WEBQ-002` | Execute the live Gemini key rotation per the runbook: issue new key, update runt | EXTERNAL |
| `AT-WEBQ-008` | Wire the full RLS suite (existing 8 + AT-WEBQ-005 audit + AT-WEBQ-006 pack + AT- | D-HOST |