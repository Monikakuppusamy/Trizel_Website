import type { TokenExtractor, TokenUsage } from './types';

/**
 * Gemini API response structure
 * Based on: https://ai.google.dev/api/generate-content
 */
interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<unknown>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

/**
 * Token extractor for Google Gemini API
 */
export class GeminiTokenExtractor implements TokenExtractor {
  getProvider(): string {
    return 'gemini';
  }

  extractTokens(response: unknown): TokenUsage | null {
    try {
      const geminiResponse = response as GeminiResponse;

      // Check if usageMetadata exists
      if (!geminiResponse?.usageMetadata) {
        console.warn('Gemini response missing usageMetadata');
        return null;
      }

      const { usageMetadata } = geminiResponse;

      // Extract token counts
      const inputTokens = usageMetadata.promptTokenCount ?? 0;
      const outputTokens = usageMetadata.candidatesTokenCount ?? 0;
      const totalTokens = usageMetadata.totalTokenCount ?? 0;

      // Validate that we have at least some token data
      if (totalTokens === 0 && inputTokens === 0 && outputTokens === 0) {
        console.warn('Gemini response has zero tokens in usageMetadata');
        return null;
      }

      // If totalTokenCount is provided, use it; otherwise calculate
      const calculatedTotal = inputTokens + outputTokens;
      const finalTotal = totalTokens > 0 ? totalTokens : calculatedTotal;

      return {
        inputTokens,
        outputTokens,
        totalTokens: finalTotal,
      };
    } catch (error) {
      console.error('Error extracting tokens from Gemini response:', error);
      return null;
    }
  }
}

