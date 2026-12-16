import { useQuery } from '@tanstack/react-query';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

export interface ChargeCode {
  id: string;
  charge_code: number;
  charge_name: string;
  charge_display_name: string | null;
  description: string | null;
  unit_of_measurement: string | null;
  segment: string | null;
  category: string | null;
  sub_category: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
  is_standard: boolean;
  applicable_modes: string[] | null;
  display_order: number;
}

export function useChargeCodes(transportModeId?: string) {
  const supabase = useSupabase();

  return useQuery({
    queryKey: ['charge-codes', transportModeId],
    queryFn: async () => {
      let query = supabase
        .from('charge_codes')
        .select('*')
        .eq('is_active', true)
        .order('display_order', { ascending: true })
        .order('charge_code', { ascending: true });

      // Since applicable_modes are empty arrays, we need to adjust our filtering
      // We'll show all charge codes when applicable_modes is empty
      if (transportModeId) {
        // Check if applicable_modes contains the transport mode ID OR if it's empty/null
        query = query.or(
          `applicable_modes.cs.{${transportModeId}},applicable_modes.eq.{}`
        );
      }

      const { data, error } = await query;

      if (error) {
        throw error;
      }

      return data as ChargeCode[];
    },
  });
}