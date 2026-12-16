import type { TokenExtractor } from './types';
import { GeminiTokenExtractor } from './gemini-extractor';

/**
 * Factory for creating token extractors based on provider
 * Uses registry pattern similar to billing provider pattern
 */
export class TokenExtractorFactory {
  private static extractors: Map<string, TokenExtractor> = new Map();

  /**
   * Register a token extractor for a provider
   */
  static register(provider: string, extractor: TokenExtractor): void {
    this.extractors.set(provider.toLowerCase(), extractor);
  }

  /**
   * Get token extractor for a provider
   * @param provider - Provider name (e.g., 'gemini', 'claude', 'openai')
   * @returns Token extractor instance or null if not found
   */
  static getExtractor(provider: string): TokenExtractor | null {
    return this.extractors.get(provider.toLowerCase()) ?? null;
  }

  /**
   * Check if a provider has a registered extractor
   */
  static hasExtractor(provider: string): boolean {
    return this.extractors.has(provider.toLowerCase());
  }

  /**
   * Get all registered providers
   */
  static getRegisteredProviders(): string[] {
    return Array.from(this.extractors.keys());
  }
}

// Register default extractors
TokenExtractorFactory.register('gemini', new GeminiTokenExtractor());

// Future extractors can be registered here:
// TokenExtractorFactory.register('claude', new ClaudeTokenExtractor());
// TokenExtractorFactory.register('openai', new OpenAITokenExtractor());

