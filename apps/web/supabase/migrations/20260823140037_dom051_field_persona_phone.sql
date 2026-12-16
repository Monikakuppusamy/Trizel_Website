-- 051 · DEC-19 (22 Aug 2026): field staff sign in with a mobile number and a one-time code.
-- Demo-only table (field_personas is replaced by Supabase Auth in production, T-1602); the phone
-- column lets the demo API resolve a persona from a phone number. Unique per account, nullable.
alter table public.field_personas add column if not exists phone text;
create unique index if not exists field_personas_account_phone_uq
  on public.field_personas (account_id, phone) where phone is not null;
comment on column public.field_personas.phone is 'E.164 mobile number for the demo OTP sign-in (DEC-19). Production uses Supabase phone auth.';
