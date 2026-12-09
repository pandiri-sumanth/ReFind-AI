import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/app.js';
import { createStorage } from '../server/storage/index.js';

let appPromise: Promise<ReturnType<typeof createApp>> | null = null;

function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const storage = createStorage();
      await storage.init();
      return createApp(storage);
    })();
  }
  return appPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const app = await getApp();
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
