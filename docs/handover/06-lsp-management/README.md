# LSP Management

This section documents the Logistics Service Provider (LSP) / Vendor side of the Trizel platform.

## Contents

1. [LSP Onboarding Process](./01-lsp-onboarding.md)
2. [LSP Invitation Workflow](./02-lsp-invitation-workflow.md)
3. [LSP Approval Process](./03-lsp-approval-process.md)
4. [LSP Rate Card Submission](./04-lsp-rate-card-submission.md)

## Overview

Trizel operates as a multi-sided platform connecting **Shippers** (freight forwarders/customers) with **LSPs** (logistics service providers/vendors). The LSP management system handles:

- **Onboarding** - LSPs create accounts and complete multi-step profile setup
- **Invitations** - Shippers invite LSPs as vendors, LSPs invite shippers as customers
- **Approval** - LSP applications reviewed by platform admins
- **Rate Cards** - LSPs submit rate cards for shipper approval

## Account Types

| Type | Description | Example |
|------|-------------|---------|
| `shipper` | Freight forwarders managing the platform | CEVA Freight |
| `lsp` | Logistics Service Providers (vendors) | Carrier companies |
| `customer` | Customers using LSP services | Shippers as LSP customers |
| `personal` | Individual user accounts | Personal accounts (auto-created) |

All LSP accounts are team accounts (`is_personal_account = false`).

## Relationship Model

```mermaid
erDiagram
    SHIPPER ||--o{ VENDOR_RELATIONSHIPS : "manages vendors"
    LSP ||--o{ VENDOR_RELATIONSHIPS : "is vendor for"
    LSP ||--o{ CUSTOMER_RELATIONSHIPS : "manages customers"
    SHIPPER ||--o{ CUSTOMER_RELATIONSHIPS : "is customer of"
    LSP ||--|| LSP_PROFILES : "has profile"
    LSP ||--o{ RATE_CARDS : "submits"
    SHIPPER ||--o{ RATE_CARD_CUSTOMER_ASSIGNMENTS : "receives"

    VENDOR_RELATIONSHIPS {
        uuid shipper_account_id
        uuid vendor_account_id
        text vendor_status
        text vendor_tier
    }

    CUSTOMER_RELATIONSHIPS {
        uuid lsp_account_id
        uuid customer_account_id
        text customer_status
        text customer_tier
    }
```
