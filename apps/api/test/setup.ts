import { afterAll, beforeEach } from 'vitest'
import { sql } from 'drizzle-orm'
import { createDb } from '../src/db/client'

// One shared connection per test file; every test starts with empty tables.
const { db, pool } = createDb(process.env.DATABASE_URL!)
export const testDb = db

beforeEach(async () => {
  const { rows } = await pool.query<{ tablename: string }>(`select tablename from pg_tables where schemaname = 'public'`)
  if (!rows.length) return
  // audit_events refuses TRUNCATE (F-07); replica mode skips that trigger for this test-only reset (needs a superuser).
  await db.transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`)
    await tx.execute(sql.raw(`truncate ${rows.map((r) => `"${r.tablename}"`).join(', ')} restart identity cascade`))
  })
})

afterAll(async () => {
  await pool.end()
})
