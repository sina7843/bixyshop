// Disposable PostgreSQL for tests: container bixyshop-testdb on 127.0.0.1:55441 (data in tmpfs, gone on down).
// Usage: node scripts/testdb.mjs up|down
import { execFileSync, spawnSync } from 'node:child_process'

const NAME = 'bixyshop-testdb'
const docker = (...args) => spawnSync('docker', args, { encoding: 'utf8' })

function state() {
  const r = docker('inspect', '-f', '{{.State.Running}}', NAME)
  return r.status !== 0 ? 'absent' : r.stdout.trim() === 'true' ? 'running' : 'stopped'
}

const cmd = process.argv[2]
if (cmd === 'up') {
  const s = state()
  if (s === 'absent') {
    execFileSync('docker', [
      'run', '-d', '--name', NAME,
      '-e', 'POSTGRES_USER=bixy', '-e', 'POSTGRES_PASSWORD=bixy', '-e', 'POSTGRES_DB=bixy_test',
      '-p', '127.0.0.1:55441:5432', '--tmpfs', '/var/lib/postgresql/data',
      'postgres:16-alpine',
    ], { stdio: 'inherit' })
  } else if (s === 'stopped') {
    execFileSync('docker', ['start', NAME], { stdio: 'inherit' })
  }
  for (let i = 0; i < 60; i++) {
    // -h 127.0.0.1 so we wait for the TCP listener, not the init-time unix socket
    if (docker('exec', NAME, 'pg_isready', '-h', '127.0.0.1', '-U', 'bixy', '-d', 'bixy_test').status === 0) {
      console.log(`${NAME} ready on 127.0.0.1:55441`)
      process.exit(0)
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  console.error(`${NAME} did not become ready`)
  process.exit(1)
} else if (cmd === 'down') {
  if (state() !== 'absent') execFileSync('docker', ['rm', '-f', NAME], { stdio: 'inherit' })
  console.log(`${NAME} removed`)
} else {
  console.error('usage: testdb.mjs up|down')
  process.exit(2)
}
