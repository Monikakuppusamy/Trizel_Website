import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

export type AccountApplicationStatus = 
  | 'draft' 
  | 'submitted' 
  | 'documents_pending' 
  | 'under_review' 
  | 'approved' 
  | 'rejected' 
  | 'abandoned';

export interface ShipperApplication {
  id: string;
  user_id: string;
  company_name: string;
  company_email: string;
  company_description?: string;
  business_registration_number?: string;
  tax_id?: string;
  contact_phone?: string;
  contact_address?: string;
  selected_tier_id?: string;
  billing_cycle?: 'monthly' | 'annual';
  application_status: AccountApplicationStatus;
  submitted_at?: string;
  reviewed_by?: string;
  reviewed_at?: string;
  review_notes?: string;
  created_at: string;
  updated_at: string;
  user?: {
    id: string;
    email: string;
    raw_user_meta_data: any;
  };
  pricing_tier?: {
    id: string;
    tier_name: string;
    display_name: string;
    monthly_price: number;
    annual_price: number;
  };
  documents?: Array<{
    id: string;
    document_type: string;
    document_name: string;
    status: string;
    created_at: string;
  }>;
}

export interface LspApplication {
  id: string;
  applicant_user_id: string;
  company_name: string;
  company_email: string;
  company_website?: string;
  company_phone?: string;
  company_address?: string;
  tax_id?: string;
  service_types?: string[];
  coverage_regions?: string[];
  certifications?: string[];
  requested_pricing_tier_id?: string;
  status: AccountApplicationStatus;
  submitted_at?: string;
  reviewed_by?: string;
  reviewed_at?: string;
  rejection_reason?: string;
  created_at: string;
  updated_at: string;
  user?: {
    id: string;
    email: string;
    raw_user_meta_data: any;
  };
  pricing_tier?: {
    id: string;
    tier_name: string;
    display_name: string;
    monthly_price: number;
    annual_price: number;
  };
  documents?: Array<{
    id: string;
    document_type: string;
    document_name: string;
    status: string;
    created_at: string;
  }>;
}

export async function getAccountApplications(status?: AccountApplicationStatus) {
  const adminClient = getSupabaseServerAdminClient();
  
  // Build the query for shipper applications
  let shipperQuery = adminClient
    .from('shipper_account_applications')
    .select(`
      *,
      pricing_tier:selected_tier_id (
        id,
        tier_name,
        display_name,
        monthly_price,
        annual_price
      ),
      documents:account_documents!shipper_application_id (
        id,
        document_type,
        document_name,
        status,
        created_at
      )
    `)
    .order('submitted_at', { ascending: false, nullsFirst: false });

  // Build the query for LSP applications
  let lspQuery = adminClient
    .from('lsp_account_applications')
    .select(`
      *,
      pricing_tier:requested_pricing_tier_id (
        id,
        tier_name,
        display_name,
        monthly_price,
        annual_price
      ),
      documents:account_documents!lsp_application_id (
        id,
        document_type,
        document_name,
        status,
        created_at
      )
    `)
    .order('submitted_at', { ascending: false, nullsFirst: false });

  // Filter by status if provided
  if (status) {
    shipperQuery = shipperQuery.eq('application_status', status);
    lspQuery = lspQuery.eq('status', status);
  }

  // Execute both queries
  const [shipperResult, lspResult] = await Promise.all([
    shipperQuery,
    lspQuery
  ]);

  if (shipperResult.error) {
    console.error('Error fetching shipper applications:', shipperResult.error);
  }

  if (lspResult.error) {
    console.error('Error fetching LSP applications:', lspResult.error);
  }

  // Combine and sort by submission date
  const shipperApplications = (shipperResult.data || []) as ShipperApplication[];
  const lspApplications = (lspResult.data || []) as LspApplication[];
  
  // Fetch user data separately for each application from auth.users
  const shipperUserIds = shipperApplications.map(app => app.user_id).filter(Boolean);
  const lspUserIds = lspApplications.map(app => app.applicant_user_id).filter(Boolean);
  const allUserIds = [...new Set([...shipperUserIds, ...lspUserIds])];
  
  if (allUserIds.length > 0) {
    const { data: { users } } = await adminClient.auth.admin.listUsers({
      page: 1,
      perPage: 1000
    });
    
    // Filter to only the users we need
    const relevantUsers = users?.filter(u => allUserIds.includes(u.id)) || [];
      
    // Map user data to applications
    if (relevantUsers.length > 0) {
      shipperApplications.forEach(app => {
        const user = relevantUsers.find(u => u.id === app.user_id);
        if (user) {
          app.user = {
            id: user.id,
            email: user.email || '',
            raw_user_meta_data: user.user_metadata || {}
          };
        }
      });
      
      lspApplications.forEach(app => {
        const user = relevantUsers.find(u => u.id === app.applicant_user_id);
        if (user) {
          app.user = {
            id: user.id,
            email: user.email || '',
            raw_user_meta_data: user.user_metadata || {}
          };
        }
      });
    }
  }

  return {
    shipperApplications,
    lspApplications,
    allApplications: [...shipperApplications, ...lspApplications].sort((a, b) => {
      const dateA = new Date(a.submitted_at || a.created_at).getTime();
      const dateB = new Date(b.submitted_at || b.created_at).getTime();
      return dateB - dateA;
    })
  };
}

/**
 * The application was decided (or moved out of review) by someone else first: a second reviewer, a double click or a
 * stale tab (TRZ-528). The review action returns this message to the screen instead of throwing it, because Next.js
 * hides a server action's error message in production.
 */
export class ApplicationNotOpenError extends Error {
  constructor() {
    super('This application is no longer open for review; it may have been reviewed already. Reload the page.');
    this.name = 'ApplicationNotOpenError';
  }
}

export async function updateApplicationStatus(
  applicationType: 'shipper' | 'lsp',
  applicationId: string,
  status: AccountApplicationStatus,
  reviewNotes?: string,
  options: {
    /** The reason shown to the applicant on a rejection (TRZ-528); stored in `rejection_reason`. */
    rejectionReason?: string;
    /**
     * Change the status only if it is currently one of these (TRZ-528). The check is part of the update itself, so
     * two reviewers acting at once cannot both decide the same application; zero rows updated throws.
     */
    onlyFrom?: AccountApplicationStatus[];
    /**
     * The super admin who reviewed it (TRZ-528). The service-role client has no signed-in user, so
     * `adminClient.auth.getUser()` always left `reviewed_by` empty; the caller passes the admin's id instead.
     */
    reviewedBy?: string;
  } = {},
) {
  const adminClient = getSupabaseServerAdminClient();
  
  const table = applicationType === 'shipper' 
    ? 'shipper_account_applications' 
    : 'lsp_account_applications';
    
  const statusField = applicationType === 'shipper' 
    ? 'application_status' 
    : 'status';

  const updateData = {
    [statusField]: status,
    reviewed_by: options.reviewedBy ?? null,
    reviewed_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  } as any;

  if (reviewNotes) {
    updateData.review_notes = reviewNotes;
  }

  if (options.rejectionReason) {
    updateData.rejection_reason = options.rejectionReason;
  }

  let query = adminClient.from(table).update(updateData).eq('id', applicationId);
  if (options.onlyFrom) {
    query = query.in(statusField, options.onlyFrom);
  }

  const { data: updated, error } = await query.select('id');

  if (error) {
    console.error(`Error updating ${applicationType} application:`, error);
    throw error;
  }

  if (options.onlyFrom && (updated ?? []).length === 0) {
    throw new ApplicationNotOpenError();
  }

  return { success: true };
}