# Provider Abstraction Architecture

## Overview

The token tracking system is designed to be provider-agnostic, allowing support for multiple AI providers (Gemini, Claude, OpenAI) without requiring architectural changes when switching or adding providers.

## Design Pattern

Follow the existing provider abstraction pattern used in the codebase:
- **Billing Providers**: `packages/billing/gateway/src/server/services/billing-gateway/`
- **Analytics Providers**: `packages/analytics/src/analytics-manager.ts`
- **Registry Pattern**: `packages/shared/src/registry/index.ts`

## Architecture Components

### 1. Provider Enum

```sql
CREATE TYPE ai_provider AS ENUM ('gemini', 'claude', 'openai');
```

**Extensibility**: To add a new provider, simply add to the enum:
```sql
ALTER TYPE ai_provider ADD VALUE 'anthropic';
ALTER TYPE ai_provider ADD VALUE 'cohere';
```

### 2. Token Extractor Interface

```typescript
interface TokenExtractor {
  extractTokens(response: unknown): {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  } | null;
  
  getProvider(): 'gemini' | 'claude' | 'openai';
}
```

### 3. Provider-Specific Extractors

**GeminiTokenExtractor**
```typescript
class GeminiTokenExtractor implements TokenExtractor {
  extractTokens(response: GeminiResponse) {
    const usage = response.usageMetadata;
    return {
      inputTokens: usage.promptTokenCount,
      outputTokens: usage.candidatesTokenCount,
      totalTokens: usage.totalTokenCount,
    };
  }
  
  getProvider() { return 'gemini'; }
}
```

**ClaudeTokenExtractor** (when implemented)
```typescript
class ClaudeTokenExtractor implements TokenExtractor {
  extractTokens(response: ClaudeResponse) {
    // Extract from Claude's response structure
    // Structure TBD when Claude is integrated
  }
  
  getProvider() { return 'claude'; }
}
```

**OpenAITokenExtractor** (when implemented)
```typescript
class OpenAITokenExtractor implements TokenExtractor {
  extractTokens(response: OpenAIResponse) {
    // Extract from OpenAI's usage object
    // Structure TBD when OpenAI is integrated
  }
  
  getProvider() { return 'openai'; }
}
```

### 4. Provider Factory/Registry

```typescript
class TokenExtractorFactory {
  private extractors = new Map<AiProvider, TokenExtractor>();
  
  register(provider: AiProvider, extractor: TokenExtractor) {
    this.extractors.set(provider, extractor);
  }
  
  getExtractor(provider: AiProvider): TokenExtractor {
    const extractor = this.extractors.get(provider);
    if (!extractor) {
      throw new Error(`No extractor registered for provider: ${provider}`);
    }
    return extractor;
  }
}

// Initialize with default providers
const factory = new TokenExtractorFactory();
factory.register('gemini', new GeminiTokenExtractor());
// Add more as needed: factory.register('claude', new ClaudeTokenExtractor());
```

### 5. Usage in Edge Functions

```typescript
// In process-invoice/index.ts
const provider = await getConfiguredProvider(accountId); // From config table
const extractor = tokenExtractorFactory.getExtractor(provider);
const apiResponse = await callAIProvider(provider, ...);

const tokens = extractor.extractTokens(apiResponse);
if (tokens) {
  await storeTokenUsage({
    invoiceId,
    accountId,
    provider: extractor.getProvider(),
    ...tokens,
    modelName: getModelName(provider),
  });
}
```

## Database Schema

### ai_token_usage Table

```sql
CREATE TABLE ai_token_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID REFERENCES invoices(id),
  account_id UUID REFERENCES accounts(id),
  provider ai_provider NOT NULL,  -- Provider field
  input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  total_tokens INTEGER NOT NULL,
  model_name TEXT NOT NULL,
  processing_timestamp TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL,
  source TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

### usage_tracking Aggregation

```sql
-- Aggregate across all providers
INSERT INTO usage_tracking (account_id, metric_type, quantity, ...)
SELECT 
  account_id,
  'ai_total_tokens'::usage_metric_type,
  SUM(total_tokens),
  ...
FROM ai_token_usage
WHERE period_start = ...
GROUP BY account_id;

-- Or aggregate by provider (if needed)
SELECT 
  provider,
  SUM(total_tokens) as tokens
FROM ai_token_usage
WHERE account_id = ...
GROUP BY provider;
```

## Benefits of This Architecture

1. **No Rework**: Adding a new provider only requires:
   - Adding provider to enum
   - Creating extractor class
   - Registering in factory
   - No changes to database schema, UI, or billing logic

2. **Multi-Provider Support**: Can track usage across multiple providers simultaneously

3. **Provider Comparison**: Can compare costs and usage across providers

4. **Easy Migration**: Can switch providers without changing tracking infrastructure

5. **Consistent Pattern**: Follows existing provider abstraction patterns in codebase

## Migration Path

When switching from Gemini to Claude (or adding Claude):

1. **Add Provider to Enum**:
   ```sql
   ALTER TYPE ai_provider ADD VALUE 'claude';
   ```

2. **Create Extractor**:
   ```typescript
   class ClaudeTokenExtractor implements TokenExtractor { ... }
   ```

3. **Register Extractor**:
   ```typescript
   factory.register('claude', new ClaudeTokenExtractor());
   ```

4. **Update Config**: Change provider in config table or account settings

5. **Done**: No other changes needed!

## UI Considerations

- Show aggregated totals by default
- Allow filtering/breakdown by provider
- Display provider in per-invoice details
- Support provider comparison charts

