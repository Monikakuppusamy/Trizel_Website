# Diagrams

Visual companions to the written docs — the account/relationship graph, a core entity-relationship
diagram, the request lifecycle, and the key state machines. These render natively on GitHub (Mermaid).

**Last reviewed:** 2026-07-23

---

## Account & relationship graph

How the two account types connect. See [Accounts & RBAC](../business/01-accounts-rbac.md).

```mermaid
flowchart LR
    subgraph Shipper["Shipper account (account_type = shipper)"]
      SU[Users: owner / shipper_* roles]
    end
    subgraph LSP["LSP account (account_type = lsp)"]
      LU[Users: lsp_* roles]
    end
    subgraph Partner["Partner LSP"]
      PU[Partner user]
    end

    Shipper -- "vendor_relationships<br/>(shipper → its LSP vendor)" --> LSP
    LSP -- "customer_relationships<br/>(LSP → its shipper customer, auto-synced)" --> Shipper
    LSP -- "partner_relationships<br/>(primary LSP → partner, + markup)" --> Partner
```

---

## Core entity-relationship diagram

The load-bearing tables across the three pillars. Simplified (not every column/table). See
[Data model](../database/01-data-model.md).

```mermaid
erDiagram
    accounts ||--o{ accounts_memberships : has
    roles ||--o{ accounts_memberships : assigns
    roles ||--o{ role_permissions : grants
    accounts ||--o{ vendor_relationships : "shipper side"
    accounts ||--o{ customer_relationships : "lsp side"
    accounts ||--o{ partner_relationships : "primary lsp"

    accounts ||--o{ rate_cards : owns
    rate_cards ||--o{ rate_card_lane_pairs : contains
    rate_card_lane_pairs ||--o{ rate_card_charges : contains
    charge_codes ||--o{ rate_card_charges : classifies

    accounts ||--o{ invoices : owns
    invoices ||--o{ invoice_line_items : contains
    invoices ||--o{ invoice_validation_results : produces
    rate_cards ||--o{ invoice_validation_results : "measured against"

    accounts ||--o{ shipments : owns
    master_bills ||--o{ shipments : groups
    shipments ||--o{ shipment_containers : has
    accounts ||--o{ purchase_orders : owns
    purchase_orders ||--o{ purchase_order_line_items : contains
    purchase_orders ||--o{ po_shipment_links : links
    shipments ||--o{ po_shipment_links : links
```

---

## Request lifecycle

The five server surfaces of the monolith. See [Application architecture](../application/01-architecture.md).

```mermaid
flowchart TD
    B[Browser request] --> MW["proxy.ts middleware<br/>CSRF · session · MFA · super-admin gate"]
    MW --> R{What kind?}
    R -- "page render (read)" --> SC["Server Component<br/>getSupabaseServerClient()"]
    R -- "mutation (write)" --> SA["Server Action<br/>enhanceAction (Zod + auth)"]
    R -- "machine / external" --> RH["Route Handler app/api<br/>enhanceRouteHandler"]
    SC --> SVC[Service layer _lib/server/*.service.ts]
    SA --> SVC
    RH --> SVC
    SVC --> DB[(Supabase Postgres<br/>RLS = authorization)]
    RH -. invoke / fire-and-forget .-> EF[Deno Edge Functions<br/>Gemini extraction · email processing]
    EF --> DB
```

---

## Rate-card lifecycle (state machine)

See [Rate cards](../business/02-rate-cards.md).

```mermaid
stateDiagram-v2
    [*] --> draft: create / upload / LSP / partner
    draft --> submitted: submit for approval
    submitted --> approved: all approvers approve
    submitted --> rejected: an approver rejects
    submitted --> revision_requested: approver asks for changes
    revision_requested --> draft: revise
    submitted --> rejected: past effective_to (auto-reject cron)
    approved --> [*]: assigned to customers (clone) / used by audit
    approved --> draft: new version (parent_rate_card_id)
```

---

## Invoice lifecycle (state machine)

See [Invoice audit](../business/03-invoice-audit.md).

```mermaid
stateDiagram-v2
    [*] --> received: upload / email
    received --> processing: AI extraction starts
    processing --> extracted: extraction done
    extracted --> validated: 0 discrepancies (within tolerance)
    extracted --> discrepancy_found: >= 1 discrepancy
    extracted --> pending_rate_card: no approved card for vendor
    pending_rate_card --> validated: card approved -> re-queued
    pending_rate_card --> discrepancy_found: card approved -> re-queued
    validated --> approved
    discrepancy_found --> approved
    discrepancy_found --> disputed
    approved --> paid
    approved --> [*]
    disputed --> [*]
    paid --> [*]
```

---

## Shipment lifecycle & PO-link states

See [Shipments & PO](../business/04-shipments-po.md).

```mermaid
stateDiagram-v2
    [*] --> created
    created --> booked
    booked --> in_transit
    in_transit --> arrived
    arrived --> customs
    customs --> delivered
    delivered --> completed
    created --> cancelled
    booked --> cancelled
    in_transit --> cancelled
    completed --> [*]
    cancelled --> [*]
```

PO-link status of a shipment:

```mermaid
stateDiagram-v2
    [*] --> matched: PO reference resolves to a PO on file
    [*] --> unmatched: reference not on file (raw kept)
    [*] --> no_po: no reference at all
    unmatched --> matched: PO uploaded (auto-link) or manual resolve
    no_po --> matched: manual resolve
```

---

## Subscription request lifecycle

See [Billing](../business/05-billing-subscriptions.md) and [Admin](../business/07-admin-master-data.md).

```mermaid
stateDiagram-v2
    [*] --> pending: user submits tier request
    pending --> approved: super admin approves
    pending --> rejected: super admin rejects
    approved --> activated: super admin activates (creates real subscription)
    activated --> [*]
    rejected --> [*]
```

**Related:** [Architecture](../application/01-architecture.md) · [Data model](../database/01-data-model.md) ·
[Business modules](../business/)
