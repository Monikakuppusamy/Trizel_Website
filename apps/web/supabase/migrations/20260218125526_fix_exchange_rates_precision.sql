/*
 * -------------------------------------------------------
 * Migration: Fix exchange_rates precision
 * The rate column was DECIMAL(10,6) which overflows for currencies
 * like VND (~24500) and IDR (~15700). Increase to DECIMAL(18,10)
 * for ample precision across all currency pairs.
 * -------------------------------------------------------
 */

ALTER TABLE public.exchange_rates
  ALTER COLUMN rate TYPE decimal(18,10);
