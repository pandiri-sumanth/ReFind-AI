import { z } from 'zod';
import type { ImageAttachment, VisionAnalysis } from '../../shared/types.js';
import { itemCategoryEnum } from '../../shared/schemas.js';
import { geminiService } from '../services/gemini.js';

const visionOutputSchema = z.object({
  summary: z.string().min(3).max(400),
  category: itemCategoryEnum,
  brand: z.string().max(80).optional(),
  primaryColors: z.array(z.string().max(40)).max(5),
  distinctiveFeatures: z.array(z.string().max(120)).max(8),
  condition: z.string().max(80).optional(),
  confidence: z.number().min(0).max(1),
});

export async function analyzeItemImage(
  image: Pick<ImageAttachment, 'mimeType' | 'dataUrl'>,
): Promise<VisionAnalysis> {
  const now = new Date().toISOString();
  if (!image.dataUrl || !image.dataUrl.includes(',')) {
    return {
      summary: 'Image attached without analyzable payload.',
      category: 'other',
      primaryColors: [],
      distinctiveFeatures: [],
      confidence: 0,
      analyzedAt: now,
      source: 'unavailable',
    };
  }

  const base64Data = image.dataUrl.split(',')[1];
  const result = await geminiService.generateStructuredJson({
    systemInstruction: [
      'You are the Vision Agent for ReFind AI, a Lost & Found recovery platform.',
      'Analyze the uploaded item photo objectively.',
      'Extract only visually observable traits: item summary, category, visible brand if legible, primary colors, distinctive non-sensitive visual features (scratches, stickers, case style), and condition.',
      'Do NOT invent hidden details, serial numbers, or personal names unless clearly printed.',
      'Do NOT transcribe sensitive ID numbers if an ID card appears; summarize safely instead.',
    ].join(' '),
    userPrompt:
      'Analyze this lost or found item image and return JSON matching { summary, category, brand, primaryColors, distinctiveFeatures, condition, confidence }.',
    schema: visionOutputSchema,
    images: [{ mimeType: image.mimeType, base64Data }],
    temperature: 0.1,
  });

  if (!result.ok || !result.data) {
    return {
      summary: result.configured
        ? 'Visual analysis could not parse image traits automatically.'
        : 'Image uploaded. Live Gemini vision analysis requires GEMINI_API_KEY.',
      category: 'other',
      primaryColors: [],
      distinctiveFeatures: [],
      confidence: 0,
      analyzedAt: now,
      source: 'unavailable',
    };
  }

  return {
    ...result.data,
    analyzedAt: now,
    source: 'gemini',
  };
}
