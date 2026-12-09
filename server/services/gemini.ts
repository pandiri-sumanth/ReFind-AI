import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { config } from '../config.js';

export interface GeminiJsonResult<T> {
  ok: boolean;
  configured: boolean;
  data?: T;
  error?: string;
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

      const response = await client.models.generateContent({
        model: config.geminiModel,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction: options.systemInstruction,
          responseMimeType: 'application/json',
          temperature: options.temperature ?? 0.2,
        },
      });

      const rawText = response.text?.trim();
      if (!rawText) {
        return { ok: false, configured: true, error: 'Empty response from Gemini.' };
      }

      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();

      const parsedJson = JSON.parse(cleaned);
      const validated = options.schema.safeParse(parsedJson);
      if (!validated.success) {
        return {
          ok: false,
          configured: true,
          error: `Gemini output failed schema validation: ${validated.error.message}`,
        };
      }

      return { ok: true, configured: true, data: validated.data };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown Gemini error';
      return { ok: false, configured: true, error: message };
    }
  }
}

export const geminiService = new GeminiService();
