import { parseEnv } from '@neon/env';
import { attachDatabasePool } from '@vercel/functions';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import neonConfig from '../../neon';
import { assertSandboxAndTestnetOnly } from '../lib/env';
import * as schema from './schema';

type DbInstance = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  korpuyPgPool?: Pool;
  korpuyDrizzleDb?: DbInstance;
};

/**
 * Resolves the pooled Neon Postgres URL via `@neon/env` against `neon.ts`.
 * Uses `node-postgres` (`pg`) + `@vercel/functions` `attachDatabasePool` per Neon best practices
 * so Vercel Fluid compute reuses pools safely and multi-statement transactions (`FOR UPDATE`) work.
 */
export function getPool(): Pool {
  if (globalForDb.korpuyPgPool) {
    return globalForDb.korpuyPgPool;
  }

  // Defensive check: app config never points to mainnet Stellar or prod custody
  assertSandboxAndTestnetOnly({
    fystackEnv: process.env.FYSTACK_ENV,
    fystackBaseUrl: process.env.FYSTACK_BASE_URL,
    stellarNetwork: process.env.STELLAR_NETWORK,
    horizonUrl: process.env.STELLAR_HORIZON_URL,
    sorobanRpcUrl: process.env.STELLAR_SOROBAN_RPC_URL,
  });

  const { postgres } = parseEnv(neonConfig, ['DATABASE_URL']);
  const pool = new Pool({
    connectionString: postgres.databaseUrl,
    max: 10,
    idleTimeoutMillis: 15_000,
    connectionTimeoutMillis: 10_000,
  });

  // Ensures idle connections flush gracefully before Vercel Fluid function suspension.
  attachDatabasePool(pool);
  globalForDb.korpuyPgPool = pool;
  return pool;
}

export function getDb(): DbInstance {
  if (globalForDb.korpuyDrizzleDb) {
    return globalForDb.korpuyDrizzleDb;
  }
  const db = drizzle(getPool(), { schema });
  globalForDb.korpuyDrizzleDb = db;
  return db;
}
