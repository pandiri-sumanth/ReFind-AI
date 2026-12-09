import { config } from '../config.js';
import { FirestoreStore } from './firestoreStore.js';
import type { StorageAdapter } from './interface.js';
import { LocalStore } from './localStore.js';

export type { StorageAdapter } from './interface.js';
export { LocalStore } from './localStore.js';
export { FirestoreStore } from './firestoreStore.js';

export function createStorage(): StorageAdapter {
  if (config.storageMode === 'firestore') {
    return new FirestoreStore(config.googleCloudProject, config.firestoreDatabaseId);
  }
  return new LocalStore(config.localDataDir, { seedDemo: config.seedDemoData });
}
