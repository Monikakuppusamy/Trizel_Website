'use server';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

const CreateShipperAccountSchema = z.object({
  companyName: z.string().min(2),
  companyDescription: z.string().min(10),
  businessRegistrationNumber: z.string().min(1),
  taxId: z.string().min(1),
  contactPhone: z.string().min(10),
  addressLine1: z.string().min(1),
  addressLine2: z.string().optional(),
  city: z.string().min(1),
  state: z.string().min(1),
  postalCode: z.string().min(1),
  country: z.string().min(1),
  selectedTierId: z.string().min(1),
  billingCycle: z.enum(['monthly', 'annual']),
  userId: z.string(),
  userEmail: z.string().email(),
});

export const createShipperAccountAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const client = getSupabaseServerClient();

    const ctx = {
      userId: user.id,
      companyName: data.companyName,
    };

    logger.info(ctx, 'Creating shipper account application');

    try {
      // Combine address fields into a single string
      const fullAddress = [
        data.addressLine1,
        data.addressLine2,
        data.city,
        data.state,
        data.postalCode,
        data.country,
      ]
        .filter(Boolean)
        .join(', ');

      // Start a transaction
      const { data: application, error: appError } = await client
        .from('shipper_account_applications')
        .insert({
          user_id: user.id,
          company_name: data.companyName,
          company_email: data.userEmail, // Using userEmail as company email
          company_description: data.companyDescription,
          business_registration_number: data.businessRegistrationNumber,
          tax_id: data.taxId,
          contact_phone: data.contactPhone,
          contact_address: fullAddress,
          company_phone: data.contactPhone, // Also map to company_phone if it exists
          selected_tier_id: data.selectedTierId,
          billing_cycle: data.billingCycle,
          application_status: 'draft',
          application_data: {
            email: data.userEmail,
            submitted_at: new Date().toISOString(),
            address_components: {
              addressLine1: data.addressLine1,
              addressLine2: data.addressLine2,
              city: data.city,
              state: data.state,
              postalCode: data.postalCode,
              country: data.country,
            },
          },
        })
        .select()
        .single();

      if (appError) {
        logger.error(
          { ...ctx, error: appError },
          'Failed to create application',
        );
        throw appError;
      }

      // Submit the application immediately
      const { error: submitError } = await client
        .from('shipper_account_applications')
        .update({
          application_status: 'submitted',
          submitted_at: new Date().toISOString(),
        })
        .eq('id', application.id);

      if (submitError) {
        logger.error(
          { ...ctx, error: submitError },
          'Failed to submit application',
        );
        throw submitError;
      }

      logger.info(
        { ...ctx, applicationId: application.id },
        'Shipper account application submitted successfully',
      );

      // TODO: Send email notification to admins about new application
      // TODO: Send confirmation email to user

      return {
        success: true,
        applicationId: application.id,
      };
    } catch (error) {
      logger.error(
        { ...ctx, error },
        'Error creating shipper account application',
      );

      return {
        success: false,
        error: 'Failed to submit application. Please try again.',
      };
    }
  },
  {
    auth: true,
    schema: CreateShipperAccountSchema,
  },
);
