// Starts a real local PostgreSQL server for development (data stored in server/.pgdata).
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const databaseDir = path.join(root, '.pgdata');
const port = Number(process.env.PG_PORT || 5433);
const user = 'postgres';
const password = 'postgres';
const database = 'quizora';

// Load server/.env if present so PG_PORT can be configured there.
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

async function main() {
  const pg = new EmbeddedPostgres({
    databaseDir,
    user,
    password,
    port: Number(process.env.PG_PORT || port),
    persistent: true,
  });

  const initialized = fs.existsSync(path.join(databaseDir, 'PG_VERSION'));
  if (!initialized) {
    console.log('[db] Initialising PostgreSQL data directory...');
    await pg.initialise();
  }
  await pg.start();
  try {
    await pg.createDatabase(database);
    console.log(`[db] Created database "${database}".`);
  } catch {
    // database already exists
  }
  console.log(`[db] PostgreSQL is running on 127.0.0.1:${process.env.PG_PORT || port} (database: ${database})`);
  console.log(`[db] DATABASE_URL=postgresql://${user}:${password}@127.0.0.1:${process.env.PG_PORT || port}/${database}?schema=public`);
  console.log('[db] Keep this process running. Press Ctrl+C to stop.');

  const stop = async () => {
    try {
      await pg.stop();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((err) => {
  console.error('[db] Failed to start PostgreSQL:', err);
  process.exit(1);
});
