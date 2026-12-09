import { z } from 'zod';
import type { CaseRecord } from '../../shared/types.js';
import { geminiService } from '../services/gemini.js';

const draftSchema = z.object({
  subject: z.string().min(5).max(150),
  draftText: z.string().min(30).max(3000),
  checklist: z.array(z.string().max(200)).min(2).max(6),
  source: z.enum(['gemini', 'template']),
});

export type PoliceComplaintDraft = z.infer<typeof draftSchema>;

export async function generatePoliceComplaintDraft(
  record: CaseRecord,
  extraContext?: string,
): Promise<PoliceComplaintDraft> {
  if (geminiService.isConfigured()) {
    const res = await geminiService.generateStructuredJson({
      systemInstruction: [
        'You are the Authority Assistance Agent for ReFind AI.',
        'Prepare a clear, factual, polite complaint/incident summary draft that the user can review, edit, and submit at a local police station or official portal.',
        'NEVER claim to submit the complaint automatically or pretend to be law enforcement.',
        'Do NOT include placeholders asking for Aadhaar/government ID numbers; let the user add personal contact details on the official form.',
      ].join(' '),
      userPrompt: [
        `Case Code: ${record.caseCode}`,
        `Type: ${record.type} (suspected theft: ${record.isSuspectedTheft})`,
        `Item: ${record.title} | Category: ${record.category} | Color: ${record.color || 'unspecified'} | Brand: ${record.brand || 'unspecified'}`,
        `Description: ${record.description || 'Not provided'}`,
        `Approximate Location: ${record.locationText} (${record.areaHint || 'unspecified'})`,
        `Approximate Time: ${record.incidentTimeText}`,
        extraContext ? `Additional user notes: ${extraContext}` : '',
        'Return JSON: { subject, draftText, checklist, source: "gemini" }',
      ]
        .filter(Boolean)
        .join('\n'),
      schema: draftSchema,
      temperature: 0.2,
    });

    if (res.ok && res.data) {
      return res.data;
    }
  }

  const incidentLabel = record.isSuspectedTheft ? 'Suspected Theft / Loss' : 'Lost Property';
  const draftText = [
    `To: The Officer-in-Charge / Local Police Station`,
    `Subject: ${incidentLabel} Report — ${record.title} (Ref: ${record.caseCode})`,
    '',
    `Respected Sir/Madam,`,
    '',
    `I am submitting this incident summary regarding my ${record.isSuspectedTheft ? 'suspected stolen' : 'lost'} item:`,
    `- Item: ${record.title}`,
    `- Category: ${record.category}`,
    `- Color / Brand: ${record.color || 'Not specified'} / ${record.brand || 'Not specified'}`,
    `- Approximate Location: ${record.locationText}${record.areaHint ? ` (${record.areaHint})` : ''}`,
    `- Approximate Date & Time: ${record.incidentTimeText}`,
    `- Details: ${record.description || 'See attached description.'}`,
    extraContext ? `- Additional Context: ${extraContext}` : '',
    '',
    `Please kindly register this report and advise on next official steps. I will provide my contact and verification details on the official portal/station form.`,
    '',
    `[Draft prepared by ReFind AI — User must verify all facts and submit through an official police station or government portal.]`,
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  return {
    subject: `${incidentLabel} Report — ${record.title}`,
    draftText,
    checklist: [
      'Review and verify approximate time, location, and item details before submission.',
      'If a mobile phone is missing, block the IMEI via Sanchar Saathi (CEIR) and suspend your SIM.',
      'Submit the final report directly at your local police station or official portal.',
    ],
    source: 'template',
  };
}
