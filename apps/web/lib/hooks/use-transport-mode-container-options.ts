import { useQuery } from '@tanstack/react-query';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

export interface ContainerTypeOption {
  id: string;
  container_type: string;
  description: string | null;
  is_active: boolean;
  requiresSize?: boolean;
  allowedSizes?: string[];
}

export interface ContainerSizeOption {
  id: string;
  container_size: string;
  size_code: string;
  description: string | null;
  is_active: boolean;
}

export interface ContainerOptions {
  containerTypes: ContainerTypeOption[];
  containerSizes: ContainerSizeOption[];
  weightBreaks: { id: string; name: string; weight_kg: number }[];
  containerTypeMapping: Record<string, { sizes: ContainerSizeOption[]; weightBreaks?: any[] }>;
}

export function useTransportModeContainerOptions(transportModeId?: string) {
  const supabase = useSupabase();

  return useQuery({
    queryKey: ['transport-mode-container-options', transportModeId],
    queryFn: async (): Promise<ContainerOptions> => {
      if (!transportModeId) {
        return {
          containerTypes: [],
          containerSizes: [],
          weightBreaks: [],
          containerTypeMapping: {}
        };
      }

      try {
        // Use the same RPC function as rate cards
        const { data, error } = await supabase
          .rpc('get_transport_mode_container_options', {
            p_transport_mode_id: transportModeId
          });

        if (error) {
          console.error('Error fetching transport mode container options:', error);
          return {
            containerTypes: [],
            containerSizes: [],
            weightBreaks: [],
            containerTypeMapping: {}
          };
        }

        if (!data || data.length === 0) {
          return {
            containerTypes: [],
            containerSizes: [],
            weightBreaks: [],
            containerTypeMapping: {}
          };
        }

        // Get the actual UUIDs from container_types table
        const containerTypeStrings = data.map(item => item.container_type);
        const { data: containerTypesData, error: containerTypesError } = await supabase
          .from('container_types')
          .select('id, container_type, description')
          .in('container_type', containerTypeStrings as any);

        if (containerTypesError) {
          console.error('Error fetching container types:', containerTypesError);
          return {
            containerTypes: [],
            containerSizes: [],
            weightBreaks: [],
            containerTypeMapping: {}
          };
        }

        // Create a mapping from container_type string to UUID
        const containerTypeIdMap = new Map();
        containerTypesData?.forEach(ct => {
          containerTypeIdMap.set(ct.container_type, ct.id);
        });

        // The RPC function returns container types with full size details
        // Now map to the actual UUIDs from container_types table
        const containerTypesDataWithIds = data.map(item => {
          const actualId = containerTypeIdMap.get(item.container_type);

          return {
            id: actualId || item.container_type, // Use actual UUID or fallback to string
            container_type: item.container_type,
            description: null,
            is_active: true,
            requires_size_selection: item.requires_size,
            container_sizes: item.container_sizes || [],
            weight_breaks: item.weight_breaks
          };
        });
        
        // Extract all unique container sizes from the response
        const allSizesMap = new Map<string, ContainerSizeOption>();
        data.forEach(item => {
          if (item.container_sizes && Array.isArray(item.container_sizes)) {
            item.container_sizes.forEach((size: any) => {
              if (!allSizesMap.has(size.id)) {
                allSizesMap.set(size.id, {
                  id: size.id,
                  container_size: size.description || size.code,
                  size_code: size.code,
                  description: size.description,
                  is_active: true
                });
              }
            });
          }
        });
        
        const containerSizesData = Array.from(allSizesMap.values());
        const weightBreaksData: { id: string; name: string; weight_kg: number }[] = [];

        // Create container type mapping
        const containerTypeMapping: Record<string, { sizes: ContainerSizeOption[]; weightBreaks?: any[] }> = {};
        
        // Process container types with their metadata
        const containerTypes = containerTypesDataWithIds.map((ct: any) => {
          const mapping = {
            sizes: [] as ContainerSizeOption[],
            weightBreaks: ct.weight_breaks || []
          };

          // If this container type has specific sizes, map them
          if (ct.container_sizes && ct.container_sizes.length > 0) {
            mapping.sizes = ct.container_sizes.map((size: any) => ({
              id: size.id,
              container_size: size.description || size.code,
              size_code: size.code,
              description: size.description,
              is_active: true
            }));
          }

          containerTypeMapping[ct.id] = mapping;

          return {
            ...ct,
            requiresSize: ct.requires_size_selection !== false,
            allowedSizes: ct.container_sizes ? ct.container_sizes.map((s: any) => s.id) : []
          };
        });

        return {
          containerTypes,
          containerSizes: containerSizesData,
          weightBreaks: weightBreaksData,
          containerTypeMapping
        };
      } catch (error) {
        console.error('Unexpected error fetching container options:', error);
        return {
          containerTypes: [],
          containerSizes: [],
          weightBreaks: [],
          containerTypeMapping: {}
        };
      }
    },
    enabled: !!transportModeId,
  });
}