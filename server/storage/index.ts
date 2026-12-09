import { config } from '../config.js';
import { FirestoreStore } from './firestoreStore.js';
import type { StorageAdapter } from './interface.js';
import { LocalStore } from './localStore.js';

export type { StorageAdapter } from './interface.js';
export { LocalStore } from './localStore.js';
export { FirestoreStore } from './firestoreStore.js';

export function createStorage(): StorageAdapter {
  if (config.storageMode === 'firestore') {
    return new FirestoreStore({
      serviceAccountJson: config.firebaseServiceAccountJson,
      projectId: config.firebaseProjectId,
      clientEmail: config.firebaseClientEmail,
      privateKey: config.firebasePrivateKey,
      databaseId: config.firestoreDatabaseId,
    });
  }

  // On Vercel serverless the filesystem is read-only and memory is per-instance: a silent fallback
  // would lose every report between cold starts. Refuse unless explicitly opted in (demo/preview).
  if (config.isVercel) {
    if (!config.allowEphemeralStorage) {
      throw new Error(
        '[storage] Firestore credentials are missing on Vercel. Refusing to use volatile in-memory storage (set ALLOW_EPHEMERAL_STORAGE=true to override for previews).',
      );
    }
    console.warn('[storage] ALLOW_EPHEMERAL_STORAGE=true: using volatile in-memory store.');
    return new LocalStore('', { inMemoryOnly: true, seedDemo: config.seedDemoData });
  }

  return new LocalStore(config.localDataDir, { seedDemo: config.seedDemoData });
}
