/**
 * Token extraction result from AI provider responses
 */
export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

/**
 * Interface for token extractors
 * Each AI provider (Gemini, Claude, OpenAI) implements this interface
 */
export interface TokenExtractor {
  /**
   * Extract token usage from AI provider response
   * @param response - The raw response from the AI provider API
   * @returns Token usage or null if extraction fails
   */
  extractTokens(response: unknown): TokenUsage | null;

  /**
   * Get the provider name this extractor handles
   * @returns Provider name (e.g., 'gemini', 'claude', 'openai')
   */
  getProvider(): string;
}

