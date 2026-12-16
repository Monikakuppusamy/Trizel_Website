# Approval Workflows

This section documents the complete approval system in Trizel, covering both invoice approvals and rate card approvals.

## Contents

1. [Multi-Level Approval Configuration](./01-approval-configuration.md)
2. [Internal Approver Workflow](./02-internal-approver-workflow.md)
3. [External Approver Workflow](./03-external-approver-workflow.md)
4. [Rate Card Approval Workflow](./04-rate-card-approval-workflow.md)
5. [Approval History & Audit Trail](./05-approval-history-audit-trail.md)
6. [Invoice Status Transitions](./06-invoice-status-transitions.md) — full state machine for `invoice_status`. HTML mirror at `./06-invoice-status-transitions.html` for emailing.

## Overview

Trizel supports two distinct approval workflows:

- **Invoice Approvals** - Shippers request approval from internal team members or external approvers (via magic link) before finalizing invoices.
- **Rate Card Approvals** - Sequential multi-approver workflow where rate cards pass through a configurable approval chain before becoming active.

Both systems share common patterns: notification-driven flows, magic link support for external parties, audit trail logging, and configurable settings per account.
