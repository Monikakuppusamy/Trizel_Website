-- TRZ-WEB-OPS · 031 · the house_records columns the ops desktop writes
--
-- lr_date      docs/01 §6.2 header "LR date" (docs/pre-alert-template.md cites it; docs/15 row 1 lists it
--              as absent). The calendar date ops raised the LR, in the tenant's own calendar: it is what
--              prints on the document and what the LR number's {yy} is derived from (032).
-- pickup_date  the planned pickup date carried over from the booking (030). The actual instant the driver
--              confirmed is picked_up_at (050); the two are deliberately different columns.
-- closed_at    projection of the CloseLR command (invoiced -> closed). The event is the record; this is
--              the column the board and reports read.
--
-- Column adds only. RLS (four policies), grants and indexes on house_records are unchanged and cover the
-- new columns; migrations/tests/ops_desktop_isolation.test.sql checks they exist.

alter table public.house_records add column if not exists lr_date     date not null default current_date;
alter table public.house_records add column if not exists pickup_date date;
alter table public.house_records add column if not exists closed_at   timestamptz;

comment on column public.house_records.lr_date is
  'LR date (docs/01 §6.2 header). Set by CreateDraftLR; defaults to the creation day. Drives {yy} in the LR number.';
comment on column public.house_records.pickup_date is
  'Planned pickup date from the booking. Not the confirmed instant: that is picked_up_at (050).';
comment on column public.house_records.closed_at is
  'When CloseLR moved the LR to closed. Null until then.';
