# Invoice Extraction Confirmation Flow - Visual Diagram

## System Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        INVOICE EXTRACTION CONFIRMATION                   │
│                                                                           │
│  ┌─────────────────┐      ┌──────────────────┐      ┌─────────────────┐ │
│  │  User Interface │      │  State Manager   │      │  Server Actions │ │
│  │   (Components)  │◄────►│     (Hook)       │◄────►│   (Backend)     │ │
│  └─────────────────┘      └──────────────────┘      └─────────────────┘ │
│           │                        │                          │           │
│           │                        │                          │           │
│           ▼                        ▼                          ▼           │
│  ┌─────────────────┐      ┌──────────────────┐      ┌─────────────────┐ │
│  │ ExtractionPreview│      │  useExtraction   │      │ confirm         │ │
│  │ Dialog          │      │  Confirmation    │      │ Extraction      │ │
│  │ Upload+Confirm  │      │                  │      │ saveDraft       │ │
│  └─────────────────┘      └──────────────────┘      └─────────────────┘ │
└─────────────────────────────────────────────────────────────────────────┘
```

## User Workflow

```
┌──────────────┐
│ Upload       │
│ Invoice      │
└──────┬───────┘
       │
       ▼
┌──────────────┐
│ AI Extracts  │
│ Data         │
└──────┬───────┘
       │
       ▼
┌──────────────────────────────────────────────────────────────┐
│                    CONFIRMATION FLOW                          │
│                                                               │
│  ┌────────────────┐                                          │
│  │ Review Mode    │                                          │
│  │ (Read-Only)    │                                          │
│  └───────┬────────┘                                          │
│          │                                                    │
│          │ User clicks "Edit"                                │
│          ▼                                                    │
│  ┌────────────────┐                                          │
│  │ Edit Mode      │──┐                                       │
│  │ (Editable)     │  │                                       │
│  └───────┬────────┘  │                                       │
│          │           │                                       │
│          │           │ User clicks "Save Draft"              │
│          │           │                                       │
│          │           ▼                                       │
│          │   ┌─────────────────┐                            │
│          │   │ Draft Saved     │                            │
│          │   │ (Partial Data)  │                            │
│          │   └────────┬────────┘                            │
│          │            │                                      │
│          │            │ User returns later                   │
│          │            │                                      │
│          │            └──────────┐                           │
│          │                       │                           │
│          │ User clicks           │                           │
│          │ "Confirm & Proceed"   │                           │
│          │                       │                           │
│          ▼                       ▼                           │
│  ┌────────────────────────────────────┐                     │
│  │ Validation & Confirmation          │                     │
│  │ - Zod schema check                 │                     │
│  │ - Permission check                 │                     │
│  │ - Status verification              │                     │
│  └───────────────┬────────────────────┘                     │
│                  │                                           │
│                  ▼                                           │
│  ┌────────────────────────────────────┐                     │
│  │ Database Update                    │                     │
│  │ - Status: 'validated'              │                     │
│  │ - Store confirmed data             │                     │
│  │ - Add metadata                     │                     │
│  └───────────────┬────────────────────┘                     │
│                  │                                           │
└──────────────────┼───────────────────────────────────────────┘
                   │
                   ▼
         ┌─────────────────┐
         │ Ready for        │
         │ Validation       │
         │ Engine          │
         └─────────────────┘
```

## Component Interaction

```
┌────────────────────────────────────────────────────────────────────┐
│                    Component Interaction Flow                       │
└────────────────────────────────────────────────────────────────────┘

User Action                Component                Server Action
    │                          │                          │
    │  Open Dialog             │                          │
    ├─────────────────────────►│                          │
    │                          │  getInvoiceExtraction   │
    │                          ├─────────────────────────►│
    │                          │                          │
    │                          │     Return Data          │
    │                          │◄─────────────────────────┤
    │                          │                          │
    │  View Data               │                          │
    │◄─────────────────────────┤                          │
    │                          │                          │
    │  Click Edit              │                          │
    ├─────────────────────────►│                          │
    │                          │                          │
    │  Modify Fields           │                          │
    ├─────────────────────────►│                          │
    │                          │                          │
    │  Click Save Draft        │                          │
    ├─────────────────────────►│  saveDraftAction        │
    │                          ├─────────────────────────►│
    │                          │                          │
    │                          │     Success              │
    │  Draft Saved             │◄─────────────────────────┤
    │◄─────────────────────────┤                          │
    │                          │                          │
    │  Click Confirm           │                          │
    ├─────────────────────────►│  confirmExtraction      │
    │                          ├─────────────────────────►│
    │                          │                          │
    │                          │     Success              │
    │  Confirmed!              │◄─────────────────────────┤
    │◄─────────────────────────┤                          │
    │                          │                          │
```

## State Transitions

```
┌────────────────────────────────────────────────────────────┐
│                    Confirmation States                      │
└────────────────────────────────────────────────────────────┘

   PENDING                  DRAFT                  CONFIRMED
   (Initial)           (Partial Save)           (Fully Confirmed)
      │                      │                         │
      │                      │                         │
      │  Save Draft          │                         │
      ├─────────────────────►│                         │
      │                      │                         │
      │                      │  Continue Editing       │
      │                      ├─────────────┐           │
      │                      │◄────────────┘           │
      │                      │                         │
      │                      │  Confirm                │
      │                      ├────────────────────────►│
      │                      │                         │
      │  Confirm (Direct)    │                         │
      ├──────────────────────┴────────────────────────►│
      │                                                 │
      │                                                 │
      ▼                                                 ▼

   Database Status:                           Database Status:
   status = 'processing'                      status = 'validated'
   confirmation_status = 'pending'/'draft'    confirmation_status = 'confirmed'
```

## Data Flow

```
┌───────────────────────────────────────────────────────────────────┐
│                         Data Flow Diagram                          │
└───────────────────────────────────────────────────────────────────┘

   Invoice Upload
        │
        ▼
   ┌─────────────────┐
   │  AI Extraction  │
   └────────┬────────┘
            │
            ▼
   ┌─────────────────────────────────┐
   │  Database (invoices table)      │
   │  ┌───────────────────────────┐  │
   │  │ extracted_data (JSONB)    │  │
   │  │ {                         │  │
   │  │   invoice_number: "..."   │  │
   │  │   invoice_date: "..."     │  │
   │  │   line_items: [...]       │  │
   │  │   confirmation_status:    │  │
   │  │     "pending"             │  │
   │  │ }                         │  │
   │  └───────────────────────────┘  │
   └────────┬────────────────────────┘
            │
            │  getInvoiceExtractionAction
            ▼
   ┌─────────────────────────┐
   │  ExtractionPreview      │
   │  - Display fields       │
   │  - Allow editing        │
   │  - Validate input       │
   └────────┬────────────────┘
            │
            │  User confirms
            ▼
   ┌─────────────────────────┐
   │  confirmExtractionAction│
   │  - Validate schema      │
   │  - Check permissions    │
   │  - Update database      │
   └────────┬────────────────┘
            │
            ▼
   ┌─────────────────────────────────┐
   │  Database (updated)             │
   │  ┌───────────────────────────┐  │
   │  │ Status: 'validated'       │  │
   │  │ extracted_data (JSONB)    │  │
   │  │ {                         │  │
   │  │   ...confirmed data...    │  │
   │  │   confirmation_status:    │  │
   │  │     "confirmed"           │  │
   │  │   confirmed_at: "..."     │  │
   │  │   confirmed_by: "uuid"    │  │
   │  │ }                         │  │
   │  └───────────────────────────┘  │
   └────────┬────────────────────────┘
            │
            ▼
   Ready for Validation Engine
```

## Security Flow

```
┌───────────────────────────────────────────────────────────────┐
│                      Security Checks                           │
└───────────────────────────────────────────────────────────────┘

User Request
    │
    ▼
┌─────────────────────┐
│ Authentication      │  ← enhanceAction (auth: true)
│ - User logged in?   │
└─────────┬───────────┘
          │
          ▼
┌─────────────────────┐
│ Authorization       │  ← has_permission RPC
│ - Has permission?   │     (invoices.process)
│ - Account member?   │
└─────────┬───────────┘
          │
          ▼
┌─────────────────────┐
│ Input Validation    │  ← Zod Schema
│ - Valid data?       │
│ - Required fields?  │
│ - Correct formats?  │
└─────────┬───────────┘
          │
          ▼
┌─────────────────────┐
│ Status Check        │  ← Business Logic
│ - Invoice exists?   │
│ - Status valid?     │
│ - Can confirm?      │
└─────────┬───────────┘
          │
          ▼
┌─────────────────────┐
│ RLS Policies        │  ← Database Level
│ - Account isolation │
│ - Row-level access  │
└─────────┬───────────┘
          │
          ▼
    Allowed ✓
```

## Error Handling

```
┌───────────────────────────────────────────────────────────────┐
│                      Error Handling Flow                       │
└───────────────────────────────────────────────────────────────┘

Try Block
    │
    ├─► Permission Check Fails
    │   └─► Error: "You do not have permission..."
    │
    ├─► Invoice Not Found
    │   └─► Error: "Invoice not found"
    │
    ├─► Invalid Status
    │   └─► Error: "Invoice cannot be confirmed in [status] status"
    │
    ├─► Schema Validation Fails
    │   └─► Error: Field-specific validation messages
    │
    └─► Database Error
        └─► Error: "Failed to confirm extraction"
            └─► Log error details
            └─► Return user-friendly message
```

---

## Legend

```
┌─────────┐
│  Box    │  = Component, Action, or State
└─────────┘

    ▼
    │        = Flow Direction
    ▼

   ◄────►    = Bidirectional Communication

   ├───►     = One-way Flow

   ┌───┐
   │   │     = Process or Decision
   └───┘
```

---

**Diagram Version:** 1.0
**Last Updated:** November 19, 2025
**Related:** Task 5 - Invoice Extraction Confirmation Flow
