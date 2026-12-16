-- Script to set manual billing provider
-- Run this after migrations to avoid enum transaction issues

-- Check current billing provider
SELECT billing_provider FROM public.config;

-- Update to manual billing
UPDATE public.config 
SET billing_provider = 'manual';

-- Verify the update
SELECT billing_provider FROM public.config;