# Marketing claims · what the public pages may say, and why

**TRZ-369 · issue #451 · requirement 1A-SEC-011 · 7 November 2026**

The public pages (`apps/web/app/(marketing)`, the stats strip, the three alternative landing pages
`page-option1/2/3.tsx` and the translation files in `apps/web/public/locales`) may state only what
this repository can evidence today. **What may be claimed is Sai's decision**; this file records it.

**The rule, enforced by `__tests__/claims.test.ts`:** a certification word (SOC 2, ISO 27001,
"certified"), "Fortune 500", "GDPR compliant", an uptime percentage, or a customer, shipment,
carrier, node or country count may appear on those pages **only** inside a sentence listed in the
table below, with its evidence. Today the table holds none, so any of them fails the test. To add
one: put the evidence in the repository, add the sentence and the evidence here, and get Sai's
agreement in the pull request.

---

## Allowed claims

Each row is a sentence (or the stable part of one) that appears on a public page, and the evidence
for it in this repository.

| Claim | Where | Evidence |
|---|---|---|
| Rate cards, invoice audit and shipment tracking in one platform | `page.tsx` hero pill, `page-option1.tsx` | `docs/README.md` "What is Trizel?"; `docs/business/02-rate-cards.md`, `03-invoice-audit.md`, `04-shipments-po.md` |
| Role-based access enforced in the database with row-level security | `page.tsx` security block; stats strip "Access control" | `docs/business/01-accounts-rbac.md` §4 (permission enum, `has_permission`, RLS on every tenant table); `docs/database/01-data-model.md` |
| encryption in transit (TLS) | `page.tsx` security block | `docs/infra/01-devops.md`: the app runs on Vercel and the database on Supabase, both served over HTTPS only; the privacy policy (`(legal)/privacy-policy/page.tsx` §5) states the same |
| multi-factor sign-in for administrators | `page.tsx` security block | `docs/business/07-admin-master-data.md` §1: `is_super_admin()` requires an AAL2 (MFA) session |
| audit trails on invoices and shipments | `page.tsx` security block; `page-option3.tsx` "AUDIT TRAIL" | `invoice_audit_trail` (`docs/business/03-invoice-audit.md`, key files), `shipment_audit_log` (`docs/business/04-shipments-po.md`, key files) |
| An approved rate card is what every invoice is checked against | `page.tsx` "Rate Cards Feed the Audit" | `docs/business/02-rate-cards.md` §9; `docs/business/03-invoice-audit.md` §6 step 1 |
| Each line is compared with the agreed rate, and overcharges and unapproved charges are flagged | `page.tsx` "Every Invoice Line Checked"; stats strip "Invoice audit" | `docs/business/03-invoice-audit.md` §6 steps 2 to 6 |
| Each company's data is separated by row-level security in the database, covered by automated tests | `page.tsx` "Your Data Kept Separate" | RLS on every tenant table (`docs/business/01-accounts-rbac.md` §4); isolation suites in `domestic/migrations/tests/` (`*_isolation.test.sql`, `*_write_gates.test.sql`) and `apps/web/supabase/tests/` |
| Rate cards: versioned, approved, compared across vendors | stats strip; option pages | `docs/business/02-rate-cards.md` §5 (versioning), §7 (approval), §6 (comparison) |
| Shipment tracking from master bill to house bill, container and PO | stats strip; option pages | `docs/business/04-shipments-po.md` §3 |
| Shippers and LSPs on one platform; vendors, customers and partners in one place | option pages | `docs/business/01-accounts-rbac.md` §1 and §2 |
| Trizel is invite-only: we set up each workspace with you | `page.tsx` hero (`marketing:landing.hero.note`) | `docs/README.md` "What is Trizel?" (invite-only, admin-approved subscriptions); the sign-up hook `trz_before_user_created` (TRZ-316, `apps/web/supabase/config.toml`) |
| Each version keeps its own dates, so an invoice is checked against the card that applied | `page.tsx` how it works, step 1 | `docs/business/02-rate-cards.md` §5; `docs/business/03-invoice-audit.md` §6 step 1 (the card whose effective window holds the invoice date) |
| Forward it to your workspace's own invoice address, or upload it | `page.tsx` how it works, step 2; modules | `docs/business/03-invoice-audit.md` §4 (`invoices+<team-slug>@<ingest-domain>`, direct upload) |
| Trizel reads the header, the lines, the containers and the references into one record | `page.tsx` how it works, step 2 | `docs/business/03-invoice-audit.md` §5 (what is extracted) |
| Lines within your tolerance are matched; overcharges, charges that are not on the card and exchange-rate markups are flagged | `page.tsx` how it works, step 3; the worked example | `docs/business/03-invoice-audit.md` §6 steps 4 to 6 (tolerance configurable per vendor or account, `overcharge`, `unapproved_charge`, `exchange_rate_markup`) |
| Approve it for payment, dispute it, or send it to an approver inside or outside your team | `page.tsx` how it works, step 4 | `docs/business/03-invoice-audit.md` §7 (internal approvers, external approvers by magic link; approve for payment and dispute on the invoice) |
| Rate, quantity, surcharge and currency differences, line by line | `page.tsx` modules | `docs/business/03-invoice-audit.md` §6 (discrepancy types) |
| Side-by-side comparison across vendors; spot rates and charge templates | `page.tsx` modules | `docs/business/02-rate-cards.md` §6 (comparison) and key files (spot rates); `docs/business/03-invoice-audit.md` §6 step 2 (a spot lane wins); `docs/business/06-charge-codes-templates-tax.md` (charge templates) |
| 14 milestones, from order placement to empty return | `page.tsx` modules | `docs/business/04-shipments-po.md` §3 |
| At-risk and delayed shipments flagged against the target delivery date | `page.tsx` modules | `docs/business/04-shipments-po.md` §5 |
| Purchase orders assigned to your logistics providers | `page.tsx` modules, both sides | `docs/business/04-shipments-po.md` §6 |
| Importers, exporters and forwarders who receive and pay freight invoices; logistics service providers who provide freight services, quote rates and issue invoices | `page.tsx` both sides | `docs/README.md` "What is Trizel?" |
| Invite your logistics providers as vendors; invite customers and work with partners | `page.tsx` both sides | `docs/business/01-accounts-rbac.md` §1 and §2 |
| The Intelligent Logistics Framework for Modern Logistics Operations | `page.tsx` hero title, and the hero pill | the product's name line, as the site title (`NEXT_PUBLIC_SITE_TITLE`) and the earlier landing page carry it; a name, not a statement of fact |
| Built by Malvin SCM | `page.tsx` hero subtitle; Malvin SCM block | a fact about who builds Trizel (see "Not changed" below) |
| Four modes, one board: road, ocean, air, warehouse | `page.tsx` hero note (the front door's note) | Ocean: the platform tracks FCL ocean freight (`docs/business/04-shipments-po.md` §9). Road and air: the domestic module (lorry receipts, MAWB). Warehouse: **no evidence in this repository**. Accepted for the page by Monika on 2 December 2026; Sai's sign-off needed, as "All transport modes" is in "Not changed, for Sai to decide" below |
| Agree the rate, check each invoice against it, and follow the shipment it billed, on the same data | `page.tsx` modules heading | `docs/business/03-invoice-audit.md` §6 steps 1 to 3 (the approved card whose dates cover the invoice; the linked shipment gives the container and bill counts) |
| One platform, every part of the shipment; shippers, logistics providers and finance, working on the same data | `page.tsx` module tour heading (the front door's heading, without "live", which the web app does not do: realtime is off by default, `realtimeNotifications`) | the rows above; finance approves invoices for payment (`docs/business/03-invoice-audit.md` §7) |
| Roles that mean it: permissions come from the platform's own roles, and the database refuses what a role may not do | `page.tsx` why grid | `docs/business/01-accounts-rbac.md` §4 (`has_permission`, RLS on every tenant table) |
| Light and dark, switched with one click | `page.tsx` why grid (the front door's "follows your system" is left out: the hosted default is dark, `NEXT_PUBLIC_DEFAULT_THEME_MODE`) | `enableThemeToggle` (on by default, `config/feature-flags.config.ts`); the header's theme switch |
| Approved by the customer; every invoice on this lane is checked against it | `page.tsx` rate card picture | `docs/business/02-rate-cards.md` §7 and §9 |
| The same lane across your vendors' rate cards, matched like for like, cheapest first, in your own currency | `page.tsx` module tour, Rate comparison | `docs/business/02-rate-cards.md` §6: lanes matched on origin, destination, container and service; cheapest first; totals converted to the base currency. The comparison takes submitted, pending and approved cards (`rate-card-comparison.ts`), so the sentence does not say "approved" |
| Upload your purchase orders from one template, see each by status, and follow the shipments that carry them | `page.tsx` module tour, Purchase orders | `docs/business/04-shipments-po.md` §6 (the XLSX template and bulk upload, `po_status` and the four status counts) and §7 (PO to shipment linking) |
| Containers and documents on each shipment | `page.tsx` Shipments and purchase orders card | `docs/business/04-shipments-po.md` §3 (the hierarchy down to the container) and §8 (`shipment_documents` on an HBL or a container) |
| We set up a workspace for your team: Trizel is invite-only; tell us about your lanes and your logistics providers; we walk you through an invoice checked end to end | `contact/page.tsx` | Invite-only: the sign-up hook `trz_before_user_created` (TRZ-316, `dom137`). The other two are what the team offers on a call, the same offer as the closing call to action, not a product feature |
| Healthy shipments stay quiet; only exceptions ask for you | `page.tsx` hero note (the front door's note) | A statement of how the product is meant to be used, not a figure: the dashboard picture lists only the exceptions (a line over its rate card, a rate card about to expire, a PO not on file). What the app does: discrepancies flag an invoice (`docs/business/03-invoice-audit.md` §6), the rate card expiry email (`enableRateCardExpiryEmails`, `docs/infra/01-devops.md`), unmatched POs (`docs/business/04-shipments-po.md`). Added by Monika on 2 December 2026; Sai's sign-off needed |
| The pictures: the shipper menu, a dashboard overview laid out as the front door's control tower (invoice and shipment tiles, rate cards expiring, where every invoice is by status, shipments moving with their PO, and the exceptions that need a decision), a rate card with its versions, one lane compared across vendors (cheapest first, in the base currency), an invoice checked line by line, a shipment on its lane with its milestones, the purchase orders by status with the last bulk upload | `page.tsx` hero window and module tour (`_components/landing/product-mockups.tsx`) | the menu as `config/team-account-navigation-enhanced.config.tsx` shows it; versions with their own dates (`docs/business/02-rate-cards.md` §5); the four check outcomes (`docs/business/03-invoice-audit.md` §6); milestone names from `docs/business/04-shipments-po.md` §3; the comparison from `docs/business/02-rate-cards.md` §6; the PO statuses, stat cards and additive bulk upload from `docs/business/04-shipments-po.md` §6. Each picture is labelled Example, and the tour says its references, dates and amounts are illustrative. Every value on them is invented: the companies (Asterly Home, Bluewave Logistics, Kestrel Freight), the people's initials, and the references, which carry a TRZ prefix no carrier uses |

---

## Removed on 7 November 2026, and what replaced it

| Was | Where | Now |
|---|---|---|
| "Trusted by Fortune 500 Companies" | `page.tsx` hero pill | "Rate cards, invoice audit and shipment tracking in one platform" |
| "…trusted by industry leaders worldwide." | `page.tsx` hero subtitle | removed; the sentence ends at "Built by Malvin SCM." |
| 500+ teams, 10M+ shipments, 99.9 % uptime, 80+ countries (the "trending towards…" stats strip) | `_components/stats-section.tsx` | four product facts (rate cards, invoice audit, shipment tracking, access control), same four-column layout, now translated (`marketing:stats.*`) |
| "SOC 2 Type II certified with end-to-end encryption…" | `page.tsx` security block | the row-level security, TLS, MFA and audit-trail sentence above |
| "Why Industry Leaders Choose Trizel" | `page.tsx` | "Why Choose Trizel" |
| "50% Faster Implementation" / "Go live in weeks, not months" | `page.tsx` | "Rate Cards Feed the Audit" |
| "30% Cost Reduction" / "Average savings achieved…" | `page.tsx` | "Every Invoice Line Checked" |
| "100% Compliant" / "SOC 2, ISO 27001, and GDPR compliant infrastructure" | `page.tsx` | "Your Data Kept Separate" |
| "A global leader in supply chain solutions, serving Fortune 500 companies across 150+ countries" | `page.tsx` Malvin SCM block | "Trizel is built by Malvin SCM, a supply chain solutions company." |
| "Join industry leaders who have streamlined…" | `page.tsx` closing call to action | "See how Trizel connects rate cards, invoice audit and shipment tracking for your team." |
| 500+ companies, 10M+ shipments, 99.9 % uptime, 80+ / 150+ countries, 200+ carriers, 150+ nodes, <100 ms response | `page-option1/2/3.tsx` | the same product facts, or "your carriers" / "your vendors, customers and partners" |
| Three invented testimonials (named people at companies that are not customers: "Michael Chen, COO, FastShip Global", "Sarah Williams, Director, TransWorld", "ALEX_CHEN, CTO @ GlobalLogistics"), with 75 % and 80 % gains | `page-option2.tsx`, `page-option3.tsx` | a labelled placeholder until a real customer agrees to be quoted |

The alternative pages are not routes (Next.js serves only `page.tsx`), but `LANDING_PAGE_OPTIONS.md`
tells a reader to copy one over `page.tsx`, so their claims were one command from being public.

---

## Not changed, for Sai to decide

The test does not catch these, and this pull request does not rewrite them, because they are product
descriptions rather than figures or certifications. None of them can be evidenced from this
repository today. Each needs Sai's decision: keep as an aim, reword, or remove.

**Since the landing page redesign (2 December 2026)**, which takes the layout, headings and buttons of the domestic demo's
front door, keeps only its sentences the web app can evidence, and leaves out every domestic flow (control tower, desks,
lorry receipts, driver app, GST finance), `page.tsx` says none of the rows below that name it: the feature
grid, the services block, the transport-mode tiles and the "Why Choose" grid are gone, and the page describes only what
the allowed claims above evidence. The rows stay as a record, and for the alternative pages and the FAQ, which still carry
their statements. "Built by Malvin SCM" stays on the page, as a fact about who builds Trizel.

| Statement | Where |
|---|---|
| "AI-powered rate optimization… automatic contract management and real-time pricing updates"; "Dynamic pricing engine" | `page.tsx` feature grid |
| "EDI compliance"; "Seamlessly connect with carriers, 3PLs, and trading partners worldwide through our extensive integration network" | `page.tsx` feature grid |
| "Predictive demand forecasting"; "Route optimization"; "Predictive analytics and machine learning models" | `page.tsx` feature grid |
| "Track shipments across all carriers with live GPS updates, predictive ETAs" | `page.tsx` services block |
| "AI-powered recommendations continuously optimize routes, consolidate shipments, and reduce costs" | `page.tsx` services block |
| All transport modes ("FTL, LTL, Drayage", "FCL, LCL, Break Bulk", "Warehousing") | `page.tsx` image tiles; the platform tracks FCL ocean freight (docs/business/04 §9) and domestic air |
| "24/7 Expert Support" / "Dedicated success team" | `page.tsx` "Why Choose" grid |
| "Built on decades of logistics expertise"; "Built by Malvin SCM" | `page.tsx` |
| "Blockchain-verified transactions", "Neural routing", "Quantum quotes", "AI-generated pricing in milliseconds" | `page-option3.tsx` |
| "50% discount for non-profits" | `faq/page.tsx` (the FAQ is off by default, `enableFaq`) |
