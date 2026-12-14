import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import * as schema from './schema'

export type Db = NodePgDatabase<typeof schema>
/** A database handle or an open transaction; core helpers accept either. */
export type DbLike = Db | Parameters<Parameters<Db['transaction']>[0]>[0]

export const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../drizzle', import.meta.url))

export function createDb(databaseUrl: string): { db: Db; pool: pg.Pool } {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 10 })
  return { db: drizzle(pool, { schema }), pool }
}

export async function runMigrations(databaseUrl: string): Promise<void> {
  const { db, pool } = createDb(databaseUrl)
  try {
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER })
  } finally {
    await pool.end()
  }
}

/** The role the api connects as (migration 0003): no ownership, only SELECT + INSERT on audit_events. */
export const APP_DB_ROLE = 'bixy_app'

/** Gives the app role LOGIN with this password (F-07). Run as the owner, after the migrations. */
export async function setAppRolePassword(databaseUrl: string, password: string): Promise<void> {
  const client = new pg.Client({ connectionString: databaseUrl })
  await client.connect()
  try {
    await client.query(`ALTER ROLE ${APP_DB_ROLE} WITH LOGIN PASSWORD ${client.escapeLiteral(password)}`)
  } finally {
    await client.end()
  }
}

export { schema }
