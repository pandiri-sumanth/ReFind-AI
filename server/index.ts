import { createApp } from './app.js';
import { config } from './config.js';
import { createStorage } from './storage/index.js';

async function main() {
  const storage = createStorage();
  await storage.init();

  const app = createApp(storage);
  app.listen(config.port, '0.0.0.0', () => {
    console.log(
      `[ReFind AI] Listening on http://0.0.0.0:${config.port} (env=${config.nodeEnv}, storage=${storage.mode}, gemini=${Boolean(config.geminiApiKey)})`,
    );
  });
}

main().catch((err) => {
  console.error('[ReFind AI] Failed to start server:', err);
  process.exit(1);
});
