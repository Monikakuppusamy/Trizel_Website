# Raw Idea: AI Token Usage Tracking (Provider-Agnostic)

## Problem Statement
We are using AI providers (currently Gemini, potentially Claude or OpenAI in the future) for extracting information from uploaded invoices. We need to track the input tokens and output tokens used by AI providers for all these tasks client-wise, so that as Trizel, we will be able to have a proper payment plan for the customers based on the usage. The system must be provider-agnostic to avoid rework when switching or adding AI providers.

## Current State
- Gemini AI is currently used in `process-invoice` Edge Function for invoice extraction
- Gemini API responses include `usageMetadata` with token information
- Future: May switch to Claude, OpenAI, or use multiple providers
- Invoices are associated with accounts via `account_id`
- There's an existing usage tracking system for other metrics (invoices_processed, users_active, etc.)
- Codebase already uses provider abstraction patterns (billing providers, analytics providers)

## Goal
Track AI provider token consumption (input and output tokens) per account/client across all providers (Gemini, Claude, OpenAI) to enable usage-based billing and payment plans. System must be extensible to support new providers without architectural changes.

## Key Questions to Answer
1. How should we abstract token extraction to support multiple providers?
2. How should we store token usage data with provider metadata (new table or extend existing usage_tracking)?
3. What granularity of tracking is needed (per invoice, daily, monthly)?
4. How should this integrate with existing billing/payment systems?
5. What reporting/analytics features are needed for clients to view their usage (with provider breakdown)?
6. How can we make the system provider-agnostic to avoid rework when switching providers?

