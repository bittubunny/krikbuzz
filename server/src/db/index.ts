import { PostgresRepository } from './postgres.js';
import { SqliteRepository } from './sqlite.js';
import type { Repository } from './types.js';

export type { Repository } from './types.js';
export * from './types.js';

export async function createRepository(opts: { databaseUrl?: string; sqlitePath: string }): Promise<Repository> {
  const repo: Repository = opts.databaseUrl
    ? new PostgresRepository(opts.databaseUrl)
    : new SqliteRepository(opts.sqlitePath);
  await repo.init();
  console.log(`[DB] Connected using ${repo.driver}`);
  return repo;
}
