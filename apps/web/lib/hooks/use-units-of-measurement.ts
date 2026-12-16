import { useQuery } from '@tanstack/react-query';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

export type UOMType = 'CONTAINER' | 'VOLUME' | 'WEIGHT' | 'DIMENSION' | 'PIECE' | 'TIME' | 'PERCENTAGE';

export interface UnitOfMeasurement {
  id: string;
  uom_code: string;
  uom_name: string;
  description: string | null;
  uom_type: UOMType;
  base_unit: string | null;
  conversion_factor: number;
  is_active: boolean;
}

/**
 * Hook to fetch units of measurement from the database
 * @param uomType - Optional filter by UOM type (CONTAINER, VOLUME, WEIGHT, etc.)
 */
export function useUnitsOfMeasurement(uomType?: UOMType) {
  const supabase = useSupabase();

  return useQuery({
    queryKey: ['units-of-measurement', uomType],
    queryFn: async () => {
      let query = supabase
        .from('units_of_measurement')
        .select('*')
        .eq('is_active', true)
        .order('uom_type', { ascending: true })
        .order('uom_code', { ascending: true });

      if (uomType) {
        query = query.eq('uom_type', uomType);
      }

      const { data, error } = await query;

      if (error) {
        console.error('Error fetching units of measurement:', error);
        throw error;
      }

      return data as UnitOfMeasurement[];
    },
    staleTime: 5 * 60 * 1000, // 5 minutes - UOMs rarely change
  });
}

/**
 * Hook to get UOM options formatted for select components
 */
export function useUOMOptions(uomType?: UOMType) {
  const { data: uoms, isLoading, error } = useUnitsOfMeasurement(uomType);

  const options = uoms?.map((uom) => ({
    value: uom.uom_code,
    label: `${uom.uom_code} - ${uom.uom_name}`,
    description: uom.description,
    type: uom.uom_type,
  })) ?? [];

  // Group options by type for better organization
  const groupedOptions = uoms?.reduce((acc, uom) => {
    const type = uom.uom_type;
    if (!acc[type]) {
      acc[type] = [];
    }
    acc[type]!.push({
      value: uom.uom_code,
      label: `${uom.uom_code} - ${uom.uom_name}`,
      description: uom.description,
    });
    return acc;
  }, {} as Record<string, Array<{ value: string; label: string; description: string | null }>>) ?? {};

  return {
    options,
    groupedOptions,
    isLoading,
    error,
  };
}
