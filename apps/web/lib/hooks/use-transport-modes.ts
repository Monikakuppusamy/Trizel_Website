import { useQuery } from '@tanstack/react-query';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

export interface TransportMode {
  id: string;
  transport_mode: string;
  description: string | null;
  last_modified: string;
}

export interface TransportModeContainerMapping {
  id: string;
  transport_mode_id: string;
  container_type: string;
  container_sizes: string[] | null;
  weight_breaks: string[] | null;
  requires_size_selection: boolean;
  display_order: number | null;
  created_at: string;
  updated_at: string;
}

export function useTransportModes() {
  const supabase = useSupabase();

  return useQuery({
    queryKey: ['transport-modes'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('transport_modes')
        .select('*')
        .order('transport_mode');

      if (error) throw error;
      return data as TransportMode[];
    },
  });
}

export function useTransportModeContainerMappings(transportModeId?: string) {
  const supabase = useSupabase();

  return useQuery({
    queryKey: ['transport-mode-container-mappings', transportModeId],
    queryFn: async () => {
      if (!transportModeId) return [];

      const { data, error } = await supabase
        .from('transport_mode_container_mappings')
        .select('*')
        .eq('transport_mode_id', transportModeId)
        .order('display_order', { ascending: true });

      if (error) throw error;
      return data as TransportModeContainerMapping[];
    },
    enabled: !!transportModeId,
  });
}