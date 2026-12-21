import { createPostgresDb } from './postgres.js';
import { createSqliteDb } from './sqlite.js';

export async function createDatabase(config) {
  if (config.databaseUrl && /^postgres(ql)?:\/\//i.test(config.databaseUrl)) {
    return createPostgresDb(config.databaseUrl);
  }
  return createSqliteDb(config.sqlitePath);
}
