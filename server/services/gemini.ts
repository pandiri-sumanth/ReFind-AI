import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { config } from '../config.js';

export interface GeminiJsonResult<T> {
  ok: boolean;
  configured: boolean;
  data?: T;
  error?: string;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Gemini request timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

class GeminiService {
  private client: GoogleGenAI | null = null;

  private getClient(): GoogleGenAI | null {
    if (!config.geminiApiKey) return null;
    if (!this.client) {
      this.client = new GoogleGenAI({ apiKey: config.geminiApiKey });
    }
    return this.client;
  }

  isConfigured(): boolean {
    return Boolean(config.geminiApiKey);
  }

  getModelName(): string {
    return config.geminiModel;
  }

  /**
   * Calls Gemini with structured JSON output and validates the result against a Zod schema.
   * Untrusted user input should be wrapped clearly by callers so prompt injection cannot alter rules.
   */
  async generateStructuredJson<T>(options: {
    systemInstruction: string;
    userPrompt: string;
    schema: z.ZodType<T, z.ZodTypeDef, unknown>;
    images?: Array<{ mimeType: string; base64Data: string }>;
    temperature?: number;
  }): Promise<GeminiJsonResult<T>> {
    const client = this.getClient();
    if (!client) {
      return {
        ok: false,
        configured: false,
        error: 'GEMINI_API_KEY is not configured on the server.',
      };
    }

    const candidates = Array.from(
      new Set([
        config.geminiModel,
        'gemini-3.1-flash-lite',
        'gemini-3.5-flash',
      ]),
    );

    let lastError = 'Unknown Gemini error';
    const deadline = Date.now() + config.geminiTimeoutMs * 2; // overall budget across fallbacks
    for (const modelName of candidates) {
      if (Date.now() >= deadline) {
        lastError = 'Gemini request budget exhausted.';
        break;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), config.geminiTimeoutMs);
      try {
        const parts: Array<
          { text: string } | { inlineData: { mimeType: string; data: string } }
        > = [{ text: options.userPrompt }];

        if (options.images?.length) {
          for (const img of options.images) {
            parts.push({
              inlineData: {
                mimeType: img.mimeType,
                data: img.base64Data,
              },
            });
          }
        }

        const response = await withTimeout(
          client.models.generateContent({
          model: modelName,
          contents: [{ role: 'user', parts }],
          config: {
            systemInstruction: options.systemInstruction,
            responseMimeType: 'application/json',
            temperature: options.temperature ?? 0.2,
            abortSignal: controller.signal,
          },
        }),
          config.geminiTimeoutMs,
        );

        const rawText = response.text?.trim();
        if (!rawText) {
          lastError = 'Empty response from Gemini.';
          continue;
        }

        const cleaned = rawText
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```$/i, '')
          .trim();

        const parsedJson = JSON.parse(cleaned);
        const validated = options.schema.safeParse(parsedJson);
        if (!validated.success) {
          lastError = `Gemini output failed schema validation: ${validated.error.message}`;
          console.warn(`[gemini:${modelName}] Schema validation failed:`, validated.error.message);
          return { ok: false, configured: true, error: lastError };
        }

        return { ok: true, configured: true, data: validated.data };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown Gemini error';
        lastError = message;
        console.warn(`[gemini:${modelName}] Request failed:`, message);
        // Retry next fallback model only on transient 503/429 or deprecated 404 model errors
        if (
          !message.includes('timed out') &&
          !message.includes('503') &&
          !message.includes('429') &&
          !message.includes('404') &&
          !message.includes('UNAVAILABLE') &&
          !message.includes('NOT_FOUND')
        ) {
          return { ok: false, configured: true, error: message };
        }
      } finally {
        clearTimeout(timer);
      }
    }

    return { ok: false, configured: true, error: lastError };
  }
}

export const geminiService = new GeminiService();
