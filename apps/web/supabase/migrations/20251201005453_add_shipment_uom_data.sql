-- =====================================================
-- ADD SHIPMENT UOM DATA
-- Insert Per BL / Per Shipment UOMs using the SHIPMENT enum value
-- =====================================================

INSERT INTO public.units_of_measurement (uom_code, uom_name, description, uom_type, conversion_factor)
VALUES
    ('BL', 'Per Bill of Lading', 'Charge applied per Bill of Lading', 'SHIPMENT', 1.0),
    ('SHPT', 'Per Shipment', 'Charge applied per shipment', 'SHIPMENT', 1.0),
    ('CNSGN', 'Per Consignment', 'Charge applied per consignment', 'SHIPMENT', 1.0)
ON CONFLICT (uom_code) DO NOTHING;
