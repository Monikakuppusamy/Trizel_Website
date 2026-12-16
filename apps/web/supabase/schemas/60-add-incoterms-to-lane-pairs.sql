/*
 * -------------------------------------------------------
 * Section: Add Incoterms to Lane Pairs
 * Add Incoterms support at the lane pair level
 * -------------------------------------------------------
 */

-- Add incoterms_id to lane_pairs table
alter table public.lane_pairs
add column if not exists incoterms_id uuid references public.inco_terms(id);

-- Add index for performance
create index if not exists idx_lane_pairs_incoterms on public.lane_pairs(incoterms_id);

-- Add comment
comment on column public.lane_pairs.incoterms_id is 'Reference to the Incoterms for this lane pair';

-- Seed common Incoterms if not already present
insert into public.inco_terms (incoterm_code, description)
values 
    ('EXW', 'Ex Works - The seller makes the goods available at their premises'),
    ('FCA', 'Free Carrier - The seller delivers the goods to the carrier specified by the buyer'),
    ('CPT', 'Carriage Paid To - The seller pays for carriage to the named destination'),
    ('CIP', 'Carriage and Insurance Paid to - The seller pays for carriage and insurance to the named destination'),
    ('DAP', 'Delivered at Place - The seller delivers when the goods are placed at the disposal of the buyer at the named destination'),
    ('DPU', 'Delivered at Place Unloaded - The seller delivers and unloads the goods at the named destination'),
    ('DDP', 'Delivered Duty Paid - The seller pays for all transportation costs and bears all risks until the goods are delivered'),
    ('FAS', 'Free Alongside Ship - The seller delivers when the goods are placed alongside the vessel'),
    ('FOB', 'Free on Board - The seller delivers the goods on board the vessel'),
    ('CFR', 'Cost and Freight - The seller pays for carriage to the named port of destination'),
    ('CIF', 'Cost, Insurance and Freight - The seller pays for carriage and insurance to the named port of destination')
on conflict (incoterm_code) do update
set description = excluded.description; 