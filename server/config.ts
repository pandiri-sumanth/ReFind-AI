import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config();

export interface AppConfig {
  nodeEnv: string;
  isProd: boolean;
  isVercel: boolean;
  port: number;
  storageMode: 'local' | 'firestore';
  localDataDir: string;
  seedDemoData: boolean;
  sessionSecret: string;
  geminiApiKey: string;
  geminiModel: string;
  maxUploadBytes: number;
  firebaseServiceAccountJson: string;
  firebaseProjectId: string;
  firebaseClientEmail: string;
  firebasePrivateKey: string;
  firestoreDatabaseId: string;
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isVercel = process.env.VERCEL === '1';
  const isProd = nodeEnv === 'production' || isVercel;

  const firebaseServiceAccountJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  const firebaseProjectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    ''
  ).trim();
  const firebaseClientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const firebasePrivateKey = (process.env.FIREBASE_PRIVATE_KEY || '')
    .replace(/\\n/g, '\n')
    .trim();

  const hasFirebaseCreds = Boolean(
    firebaseServiceAccountJson || (firebaseProjectId && firebaseClientEmail && firebasePrivateKey),
  );

  const storageMode: 'local' | 'firestore' =
    process.env.STORAGE_MODE === 'firestore' || (isVercel && hasFirebaseCreds)
      ? 'firestore'
      : 'local';

  const maxUploadMb = Number(process.env.MAX_UPLOAD_MB || '2');
  const sessionSecret =
    process.env.SESSION_SECRET ||
    (isProd ? '' : 'refind-local-dev-secret-change-in-production');

  if (isProd && !sessionSecret) {
    console.warn('[config] SESSION_SECRET is not set in production; using ephemeral runtime secret.');
  }

  return {
    nodeEnv,
    isProd,
    isVercel,
    port: Number(process.env.PORT || '8080'),
    storageMode,
    localDataDir: path.resolve(process.cwd(), process.env.LOCAL_DATA_DIR || '.local-data'),
    seedDemoData: process.env.SEED_DEMO_DATA !== 'false' && storageMode === 'local',
    sessionSecret: sessionSecret || `ephemeral-${Date.now()}-${Math.random()}`,
    geminiApiKey:
      nodeEnv === 'test' || process.env.VITEST ? '' : (process.env.GEMINI_API_KEY || '').trim(),
    geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
    maxUploadBytes: Math.max(1, maxUploadMb) * 1024 * 1024,
    firebaseServiceAccountJson,
    firebaseProjectId,
    firebaseClientEmail,
    firebasePrivateKey,
    firestoreDatabaseId: (process.env.FIRESTORE_DATABASE_ID || '(default)').trim(),
  };
}

export const config = loadConfig();
