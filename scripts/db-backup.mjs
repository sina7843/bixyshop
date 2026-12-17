// BIXY-07 encrypted database backup and restore drill for the compose stack (docs/RELEASE.md §3).
//
//   node scripts/db-backup.mjs backup  --project bixyshop --key-file <path> [--out backups]
//   node scripts/db-backup.mjs restore --project bixyshop --key-file <path> --file <backup.enc> --target bixy_restore_drill
//
// backup: pg_dump (custom format) inside the db container → AES-256-GCM in this process → <out>/bixyshop-<utc>.dump.enc.
//         The plain dump never touches the disk. File = "BXB1" | iv (12) | tag (16) | ciphertext.
// restore: decrypts and pg_restores into a NEW database (refuses an existing one, so it never overwrites live data),
//          then prints the table count and the row counts of key tables in both databases for comparison.
//          Promoting a restored database is a manual, reviewed step (RELEASE.md), never this script.
// The key file holds 32 random bytes, base64 (create once: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))").
// It lives outside the repository and outside the backup location; losing it makes every backup unreadable.
// ponytail: whole dump in memory (fine for MVP sizes); stream through a cipher when the database grows past ~1 GB.
import { spawnSync } from 'node:child_process'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

const MAGIC = Buffer.from('BXB1')
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { project: { type: 'string', default: 'bixyshop' }, 'key-file': { type: 'string' }, out: { type: 'string', default: '.bixy-backups' }, file: { type: 'string' }, target: { type: 'string' } },
})
const cmd = positionals[0]
const fail = (m) => {
  console.error(m)
  process.exit(1)
}
if (!['backup', 'restore'].includes(cmd) || !values['key-file']) fail('usage: db-backup.mjs <backup|restore> --project <p> --key-file <path> [--out dir | --file f --target db]')
const secret = Buffer.from(readFileSync(values['key-file'], 'utf8').trim(), 'base64')
if (secret.length !== 32) fail('the key file must hold 32 bytes, base64')

const inDb = (script, input) => {
  const r = spawnSync('docker', ['compose', '-p', values.project, 'exec', '-T', 'db', 'sh', '-c', script], { input, maxBuffer: 2 ** 31 - 1 })
  if (r.status !== 0) fail(`db container command failed: ${r.stderr.toString().trim()}`)
  return r.stdout
}
const counts = (db) =>
  inDb(`psql -U "$POSTGRES_USER" -d ${db} -At -c "select (select count(*) from pg_tables where schemaname='public') || ' tables, ' || (select count(*) from users) || ' users, ' || (select count(*) from orders) || ' orders, ' || (select count(*) from audit_events) || ' audit events, ' || (select count(*) from drizzle.__drizzle_migrations) || ' migrations'"`)
    .toString()
    .trim()

if (cmd === 'backup') {
  const dump = inDb('pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"')
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', secret, iv)
  const body = Buffer.concat([c.update(dump), c.final()])
  mkdirSync(values.out, { recursive: true })
  const file = join(values.out, `bixyshop-${new Date().toISOString().replace(/[:.]/g, '-')}.dump.enc`)
  writeFileSync(file, Buffer.concat([MAGIC, iv, c.getAuthTag(), body]), { mode: 0o600 })
  console.log(`encrypted backup written: ${file} (${dump.length} bytes dumped)`)
  console.log(`source: ${counts('"$POSTGRES_DB"')}`)
} else {
  if (!values.file || !/^[a-z_][a-z0-9_]{2,40}$/.test(values.target ?? '')) fail('restore needs --file and a --target database name (a-z, 0-9, _)')
  const raw = readFileSync(values.file)
  if (!raw.subarray(0, 4).equals(MAGIC)) fail('not a BixyShop backup file')
  const d = createDecipheriv('aes-256-gcm', secret, raw.subarray(4, 16))
  d.setAuthTag(raw.subarray(16, 32))
  let dump
  try {
    dump = Buffer.concat([d.update(raw.subarray(32)), d.final()])
  } catch {
    fail('decryption failed: wrong key or a damaged/changed file')
  }
  const exists = inDb(`psql -U "$POSTGRES_USER" -d postgres -At -c "select 1 from pg_database where datname = '${values.target}'"`).toString().trim()
  if (exists) fail(`database ${values.target} already exists; restore only into a new database`)
  inDb(`createdb -U "$POSTGRES_USER" ${values.target} && pg_restore -U "$POSTGRES_USER" -d ${values.target} --no-owner --exit-on-error`, dump)
  console.log(`restored into ${values.target}`)
  console.log(`restored: ${counts(values.target)}`)
  console.log(`live:     ${counts('"$POSTGRES_DB"')}`)
}
