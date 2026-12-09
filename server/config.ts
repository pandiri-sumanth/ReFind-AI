import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config();

export interface AppConfig {
  nodeEnv: string;
  isProd: boolean;
  port: number;
  storageMode: 'local' | 'firestore';
  localDataDir: string;
  seedDemoData: boolean;
  sessionSecret: string;
  geminiApiKey: string;
  geminiModel: string;
  maxUploadBytes: number;
  googleCloudProject: string;
  firestoreDatabaseId: string;
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';
  const storageMode = process.env.STORAGE_MODE === 'firestore' ? 'firestore' : 'local';
  const maxUploadMb = Number(process.env.MAX_UPLOAD_MB || '5');
  const sessionSecret =
    process.env.SESSION_SECRET ||
    (isProd ? '' : 'refind-local-dev-secret-change-in-production');

  if (isProd && !sessionSecret) {
    console.warn('[config] SESSION_SECRET is not set in production; using ephemeral runtime secret.');
  }

  return {
    nodeEnv,
    isProd,
    port: Number(process.env.PORT || '8080'),
    storageMode,
    localDataDir: path.resolve(process.cwd(), process.env.LOCAL_DATA_DIR || '.local-data'),
    seedDemoData: process.env.SEED_DEMO_DATA !== 'false' && storageMode === 'local',
    sessionSecret: sessionSecret || `ephemeral-${Date.now()}-${Math.random()}`,
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    geminiModel: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
    maxUploadBytes: Math.max(1, maxUploadMb) * 1024 * 1024,
    googleCloudProject: (process.env.GOOGLE_CLOUD_PROJECT || '').trim(),
    firestoreDatabaseId: (process.env.FIRESTORE_DATABASE_ID || '(default)').trim(),
  };
}

export const config = loadConfig();
