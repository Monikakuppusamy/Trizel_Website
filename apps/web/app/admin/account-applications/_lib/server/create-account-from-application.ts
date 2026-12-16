import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

export async function createAccountFromApplication(
  applicationType: 'shipper' | 'lsp',
  applicationId: string,
  /** The approving super admin (TRZ-528): the service-role client has no signed-in user to read it from. */
  reviewedBy?: string,
) {
  const adminClient = getSupabaseServerAdminClient();
  
  // Get application details
  const table = applicationType === 'shipper' 
    ? 'shipper_account_applications' 
    : 'lsp_account_applications';
    
  const userIdField = applicationType === 'shipper' ? 'user_id' : 'applicant_user_id';
  
  const { data: application, error: fetchError } = await adminClient
    .from(table)
    .select('*')
    .eq('id', applicationId)
    .single();

  if (fetchError || !application) {
    throw new Error('Application not found');
  }

  // Cast to any for flexible field access on union type
  const app = application as any;

  // Check if account was already created
  // For LSP applications, check created_lsp_account_id field
  // For shipper applications, check created_account_id field or application_data
  let createdAccountId = null;

  if (applicationType === 'lsp' && app.created_lsp_account_id) {
    createdAccountId = app.created_lsp_account_id;
  } else if (applicationType === 'shipper' && app.created_account_id) {
    createdAccountId = app.created_account_id;
  } else if (app.application_data?.created_account_id) {
    createdAccountId = app.application_data.created_account_id;
  }
  
  if (createdAccountId) {
    console.log('Account already created for this application:', createdAccountId);
    const { data: existingAccount } = await adminClient
      .from('accounts')
      .select('*')
      .eq('id', createdAccountId)
      .single();
    
    if (existingAccount) {
      return existingAccount;
    }
  }

  // Create the team account
  // Note: We don't set email for team accounts as emails are unique and already used by personal accounts
  const { data: account, error: accountError } = await adminClient
    .from('accounts')
    .insert({
      name: app.company_name,
      is_personal_account: false,
      account_type: applicationType,
      primary_owner_user_id: app[userIdField],
      public_data: {
        company_email: app.company_email, // Store in public_data instead
        tax_id: app.tax_id,
        business_registration_number: app.business_registration_number || null,
        contact_phone: app.contact_phone,
        contact_address: app.contact_address,
        ...(applicationType === 'lsp' && {
          service_types: app.service_types,
          coverage_regions: app.coverage_regions,
          certifications: app.certifications,
        })
      }
    })
    .select()
    .single();

  if (accountError || !account) {
    console.error('Error creating account:', accountError);
    throw new Error('Failed to create account');
  }

  // Create owner membership so the user can access the account
  const { error: membershipError } = await adminClient
    .from('accounts_memberships')
    .insert({
      account_id: account.id,
      user_id: app[userIdField],
      account_role: 'owner',
    });

  if (membershipError) {
    console.error('Error creating owner membership:', membershipError);
  }

  // Get pricing tier ID if selected
  const pricingTierId = applicationType === 'shipper'
    ? app.selected_tier_id
    : app.requested_pricing_tier_id;

  // Update the application with the created account ID in application_data
  const { data: currentApp } = await adminClient
    .from(table)
    .select('application_data')
    .eq('id', applicationId)
    .single();

  const updatedApplicationData = {
    ...((currentApp as any)?.application_data || {}),
    created_account_id: account.id,
    account_created_at: new Date().toISOString()
  };

  const { error: updateError } = await adminClient
    .from(table)
    .update({ 
      application_data: updatedApplicationData,
      updated_at: new Date().toISOString()
    })
    .eq('id', applicationId);

  if (updateError) {
    console.error('Error updating application with account ID:', updateError);
  }

  // Create subscription request for manual billing setup
  if (pricingTierId) {
    // First check if subscription request already exists
    const { data: existingSubRequest } = await adminClient
      .from('subscription_requests')
      .select('id, status')
      .eq('account_id', account.id)
      .single();
    
    if (!existingSubRequest) {
      const { error: subRequestError } = await adminClient
        .from('subscription_requests')
        .insert({
          account_id: account.id,
          pricing_tier_id: pricingTierId,
          plan_interval: applicationType === 'shipper' && app.billing_cycle
            ? app.billing_cycle === 'monthly' ? 'month' : 'year'
            : 'month',
          requested_by: app[userIdField],
          status: 'approved',
          reviewed_by: reviewedBy ?? null,
          reviewed_at: new Date().toISOString(),
          review_notes: 'Auto-approved with account creation',
          metadata: {
            fromApplication: true,
            applicationType,
            applicationId
          }
        });

      if (subRequestError) {
        console.error('Error creating subscription request:', subRequestError);
      }
    } else if (existingSubRequest.status === 'pending') {
      // If there's a pending request, approve it
      const { error: updateError } = await adminClient
        .from('subscription_requests')
        .update({
          status: 'approved',
          reviewed_by: reviewedBy ?? null,
          reviewed_at: new Date().toISOString(),
          review_notes: 'Approved with application approval'
        })
        .eq('id', existingSubRequest.id);
        
      if (updateError) {
        console.error('Error approving existing subscription request:', updateError);
      }
    }
  }

  return account;
}