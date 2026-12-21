import { createAppServer } from './app.js';
import { config } from './config.js';

async function main() {
  const { server, db, close } = await createAppServer(config);

  server.listen(config.port, () => {
    console.log('');
    console.log('  SyncSound Backend Ready');
    console.log(`  URL:       http://localhost:${config.port}`);
    console.log(`  Database:  ${db.dialect}${db.dialect === 'sqlite' ? ` (${config.sqlitePath})` : ''}`);
    console.log(
      `  YouTube:   ${config.youtubeConfigured ? 'API Key configured' : 'NOT configured (add YOUTUBE_API_KEY in .env)'}`
    );
    console.log('');
  });

  const shutdown = async () => {
    console.log('\nShutting down SyncSound server...');
    await close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start SyncSound server:', err);
  process.exit(1);
});
