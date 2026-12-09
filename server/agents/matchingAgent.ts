import { z } from 'zod';
import type { CaseRecord, MatchRecord, MatchScoreBreakdown } from '../../shared/types.js';
import { geminiService } from '../services/gemini.js';
import type { StorageAdapter } from '../storage/index.js';
import { generateId } from '../utils/crypto.js';
import { notifyUser } from './trustSafetyAgent.js';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'near', 'from', 'this', 'that', 'around', 'lost', 'found',
  'my', 'in', 'on', 'at', 'of', 'a', 'an', 'to', 'is', 'was', 'it',
]);

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t)),
  );
}

function overlapRatio(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const token of a) {
    if (b.has(token)) shared++;
  }
  return shared / Math.max(1, Math.min(a.size, b.size));
}

export function computeDeterministicMatch(
  lost: CaseRecord,
  found: CaseRecord,
): {
  breakdown: MatchScoreBreakdown;
  total: number;
  explanation: string[];
  discrepancies: string[];
} {
  const explanation: string[] = [];
  const discrepancies: string[] = [];

  // 1. Category (0..25)
  let categoryScore = 0;
  if (lost.category === found.category && lost.category !== 'other') {
    categoryScore = 25;
    explanation.push(`Both reports share the "${lost.category}" category.`);
  } else if (lost.category === 'other' || found.category === 'other') {
    categoryScore = 8;
  } else {
    discrepancies.push(`Categories differ (${lost.category} vs ${found.category}).`);
  }

  // 2. Color & Brand (0..15)
  let colorBrandScore = 0;
  const lostColors = tokenize(
    `${lost.color} ${lost.images.flatMap((i) => i.visionAnalysis?.primaryColors || []).join(' ')}`,
  );
  const foundColors = tokenize(
    `${found.color} ${found.images.flatMap((i) => i.visionAnalysis?.primaryColors || []).join(' ')}`,
  );
  if (overlapRatio(lostColors, foundColors) > 0) {
    colorBrandScore += 9;
    explanation.push('Reported or visual colors align.');
  } else if (lost.color.trim() && found.color.trim()) {
    discrepancies.push(`Reported colors differ (${lost.color} vs ${found.color}).`);
  }
  const lostBrand = lost.brand.trim().toLowerCase();
  const foundBrand = found.brand.trim().toLowerCase();
  if (lostBrand && foundBrand) {
    if (lostBrand.includes(foundBrand) || foundBrand.includes(lostBrand)) {
      colorBrandScore += 6;
      explanation.push(`Brand matches (${found.brand}).`);
    } else {
      discrepancies.push(`Brands differ (${lost.brand} vs ${found.brand}).`);
    }
  }

  // 3. Description & Title overlap (0..25)
  const lostTokens = tokenize(`${lost.title} ${lost.description}`);
  const foundTokens = tokenize(`${found.title} ${found.description}`);
  const descRatio = overlapRatio(lostTokens, foundTokens);
  const descriptionScore = Math.round(descRatio * 25);
  if (descriptionScore >= 8) {
    explanation.push('Item titles and descriptions share key identifying terms.');
  }

  // 4. Location & Area proximity (0..15)
  const lostLoc = tokenize(`${lost.locationText} ${lost.areaHint}`);
  const foundLoc = tokenize(`${found.locationText} ${found.areaHint}`);
  const locRatio = overlapRatio(lostLoc, foundLoc);
  const locationScore = Math.round(locRatio * 15);
  if (locationScore >= 5) {
    explanation.push('Reported locations or zones overlap.');
  } else if (
    lost.locationText !== 'Unknown / not sure' &&
    found.locationText !== 'Unknown / not sure'
  ) {
    discrepancies.push(
      `Reported locations do not directly overlap (${lost.locationText} vs ${found.locationText}).`,
    );
  }

  // 5. Temporal proximity (0..10) — only award full points when both sides gave explicit timestamps
  let timeScore = 4; // neutral default when either timestamp is unknown/unspecified
  const lostMs = lost.incidentTimestamp ? Date.parse(lost.incidentTimestamp) : Number.NaN;
  const foundMs = found.incidentTimestamp ? Date.parse(found.incidentTimestamp) : Number.NaN;
  if (!Number.isNaN(lostMs) && !Number.isNaN(foundMs)) {
    const diffHours = Math.abs(foundMs - lostMs) / 3600000;
    if (diffHours <= 24) {
      timeScore = 10;
      explanation.push('Reported incident times are within 24 hours of each other.');
    } else if (diffHours <= 72) {
      timeScore = 7;
      explanation.push('Reported incident times are within 3 days of each other.');
    } else if (diffHours <= 168) {
      timeScore = 5;
    } else {
      timeScore = 2;
      discrepancies.push('Reported incident times are more than a week apart.');
    }
  }

  // 6. Vision traits overlap (0..10) — works whether both or only one side uploaded a photo
  const lostVision = tokenize(
    lost.images
      .flatMap((i) => [
        i.visionAnalysis?.summary || '',
        ...(i.visionAnalysis?.distinctiveFeatures || []),
        ...(i.visionAnalysis?.primaryColors || []),
      ])
      .join(' '),
  );
  const foundVision = tokenize(
    found.images
      .flatMap((i) => [
        i.visionAnalysis?.summary || '',
        ...(i.visionAnalysis?.distinctiveFeatures || []),
        ...(i.visionAnalysis?.primaryColors || []),
      ])
      .join(' '),
  );

  let visionRatio = 0;
  if (lostVision.size > 0 && foundVision.size > 0) {
    visionRatio = overlapRatio(lostVision, foundVision);
  } else if (foundVision.size > 0) {
    const lostText = tokenize(`${lost.title} ${lost.description} ${lost.color} ${lost.brand}`);
    visionRatio = overlapRatio(foundVision, lostText);
  } else if (lostVision.size > 0) {
    const foundText = tokenize(`${found.title} ${found.description} ${found.color} ${found.brand}`);
    visionRatio = overlapRatio(lostVision, foundText);
  }

  const visionScore = Math.round(visionRatio * 10);
  if (visionScore >= 3) {
    explanation.push('Visual traits extracted from uploaded photo(s) align with item details.');
  }

  const breakdown: MatchScoreBreakdown = {
    categoryScore,
    colorBrandScore,
    descriptionScore,
    locationScore,
    timeScore,
    visionScore,
    aiSemanticScore: 0,
  };

  const total = Math.min(
    100,
    categoryScore + colorBrandScore + descriptionScore + locationScore + timeScore + visionScore,
  );

  return { breakdown, total, explanation, discrepancies };
}

const semanticMatchSchema = z.object({
  semanticAdjustment: z.number().min(-15).max(15),
  reasoning: z.string().min(5).max(350),
  additionalHighlights: z.array(z.string().max(120)).max(3),
});

async function refineWithGemini(
  lost: CaseRecord,
  found: CaseRecord,
): Promise<{ adjustment: number; reasoning?: string; highlights: string[] }> {
  if (!geminiService.isConfigured()) {
    return { adjustment: 0, highlights: [] };
  }

  const safeLost = {
    title: lost.title,
    category: lost.category,
    color: lost.color,
    brand: lost.brand,
    description: lost.description,
    locationText: lost.locationText,
    areaHint: lost.areaHint,
    incidentTimeText: lost.incidentTimeText,
    vision: lost.images.map((i) => i.visionAnalysis?.summary).filter(Boolean),
  };
  const safeFound = {
    title: found.title,
    category: found.category,
    color: found.color,
    brand: found.brand,
    description: found.description,
    locationText: found.locationText,
    areaHint: found.areaHint,
    incidentTimeText: found.incidentTimeText,
    vision: found.images.map((i) => i.visionAnalysis?.summary).filter(Boolean),
  };

  const res = await geminiService.generateStructuredJson({
    systemInstruction:
      'You are the Matching Agent for ReFind AI. Compare a lost item summary and a found item summary objectively. Never assume missing location/time means mismatch. Return semanticAdjustment (-15 to +15), concise reasoning, and up to 3 highlights.',
    userPrompt: `LOST:\n${JSON.stringify(safeLost)}\n\nFOUND:\n${JSON.stringify(safeFound)}`,
    schema: semanticMatchSchema,
    temperature: 0.1,
  });

  if (!res.ok || !res.data) {
    return { adjustment: 0, highlights: [] };
  }
  return {
    adjustment: Math.round(res.data.semanticAdjustment),
    reasoning: res.data.reasoning,
    highlights: res.data.additionalHighlights,
  };
}

export async function runMatchingForCase(
  storage: StorageAdapter,
  target: CaseRecord,
): Promise<MatchRecord[]> {
  if (target.status === 'flagged' || target.status === 'recovered' || target.status === 'closed') {
    return [];
  }

  const allCases = await storage.listCases();
  const existingMatches = await storage.listMatches();
  const oppositeType = target.type === 'lost' ? 'found' : 'lost';

  const candidates = allCases.filter(
    (c) =>
      c.type === oppositeType &&
      c.status !== 'flagged' &&
      c.status !== 'recovered' &&
      c.status !== 'closed',
  );

  const createdOrUpdated: MatchRecord[] = [];
  const now = new Date().toISOString();

  for (const other of candidates) {
    const lost = target.type === 'lost' ? target : other;
    const found = target.type === 'found' ? target : other;

    const { breakdown, total, explanation, discrepancies } = computeDeterministicMatch(lost, found);
    if (total < 32) continue;

    let finalScore = total;
    let aiReasoning: string | undefined;
    if (total >= 35) {
      const semantic = await refineWithGemini(lost, found);
      breakdown.aiSemanticScore = semantic.adjustment;
      finalScore = Math.max(0, Math.min(100, total + semantic.adjustment));
      aiReasoning = semantic.reasoning;
      for (const h of semantic.highlights) {
        if (!explanation.includes(h)) explanation.push(h);
      }
    }

    if (finalScore < 35) continue;

    const existing = existingMatches.find(
      (m) => m.lostCaseId === lost.id && m.foundCaseId === found.id,
    );

    const confidenceLabel: MatchRecord['confidenceLabel'] =
      finalScore >= 70 ? 'high' : finalScore >= 50 ? 'medium' : 'low';

    const match: MatchRecord = existing
      ? {
          ...existing,
          score: finalScore,
          confidenceLabel,
          breakdown,
          explanation,
          discrepancies,
          aiReasoning,
          updatedAt: now,
        }
      : {
          id: generateId('match'),
          lostCaseId: lost.id,
          foundCaseId: found.id,
          score: finalScore,
          confidenceLabel,
          breakdown,
          explanation,
          discrepancies,
          aiReasoning,
          status: 'potential',
          createdAt: now,
          updatedAt: now,
        };

    await storage.saveMatch(match);
    createdOrUpdated.push(match);

    if (!existing) {
      if (lost.status === 'reported' || lost.status === 'investigating') {
        lost.status = 'match_found';
        lost.updatedAt = now;
        await storage.saveCase(lost);
      }
      if (found.status === 'reported' || found.status === 'investigating') {
        found.status = 'match_found';
        found.updatedAt = now;
        await storage.saveCase(found);
      }

      await storage.addTimelineEvent({
        id: generateId('evt'),
        caseId: target.id,
        agent: 'MatchingAgent',
        action: 'potential_match_discovered',
        summary: `Match ${finalScore}% (${confidenceLabel}) found between ${lost.caseCode} and ${found.caseCode}.`,
        details: { matchId: match.id, score: finalScore },
        timestamp: now,
      });

      await notifyUser(storage, {
        sessionId: lost.ownerSessionId,
        caseId: lost.id,
        matchId: match.id,
        kind: 'match_found',
        title: `Potential match (${finalScore}%) for ${lost.caseCode}`,
        message: `A found item (${found.caseCode}: ${found.title}) matches your lost report. Review and verify ownership in Investigations.`,
      });

      if (found.ownerSessionId !== lost.ownerSessionId) {
        await notifyUser(storage, {
          sessionId: found.ownerSessionId,
          caseId: found.id,
          matchId: match.id,
          kind: 'match_found',
          title: `Potential match (${finalScore}%) for ${found.caseCode}`,
          message: `A lost item report (${lost.caseCode}: ${lost.title}) may match the item you found.`,
        });
      }
    }
  }

  return createdOrUpdated;
}
