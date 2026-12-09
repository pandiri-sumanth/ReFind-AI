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
  geminiTimeoutMs: number;
  allowEphemeralStorage: boolean;
  maxUploadBytes: number;
  firebaseServiceAccountJson: string;
  firebaseProjectId: string;
  firebaseClientEmail: string;
  firebasePrivateKey: string;
  firestoreDatabaseId: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV || 'development';
  const isVercel = env.VERCEL === '1';
  const isProd = nodeEnv === 'production' || isVercel;

  const firebaseServiceAccountJson = (env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  const firebaseProjectId = (
    env.FIREBASE_PROJECT_ID ||
    env.GOOGLE_CLOUD_PROJECT ||
    ''
  ).trim();
  const firebaseClientEmail = (env.FIREBASE_CLIENT_EMAIL || '').trim();
  const firebasePrivateKey = (env.FIREBASE_PRIVATE_KEY || '')
    .replace(/\\n/g, '\n')
    .trim();

  const hasFirebaseCreds = Boolean(
    firebaseServiceAccountJson || (firebaseProjectId && firebaseClientEmail && firebasePrivateKey),
  );

  const storageMode: 'local' | 'firestore' =
    env.STORAGE_MODE === 'firestore' || (isVercel && hasFirebaseCreds)
      ? 'firestore'
      : 'local';

  const maxUploadMb = Number(env.MAX_UPLOAD_MB || '2');
  const sessionSecret = env.SESSION_SECRET || (isProd ? '' : 'refind-local-dev-secret-change-in-production');

  if (isProd && sessionSecret.length < 16) {
    // Never fall back to a random/ephemeral secret in production: sessions would silently break
    // across serverless instances and cold starts.
    throw new Error(
      '[config] SESSION_SECRET must be set (>= 16 characters) in production. Refusing to start.',
    );
  }

  return {
    nodeEnv,
    isProd,
    isVercel,
    port: Number(env.PORT || '8080'),
    storageMode,
    localDataDir: path.resolve(process.cwd(), env.LOCAL_DATA_DIR || '.local-data'),
    // Demo records are synthetic: never seed in production unless explicitly forced.
    seedDemoData:
      storageMode === 'local' &&
      (isProd ? env.SEED_DEMO_DATA === 'true' : env.SEED_DEMO_DATA !== 'false'),
    sessionSecret,
    geminiApiKey:
      nodeEnv === 'test' || env.VITEST ? '' : (env.GEMINI_API_KEY || '').trim(),
    geminiModel: (env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
    geminiTimeoutMs: Math.max(2000, Number(env.GEMINI_TIMEOUT_MS || '9000')),
    allowEphemeralStorage: env.ALLOW_EPHEMERAL_STORAGE === 'true',
    maxUploadBytes: Math.max(1, maxUploadMb) * 1024 * 1024,
    firebaseServiceAccountJson,
    firebaseProjectId,
    firebaseClientEmail,
    firebasePrivateKey,
    firestoreDatabaseId: (env.FIRESTORE_DATABASE_ID || '(default)').trim(),
  };
}

export const config = loadConfig();
