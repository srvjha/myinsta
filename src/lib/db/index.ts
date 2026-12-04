import 'server-only';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { getEnv } from '@/lib/env';
import * as schema from './schema';

declare global {
  var __myinstaSql: ReturnType<typeof postgres> | undefined;
}

function createClient() {
  const { DATABASE_URL } = getEnv();
  return postgres(DATABASE_URL, {
    // A webhook delivery runs several queries at once (token, rules, claims),
    // and a single connection queued them one behind another. Serverless
    // instances stay small because Neon's pooler multiplexes them; a
    // long-running server gets a real pool. DB_POOL_MAX overrides both.
    max: Number(process.env.DB_POOL_MAX) || (process.env.VERCEL ? 3 : 10),
    idle_timeout: 20,
    connect_timeout: 15,
    prepare: false,
  });
}

const sql = globalThis.__myinstaSql ?? createClient();
if (process.env.NODE_ENV !== 'production') globalThis.__myinstaSql = sql;

export const db = drizzle(sql, { schema });
export { sql, schema };
