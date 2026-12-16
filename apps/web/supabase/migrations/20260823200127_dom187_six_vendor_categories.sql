-- dom187 · TRZ-072 · OQ-043 · the vendor category list becomes the six OQ-043 fixes: the four dom078 carries, plus a destination
-- agent or partner and an airport terminal or CFS handler.
--
-- THE RULE. OQ-043 (requirements workbook v0.3, sheet 11) fixes the vendor categories as a frozen list of six, in this order:
--   Airline · Pickup transporter · Delivery transporter · Interbranch · Destination agent or partner · Airport terminal or CFS handling.
-- dom078 made public.vendor_category a real enum with the first four (AT-COM-004, docs/01 §10). This file adds the last two, so a
-- vendor that is a destination agent or a terminal/CFS handler can be filed as what it is. Nothing else is added: there is still no
-- catch-all (`other` stays refused, as dom078 decided), and partner_vendors.category stays NOT NULL (dom015), so a vendor cannot be
-- saved without one of the six.
--
-- THE LABELS keep the spelling of the four already shipped (dom078 point 1: lower case, snake case, a short noun):
--   destination_agent    Destination agent or partner: the party that receives and delivers at the destination end.
--   terminal_handling    Airport terminal or CFS handling: the airport cargo terminal or container freight station that handles the
--                        consignment between the truck and the aircraft.
-- They are appended in OQ-043's order, so `order by category` still reads the way the requirement is written (dom078's choice).
--
-- THE SAME SET IN CODE. domestic/packages/domain/src/rateCardService.ts VENDOR_CATEGORIES is the boundary's copy of this list
-- (CreateVendorSchema, the list filter, the PLT and COM routes). domestic/packages/domain/tests/vendorCategories.test.ts reads every
-- migration, rebuilds the enum from dom078's create and every `add value` after it, and fails unless that equals VENDOR_CATEGORIES and
-- equals the six. So a seventh value added in code without a migration, or in a migration without the code, fails a test, and so
-- does any change to the six without changing that test. migrations/tests/ven_vendor_categories.test.sql asserts the same six in the
-- database itself.
--
-- EXISTING VENDORS. Unchanged: every existing row already carries one of the four, which are still four of the six, so no row is
-- reclassified and none can fail. The demo seed (domestic/scripts/seed-demo-com.sql) keeps its four vendors, one per original
-- category; it gains none, because other suites count the seeded partner network.
--
-- REVERSE. Generated (domestic/scripts/generate-reverse.py). Postgres has no DROP VALUE, so this file's own reverse cannot take the
-- two labels back off a type dom078 owns; its header declares them. The combined REVERSE.sql drops the type outright with dom078's
-- reverse, and the labels go with it. An unreferenced label costs nothing: once no vendor carries it, it changes no behaviour.
-- `if not exists` makes a re-apply a no-op.

alter type public.vendor_category add value if not exists 'destination_agent';
alter type public.vendor_category add value if not exists 'terminal_handling';

comment on type public.vendor_category is
  'OQ-043 (TRZ-072, dom187) · the six vendor categories, in OQ-043''s order: airline, pickup_transport, delivery_transport, interbranch (dom078, AT-COM-004), destination_agent (destination agent or partner), terminal_handling (airport terminal or CFS handling). A frozen list with no catch-all: a seventh needs a migration.';

comment on column public.partner_vendors.category is
  'OQ-043 · which of the six vendor categories (public.vendor_category) this partner is. Not null, so a vendor cannot be saved without one. A real enum since dom078: an unknown category is a type error at the boundary (22P02).';
