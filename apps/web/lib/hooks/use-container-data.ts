import { useQuery } from '@tanstack/react-query';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

export function useContainerSizes() {
  const supabase = useSupabase();

  return useQuery({
    queryKey: ['container-sizes'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('container_sizes')
        .select('*')
        .order('size_code');

      if (error) throw error;
      return data;
    },
  });
}

export function useContainerTypes() {
  const supabase = useSupabase();

  return useQuery({
    queryKey: ['container-types'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('container_types')
        .select('*')
        .order('container_type');

      if (error) throw error;
      return data;
    },
  });
}