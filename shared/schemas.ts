import { z } from 'zod';

export const itemCategoryEnum = z.enum([
  'phone',
  'electronics',
  'wallet_ids',
  'keys',
  'bags',
  'jewelry_watches',
  'documents',
  'clothing',
  'accessories',
  'other',
]);

export const caseTypeEnum = z.enum(['lost', 'found']);

export const urgencyEnum = z.enum(['low', 'medium', 'high', 'critical']);

export const createCaseItemSchema = z.object({
  type: caseTypeEnum,
  title: z.string().trim().min(2, 'Item name must be at least 2 characters').max(120),
  category: itemCategoryEnum.default('other'),
  description: z.string().trim().max(2000).default(''),
  color: z.string().trim().max(60).default(''),
  brand: z.string().trim().max(80).default(''),
  locationText: z.string().trim().max(200).default('Unknown / not sure'),
  areaHint: z.string().trim().max(120).default(''),
  incidentTimeText: z.string().trim().max(120).default('Approximate / unknown'),
  incidentTimestamp: z.string().trim().max(60).optional(),
  urgency: urgencyEnum.default('medium'),
  isSuspectedTheft: z.boolean().default(false),
  assistedForName: z.string().trim().max(100).optional(),
  institutionalTag: z.string().trim().max(100).optional(),
  privateEvidence: z.string().trim().max(1000).optional(),
});

export const createBatchCasesSchema = z.object({
  items: z.array(createCaseItemSchema).min(1).max(10),
});

export const registerRecoverySchema = z.object({
  recoveryHandle: z
    .string()
    .trim()
    .min(3, 'Recovery handle must be at least 3 characters')
    .max(60)
    .regex(/^[a-zA-Z0-9._@-]+$/, 'Use letters, numbers, dots, underscores, @, or hyphens'),
  recoveryPassphrase: z
    .string()
    .min(8, 'Recovery passphrase must be at least 8 characters')
    .max(128),
  displayName: z.string().trim().min(2).max(60).optional(),
});

export const recoverSessionSchema = z.object({
  recoveryHandle: z.string().trim().min(3).max(60),
  recoveryPassphrase: z.string().min(8).max(128),
});

export const assistantChatSchema = z.object({
  message: z.string().trim().min(1, 'Please describe your situation').max(3000),
  language: z.string().trim().max(40).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(3000),
      }),
    )
    .max(20)
    .optional(),
});
