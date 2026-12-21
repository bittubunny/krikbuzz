import { createKrikbuzzServer } from './app.js';
import { config } from './config.js';

async function main() {
  const bundle = await createKrikbuzzServer();

  bundle.httpServer.listen(config.port, config.host, () => {
    console.log(
      `[Krikbuzz Live] Instance "${config.instanceId}" listening on http://localhost:${config.port} (WS: ws://localhost:${config.port}/ws?matchId=demo&since=0)`,
    );
    console.log(
      `[Krikbuzz Live] DB=${bundle.repo.driver} | PubSub=${bundle.pubsub.mode} | LLM=${config.llm.provider} | Simulator=${config.simulatorEnabled}`,
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`\n[Krikbuzz Live] Received ${signal}, shutting down cleanly...`);
    await bundle.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[Krikbuzz Live] Fatal startup error:', err);
  process.exit(1);
});
