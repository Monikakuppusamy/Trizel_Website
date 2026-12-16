# InAudit Development Roadmap

## ✅ Completed
- [x] Database schema design with multi-tenant architecture
- [x] RBAC system with 5 invoice-specific roles
- [x] Row Level Security (RLS) policies for all tables
- [x] Utility functions for invoice processing
- [x] Email ingestion setup framework
- [x] Audit trail system

## 🚧 Next Steps

### Phase 1A: Core Dashboard (Week 1-2)
1. **Team Account Setup**
   - Create team account selection/creation flow
   - Set up email ingestion for team
   - Basic team settings page

2. **Invoice Dashboard**
   - Invoice list view with filters
   - Invoice detail view
   - Status indicators and summary cards
   - Basic upload functionality

3. **Rate Card Management**
   - Rate card list/creation forms
   - Carrier and service type management
   - Lane pair configuration

### Phase 1B: Processing Engine (Week 3-4)
4. **Invoice Processing**
   - Email ingestion listener service
   - PDF/Excel parsing for invoice data
   - Automatic rate card matching
   - Discrepancy detection

5. **Validation Workflow**
   - Manual review interface
   - Approve/dispute functionality
   - Comment and note system
   - Export reports (Excel/PDF)

### Phase 1C: Polish & Testing (Week 5)
6. **Testing & Documentation**
   - Component testing
   - User workflow testing
   - Documentation
   - Deployment preparation

## 🎯 Immediate Next Action

Run the database setup:
```bash
chmod +x setup-inaudit-db.sh
./setup-inaudit-db.sh
```

Then we'll start building:
1. Team account selection page
2. Invoice dashboard
3. Basic CRUD operations

## 📋 Technical Architecture Summary

**Database**: PostgreSQL with RLS for multi-tenancy
**Auth**: Supabase Auth with team accounts
**Frontend**: Next.js 15 + React 19 + Tailwind CSS
**Backend**: Supabase + Server Actions
**File Storage**: Supabase Storage for invoice documents
**Email**: Email listener service for invoice ingestion

**RBAC Roles**:
- `owner`: Full access (inherited from Makerkit)
- `invoice_admin`: Full invoice management
- `invoice_approver`: Can approve/dispute invoices
- `invoice_processor`: Can process/validate invoices  
- `invoice_viewer`: Read-only access

Ready to start building your first InAudit dashboard component!
