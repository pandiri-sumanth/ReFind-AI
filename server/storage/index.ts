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

  // On Vercel serverless, filesystem is read-only; never write .local-data in production
  if (config.isVercel) {
    console.warn(
      '[storage] Running on Vercel without Firestore credentials; falling back to ephemeral in-memory store.',
    );
    return new LocalStore('', { inMemoryOnly: true, seedDemo: config.seedDemoData });
  }

  return new LocalStore(config.localDataDir, { seedDemo: config.seedDemoData });
}
