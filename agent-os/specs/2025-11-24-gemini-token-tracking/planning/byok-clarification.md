# BYOK Clarification: Per-Account API Keys

## Purpose

The per-account API key feature is **NOT** for clients to bring their own keys and pay providers directly. Instead, it's for **Trizel's usage isolation and cost optimization**.

## How It Works

### Scenario: High-Usage Client

1. **Client uses many invoices** → High token usage
2. **Super admin registers new API key** with provider (Gemini/Claude/OpenAI) specifically for that client
3. **Super admin configures the key** for that client account in Trizel admin panel
4. **Trizel uses that dedicated key** when processing invoices for that client
5. **Usage is isolated** in provider's dashboard - Trizel can see exactly how much that client is using
6. **Trizel still bills the client** for token usage (billing doesn't change)
7. **Trizel benefits** from:
   - Better usage tracking per client in provider dashboards
   - Potential volume discounts or better rates
   - Cost optimization through organized usage
   - Clear attribution of costs per client

## Key Points

✅ **Trizel always bills clients** - regardless of which API key is used
✅ **Super admin only** - team admins/clients cannot configure keys
✅ **Usage isolation** - separate keys allow monitoring per client in provider dashboards
✅ **Cost optimization** - helps Trizel reduce platform costs through better organization
❌ **NOT for client billing** - clients don't pay providers directly
❌ **NOT BYOK in traditional sense** - clients don't bring their own keys

## Example Use Case

**Before:**
- All clients use Trizel's platform API key
- Trizel sees total usage but can't attribute costs to specific high-usage clients
- Hard to optimize costs or negotiate better rates

**After:**
- Super admin creates dedicated Gemini API key for "Client ABC" (high invoice volume)
- All of Client ABC's invoices use that dedicated key
- Trizel can see Client ABC's usage in Gemini dashboard
- Trizel still bills Client ABC for tokens
- Trizel can better track costs and optimize billing

## Implementation Notes

- Keys are registered by Trizel (super admin), not by clients
- Keys are Trizel's keys, just dedicated to specific accounts
- Billing logic remains the same - Trizel bills clients
- This is purely for Trizel's operational cost optimization

